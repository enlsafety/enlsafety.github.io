const assert=require('node:assert/strict'),setup=require('./risk-setup.cjs'),{randomUUID}=require('node:crypto');
(async()=>{
 const f=await setup();
 try{
 const key={siteId:'qa-site',kind:'initial',period:'initial',templateId:'office',folderRevision:1};
 const call=async(role,action,p={},status=200)=>{const result=await f.call(role,{action:'platform_risk_'+action,...key,...p});assert.equal(result.status,status,role+' '+action+' '+JSON.stringify(result.body).slice(0,150));return result.body};
 const data=await call('field','open'),c=setup.fill(data.document.content);
 const body={revision:0,content:c,state:'submit'};
 const proof={ink:[[10,10,110,110]],consent:(await call('safety','rule_list')).inkConsent};
 const saved=await call('safety','rule_save',{revision:0,...proof,body:{method:'QA',roles:'QA',when:'QA',people:'QA',share:'QA',archive:'QA'}});
 await call('safety','rule_submit',{revision:0,draftToken:saved.token});
 await call('manager','rule_approve',{revision:1},403);const {rules,consent}=await call('executive','rule_list'),documentHash=rules[0].document_hash;
 await call('executive','rule_approve',{revision:1,documentHash,...proof});
 await call('safety','rule_release',{revision:1,documentHash,paid:true,expectedReady:0});
 await call('field','rule_ack',{revision:1,detail:'QA',ink:[[1,4,34,190,147,170]],documentHash,consent});
 assert.equal((await call('field','open')).ack.revision,1);
 for(const k of ['notice','rep','workers','findings','judgment','proof','share']){
  const invalid=structuredClone(body);invalid.content.flow[k]='';await call('field','save',invalid,400);
 }
 await call('field','save',{...body,state:'completed'},400);
 await call('field','save',body);
 await call('field','approve',{revision:1},403);await call('manager','approve',{revision:1},403);
 await call('executive','approve',{revision:1},409);
 await call('safety','return',{revision:1,reason:'검토의견'});
 await call('safety','save',{...body,revision:2});
 await call('field','chief',{revision:3});
 await call('safety','approve',{revision:4});await call('executive','approve',{revision:5});
 assert.equal((await call('field','open')).document.content.phase,'final');
 assert.equal((await call('field','list',{includeTasks:true})).sites[0].documentStates.initial,'approved');
 await call('field','save',{...body,revision:6},409);
 await call('safety','reopen',{revision:6,reason:'정정'});
 assert.equal((await call('manager','open',{revision:6})).document.content.phase,'final');
 const period=randomUUID(),event={kind:'event',period};
 await call('other','open',event,403);await call('field','save',{...body,...event,state:'draft'});
 await call('field','save',{...body,...event,period:randomUUID()});
 assert.equal((await call('field','overview')).rows.length,3);
 await f.db.exec("insert into enl_site_personnel(personnel_id,site_id,name,job_title,access_role,active,pin_hash,phone) values ('qa-worker','qa-site','QA 참여','근로자','worker',true,'local','01012345678')");
 const sign={...event,purpose:'result',ids:['qa-worker'],revision:1,count:1,confirm:true,confirmPaid:true,suffix:{'qa-worker':'5678'}};
 await call('field','sign_create',sign,403);await call('safety','sign_create',sign);await call('safety','sign_create',sign,409);
 const list=await call('safety','sign_list',event);assert.equal(list.rows[0].state,'queued');assert.ok(!JSON.stringify(list).includes('01012345678'));
 const sent=[];
 const ctx={solapi:async(path,payload)=>{sent.push(payload.messages[0]);return {groupInfo:{groupId:'mock'},failedMessageList:[]}},env:()=>'test',hash:async value=>require('crypto').createHash('sha256').update(value).digest('hex')};
 const code=require('fs').readFileSync('edge-functions/enl-incident-notify/index.ts','utf8').split('async function dispatchRisk')[1].split('Deno.serve(')[0];
 require('vm').runInNewContext(require('node:module').stripTypeScriptTypes('async function dispatchRisk'+code),ctx);
 const spec={variables:['성명','서명토큰','서명대상','사업장명','실시일','요청자'],usable:true};
 assert.equal(await ctx.dispatchRisk(f.sql,spec),1);assert.equal(await ctx.dispatchRisk(f.sql,spec),0);
 assert.equal(sent.length,1);assert.equal(sent[0].kakaoOptions.variables['#{서명토큰}'],'risk_'+list.rows[0].id);
 assert.equal(sent[0].kakaoOptions.disableSms,true);
 assert.equal((await call('safety','sign_list',event)).rows[0].state,'accepted');
 console.log('PASS rules, progress, evidence, rejection, field chief, HQ, final, history, event isolation, worker sign and paid queue with mock transport');
 }finally{await f.db.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
