'use strict';
// Synthetic accounts only. No requests leave the process.
const {PGlite}=require('@electric-sql/pglite'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const read=f=>fs.readFileSync(f,'utf8'),origin='https://safety.enlife.co.kr';
const code=f=>stripTypeScriptTypes(read(f).replace(/^import .*$/gm,'').replace(/^export /gm,''));
const db=new PGlite(),routes={},dbErrors=[];
function driver(conn){
 function sql(parts,...values){
  if(!Array.isArray(parts))return {record:parts};
  const params=[],bind=v=>{params.push(v&&typeof v==='object'&&!(v instanceof Date)?JSON.stringify(v):v);return '$'+params.length};
  let query=parts[0];
  for(const [i,v] of values.entries()){
   if(v?.record){
    const cols=Object.keys(v.record),args=cols.map(k=>bind(v.record[k]));
    query+=/set\s*$/i.test(query)?cols.map((k,i)=>k+'='+args[i]).join(','):'('+cols.join(',')+') values ('+args.join(',')+')';
   }else query+=bind(v);
   query+=parts[i+1];
  }
  return conn.query(query,params).then(r=>r.rows).catch(e=>{dbErrors.push(e.message);throw e});
 }
 sql.begin=fn=>conn.transaction(t=>fn(driver(t)));sql.json=v=>v;sql.end=async()=>{};
 return sql;
}
const one=async q=>(await db.query(q)).rows[0];
const names=['site-upsert-v412','incident-sync','workflow-v412','personnel-v434','account-v420','push-claim-v425','push-v418','comment-delete-v424'];
function install(n){
 const f='edge-functions/enl-'+n+'/index.ts',source=read(f),adapter=source.match(/(\w+) as Deno/)[1];
 const box=vm.createContext({Deno:{env:{get:()=> 'https://offline.invalid'},serve:f=>{routes[n]=f}},
  postgres:()=>driver(db),crypto,TextEncoder,Request,Response,Headers,console,URL,structuredClone,
  fetch:async(url,options)=>{
    assert.equal(url,'https://offline.invalid/functions/v1/enl-personnel-v434');
    return routes['personnel-v434'](new Request(url,options));
  }});
 vm.runInContext(code(process.env.FIELD_RUNTIME_DIR?process.env.FIELD_RUNTIME_DIR+'/enl-'+n+'.rt':'edge-functions/_shared/device-runtime.ts'),box);
 for(const m of ['site-save','push-owner'])if(source.includes('/'+m+'.ts'))
   vm.runInContext('(()=>{'+code('edge-functions/_shared/'+m+'.ts')+';globalThis.'+(m==='site-save'?'saveSite=saveSite':'assignPushOwner=assignPushOwner')+'})()',box);
 vm.runInContext('(()=>{const Deno='+adapter+';'+code(f)+'})()',box);
}
let checks=0;
async function send(n,user,action,data={},status=200){
 const r=await routes[n](new Request('https://offline.invalid/',{method:'POST',headers:{origin,'x-enl-app':'incident-report-v2','content-type':'application/json'},body:JSON.stringify({...user,action,...data})}));
 const result=await r.json();assert.equal(r.headers.get('access-control-allow-origin'),origin);
 assert.equal(r.status,status,[n,action,r.status,result.message,...dbErrors].join(' '));assert.equal(result.ok,status===200);checks++;return result;
}
async function start(){
 await db.exec(read('tests/fixtures/field-accounts.sql'));
 names.forEach(install);
 async function account(role,id,siteId,name,position){
  const proof=hash(id),token=hash('session-'+id),key=(siteId?'site:':'hq:')+id;
  await db.query("insert into private.enl_device_sessions values ($1,$2,'qa',now()+interval '1 hour')",[hash(token),key]);
  if(siteId)await db.query("insert into enl_site_personnel(personnel_id,site_id,name,job_title,access_role,source,pin_hash,phone) values($1,$2,$3,$4,$5,'qa',$6,'01000000000')",[id,siteId,name,position,role,proof]);
  else await db.query('insert into enl_hq_users(user_id,name,normalized_name,role,position,password_hash) values($1,$2,$2,$3,$4,$5)',[id,name,role,position,proof]);
  return {actor:{role,id,siteId},deviceSession:token,[siteId?'actorPinHash':'actorPasswordHash']:proof};
 }
 const safety=await account('safety','safety','','검수','안전관리자'),manager=await account('manager','mgr','','본사','차장'),exec=await account('executive','exec','','경영','전무');
 const field=await account('field',crypto.randomUUID(),'qa','갑','현장소장'),peer=await account('field',crypto.randomUUID(),'qa','을','서무'),second=await account('field',crypto.randomUUID(),'qa','병','서무');
 const worker=await account('worker',crypto.randomUUID(),'qa','정','일반근로자'),other=await account('field',crypto.randomUUID(),'other','무','파트장');
 const [site,legacy,workflow,people,accountApi,claim,push,del]=names;
 for(const n of names)await send(n,{},'invalid',{},403);
 await send(site,field,'site_upsert',{site:{site_id:'qa',site_name:'금지'}},403);
 await send(site,safety,'site_upsert',{site:{site_id:'qa',site_name:'검수',regular_count:7,daily_count:3,safety_card_profile:{corporation:'가'}}});
 await db.exec("update enl_site_master set manager_name='갑',clerk_name='을',clerk_phone='01000000000'");
 for(const n of [legacy,site]){
   const {site:s}=await send(n,safety,'site_upsert',{site:{site_id:'qa',address:'주소',clerk_name:'과거 담당자',clerk_phone:'01011111111'}});
   assert.equal(s.clerk_name,'을');assert.equal(s.total_count,10);assert.equal(s.safety_card_profile.corporation,'가');
 }
 assert.equal((await send(legacy,safety,'site_list')).sites[0].field_login_count,3);
 assert.equal((await send(legacy,{},'site_directory')).sites.length,1);
 assert.equal((await send(legacy,safety,'site_audit_pull',{siteId:'qa'})).audit.length,3);
 assert.equal((await one("select pin_hash from enl_site_personnel where name='갑'")).pin_hash,field.actorPinHash);
 console.log('PASS site save, directory, audit and stale contact protection');
 const person={personnelId:second.actor.id,siteId:'qa',accessRole:'field',jobTitle:'서무',name:'병',phone:'01022222222'};
 await send(people,field,'personnel_upsert',{person},403);
 await send(people,safety,'personnel_upsert',{person});
 assert.equal((await one("select count(*)::int n from enl_site_personnel where job_title='서무'")).n,2);
 assert.equal((await one('select clerk_name from enl_site_master')).clerk_name,'을');
 const newRole={...person,personnelId:worker.actor.id,jobTitle:'파트장',name:'정'};
 await send(workflow,field,'designate_manager',{person:newRole,passwordHash:field.actorPinHash},403);
 await send(workflow,safety,'designate_manager',{person:newRole,passwordHash:hash('bad')},401);
 await send(workflow,safety,'designate_manager',{person:newRole,passwordHash:safety.actorPasswordHash});
 await send(people,safety,'personnel_upsert',{person:{...newRole,name:'추가',personnelId:'',expectedHolder:'wrong'}},409);
 await send(people,safety,'personnel_upsert',{person:{...newRole,name:'추가',personnelId:'',expectedHolder:worker.actor.id}});
 assert.equal((await one('select part_name from enl_site_master')).part_name,'추가');
 assert.equal((await one("select access_role from enl_site_personnel where name='정'")).access_role,'worker');
 console.log('PASS shared incumbents, assignment, stale replacement and authorization');
 const target={kind:'site',id:peer.actor.id},newPasswordHash=hash('replacement');
 await send(accountApi,safety,'password_reset_safety',{target,newPasswordHash,actorPasswordHash:hash('wrong')},401);
 await send(accountApi,safety,'password_reset_safety',{target:{kind:'site',id:worker.actor.id},newPasswordHash},404);
 await send(accountApi,manager,'password_reset_safety',{target,newPasswordHash},401);
 await send(accountApi,safety,'password_reset_safety',{target,newPasswordHash});
 assert.equal((await one("select pin_hash from enl_site_personnel where name='을'")).pin_hash,newPasswordHash);
 await send(accountApi,safety,'password_reset_safety',{target:{kind:'hq',id:'safety'},newPasswordHash},404);
 await send(accountApi,second,'password_change_self',{currentPasswordHash:second.actorPinHash,newPasswordHash});
 console.log('PASS reset, wrong proof, protected accounts and self-service');
 const sub={subscription:{endpoint:'https://offline.invalid/fixture',keys:{auth:'x',p256dh:'y'}},preferences:{urgent:false}};
 await send(push,field,'subscribe',sub);
 await send(claim,peer,'claim',sub,403);
 assert.equal((await send(claim,manager,'claim',sub)).transferred,1);
 assert.equal((await send(claim,manager,'claim',sub)).transferred,0);
 await send(push,field,'subscribe',sub);
 assert.deepEqual(await one('select user_id,preferences from enl_push_subscriptions'),{user_id:field.actor.id,preferences:sub.preferences});
 assert.equal((await one('select count(*)::int n from enl_push_subscriptions')).n,1);
 console.log('PASS subscription, account switch, stale password, repeat and reverse switch');
 await db.exec(`insert into enl_incident_active(incident_id,site_id,payload) values('inc','qa','{"status":"approved","approvedAt":"2026-01-01"}'),('no','qa','{"status":"reported"}')`);
 const data={incidentId:'inc',body:'검수 의견'};
 await send(workflow,manager,'comment_add',{...data,incidentId:'no'},409);
 await send(workflow,field,'comment_add',data,403);
 await send(workflow,other,'comment_list',data,403);
 const commentId=(await send(workflow,manager,'comment_add',data)).comment.comment_id;
 await send(workflow,safety,'comment_read',{commentId});
 await send(workflow,safety,'comment_reply',{commentId,body:'확인'});
 assert.equal((await send(workflow,exec,'comment_list',data)).comments[0].reply_body,'확인');
 await send(del,exec,'delete',{commentId},403);
 await send(del,manager,'delete',{commentId});
 assert.equal((await send(workflow,manager,'comment_list',data)).comments.length,0);
 assert.equal((await one('select count(*)::int n from enl_incident_audit')).n,4);
 assert.deepEqual(dbErrors,[]);
 await send(accountApi,safety,'password_reset_safety',{target:{kind:'hq',id:'exec'},newPasswordHash});
 assert.equal((await one("select password_hash from enl_hq_users where user_id='exec'")).password_hash,newPasswordHash);
 const original=(await send(workflow,manager,'comment_add',data)).comment;
 await db.exec('alter table enl_incident_audit add constraint inject_error check(false) not valid');
 await send(del,manager,'delete',{commentId:original.comment_id},503);
 assert.equal((await one('select comment_id from enl_incident_comments')).comment_id,original.comment_id);
 await send(workflow,manager,'comment_add',data,503);
 assert.equal((await one('select count(*)::int n from enl_incident_comments')).n,1);
 assert.equal(dbErrors.length,2);
 console.log('PASS approval status, site scope, comments, author-only removal, audit and rollback',checks,'requests');
}
const watchdog=setTimeout(()=>{console.error("Unfinished transaction");process.exit(1)},30000);
start().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{clearTimeout(watchdog);return db.close()});
