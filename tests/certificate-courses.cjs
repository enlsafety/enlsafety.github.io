'use strict';
const assert=require('node:assert/strict');
const {certificateFixture,photo}=require('./supervisor-certificates.cjs');
require('../supervisor-training-model.js');const M=globalThis.enlSupervisorTrainingModel;
(async()=>{
 const f=await certificateFixture();
 try{
  const call=(role,op,data={})=>f.call(role,{action:'platform_org_certificate_'+op,siteId:'qa-site',...data});
  const base={appointmentId:f.appointmentId,appointmentRevision:1,folderRevision:1,revision:0,certificateId:'aaaaaaaa-1111-4111-8111-111111111111',completedOn:'2026-11-01',trainingMethod:'classroom',trainingHours:16,photos:[photo,photo]};
  for(const data of [{trainingHours:0},{trainingHours:-8},{trainingHours:'8'},{trainingMethod:'invalid'},{trainingHours:1001},{trainingMethod:null},{trainingHours:null}])assert.equal((await call('field','save',{...base,...data})).status,400);
  assert.equal((await call('field','save',base)).status,200);
  let doc=(await call('manager','open',{certificateId:base.certificateId})).body.document;
  assert.equal(doc.photos.length,2);assert.equal(Number(doc.training_hours),16);assert.equal(doc.training_method,'classroom');
  assert.equal(M.totals((await call('field','list')).body.records).hours,16,'two photographs are one 16-hour course');
  const approve={...base,revision:1,reviewedPhotoRevision:1};
  assert.equal((await call('safety','approve',approve)).status,200);
  const state=async role=>(await f.call(role,{action:'platform_org_list'})).body.sites.find(s=>s.site_id==='qa-site').documentStates.certificate;
  for(const role of ['field','manager','safety','executive','worker'])assert.equal(await state(role),'approved');
  // Convert to 8 hours and add a separate online course on another date.
  assert.equal((await call('field','save',{...base,revision:2,trainingHours:8,photos:undefined})).status,200);
  for(const role of ['field','manager','safety'])assert.equal(await state(role),'pending');
  const online={...base,certificateId:'bbbbbbbb-2222-4222-8222-222222222222',completedOn:'2026-11-12',trainingMethod:'online',trainingHours:8,photos:[photo]};
  assert.equal((await call('field','save',online)).status,200);
  assert.equal((await call('safety','approve',{...approve,revision:3})).status,200);
  for(const role of ['field','manager','safety'])assert.equal(await state(role),'pending','partial approval never gives green menu');
  assert.equal((await call('safety','approve',{...online,revision:1,reviewedPhotoRevision:1})).status,200);
  for(const role of ['field','manager','safety','executive','worker']){
   assert.equal(await state(role),'approved');
   const records=(await call(role,'list')).body.records;const total=M.totals(records);
   assert.deepEqual(total,{hours:16,approvedHours:16,unknown:0});
   assert.deepEqual(records.map(r=>r.completed_on).sort(),['2026-11-01','2026-11-12']);
  }
  doc=(await call('safety','open',{certificateId:base.certificateId})).body;
  assert.equal(doc.document.training_method,'classroom');assert.equal(Number(doc.document.training_hours),8);assert.equal(doc.document.photos.length,2);
  assert.equal(Number(doc.history.find(r=>r.revision===1).training_hours),16,'history preserves the original hours');
  assert.equal((await call('field','save',{...base,revision:2})).status,409,'stale edit cannot replace approval');
  // Legacy clients cannot erase course metadata when updating only the date.
  assert.equal((await call('field','save',{...base,revision:4,trainingMethod:undefined,trainingHours:undefined,photos:undefined,completedOn:'2026-11-02'})).status,200);
  doc=(await call('field','open',{certificateId:base.certificateId})).body.document;
  assert.equal(Number(doc.training_hours),8);assert.equal(doc.training_method,'classroom');assert.equal(doc.event,'save');
  assert.equal(await state('manager'),'pending');
  console.log('PASS course details, two-page 16h, separate-date 8h+8h, totals, all-role approval, partial approval, history, stale writes and legacy metadata retention');
 }finally{await f.db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
