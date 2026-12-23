'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{fixture}=require('./final-lifecycle.cjs');
assert.equal(fs.readFileSync('incident-damage.js','utf8'),fs.readFileSync('edge-functions/enl-incident-sync-v411/incident-damage.js','utf8'));
(async()=>{
 const f=await fixture();
 try{
  const save=(id,category,d)=>f.call('safety',{action:'push',incidents:[{id,siteId:'qa-site',category,status:'reported',eventType:'접촉',summary:'가상 검수',occurredAt:'2026-10-10T03:00:00Z',reportDetails:{place:'검수',incidentHow:'접촉',causeAnalysisStatus:'investigating',...d},photos:[],_syncBaseVersion:0,_syncMutationId:crypto.randomUUID()}]});
  const fields={damageParty:'customer',customerCount:3,damagedItem:'골프백',repairCost:35000};
  const a=await save('qaprop','property',fields);
  assert.equal(a.status,200,JSON.stringify(a.body));
  const i=a.body.incidents[0];
  assert.equal(i.reportDetails.customerCount,3);
  for(const n of [0,-1,1.5,'2',null]){
   const bad=await save('qa-invalid','property',{...fields,customerCount:n});
   assert.equal(bad.status,400,JSON.stringify(bad.body));
  }
  assert.equal((await save('qaperson','person',{damageParty:'customer',customerCount:2,medicalCost:30000})).status,200);
  assert.equal((await save('qaold','person',{injuredName:'고객'})).status,200);
  assert.equal((await save('qageneral','property',{damageParty:'general',damagedItem:'고객용 표지판'})).status,200);
  const read=async()=>{
   const r=await f.call('safety',{action:'dashboard_read'});
   assert.equal(r.status,200,JSON.stringify(r.body));
   assert.equal(JSON.stringify(r.body.metrics).includes('reportDetails'),false);
   return r.body.metrics.map(m=>m.category).sort();
  };
  assert.deepEqual(await read(),['customer','customer','customer','property']);
  assert.equal((await f.call('field',{action:'dashboard_read'})).status,403);
  const accepted=await f.call('safety',{action:'push',incidents:[{...i,status:'approved',_syncBaseVersion:i._syncVersion,_syncMutationId:crypto.randomUUID()}]});
  assert.equal(accepted.status,200,JSON.stringify(accepted.body));
  const correct=changes=>f.call('safety',{action:'correct_closed',incidentId:i.id,changes:{reportDetails:changes},reason:'가상 정정 검수',expectedVersion:accepted.body.incidents[0]._syncVersion,mutationId:crypto.randomUUID()});
  assert.equal((await correct({customerCount:0})).status,400);
  const result=await correct({damageParty:'general',customerCount:null});
  assert.equal(result.status,200,JSON.stringify(result.body));
  assert.deepEqual(await read(),['customer','customer','property','property']);
  console.log('PASS isolated save, correction, validation, legacy fallback and dashboard privacy');
 }finally{await f.db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
