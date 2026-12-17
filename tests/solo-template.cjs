// Offline. Never submit a message.
const fs=require('node:fs'),assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module');
const root='pilots/incident-approval/signing/';
const code=stripTypeScriptTypes(fs.readFileSync(root+'solo-kakao.ts','utf8').replaceAll('export ',''));
const link='https://safety.enlife.co.kr/?sign=#{서명토큰}';
let url=link;
const lookup=async (path,req)=>{
 assert.equal(req.method,'GET');assert.ok(path.startsWith('https://api.solapi.com/kakao/v2/templates/'));
 return Response.json({status:'APPROVED',templateId:'SOLAPI_TEMPLATE_SIGN',channelId:'SOLAPI_PFID',buttons:[{linkMo:url}],content:'#{성명} #{사업장명} #{실시일} #{요청자}'});
};
const template=new Function('Deno','fetch',code+';return template')({env:{get:key=>key}},lookup);
(async()=>{
 assert.equal((await template('SIGN')).usable,true);
 for(url of [link.replace('safety.enlife.co.kr','example.test'),link.split('?')[0],link+'#{unknown}'])assert.equal((await template('SIGN')).usable,false);
 const api=fs.readFileSync(root+'index.ts','utf8');
 assert.equal(api.split('await flush(pool)').length,2);assert.ok(api.includes("actor.role==='safety'&&b.confirmPaid===true"));
 console.log('PASS pilot approved button, invalid variables and no automatic paid send');
})().catch(e=>{console.error(e);process.exitCode=1});

// Verify the pilot uses independent signing steps even though the test schema
// groups the three actions under the corrective phase.
(async()=>{
 const src=fs.readFileSync(root+'index.ts','utf8');
 const handlers=src.slice(src.indexOf('const fail='),src.indexOf('async function tokenFor'))+src.slice(src.indexOf('async function signedTransition'),src.indexOf('async function saved'));
 const {currentPhase,canSign,sign,snapshot}=new Function('pushOne',stripTypeScriptTypes(handlers)+';return {currentPhase,canSign,sign:signedTransition,snapshot}')((t,a,d)=>Response.json(d));
 const c={id:'test',site_id:'fixture',author_id:'solo-clerk'};
 const roles=['solo-clerk','solo-chief','solo-safety'].map((id,n)=>({id,siteId:c.site_id,role:n===2?'safety':'field'}));
 let i={status:'approved',_syncVersion:8,corrective:{status:'submitted',actionDetail:'fixture'}};
 const tx=(sql,x)=>{assert.ok(sql[0].includes('update enl_solo_test.enl_incident_shared'));i={...x,_syncVersion:x._syncBaseVersion+1}};tx.json=x=>x;
 for(let j=0;j<3;j++){
  const phase=currentPhase(i,c);
  assert.equal(snapshot(c,i,phase).closingStage,['author','chief','safety'][j]);
  roles.forEach((u,n)=>assert.equal(canSign(c,i,u,phase),n===j));
  const result=await sign(tx,c,i,roles[j],phase,{decision:'approve'});
  if(j===2)assert.equal((await result.json()).corrective.status,'approved');
 }
 assert.equal(snapshot(c,{...i,_syncVersion:i._syncVersion+1},'corrective').closingStage,'author');
 console.log('PASS pilot clerk, chief, safety order, changed version invalidates old signatures');
})().catch(e=>{console.error(e);process.exitCode=1});
