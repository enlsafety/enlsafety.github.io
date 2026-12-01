'use strict';
const assert=require('node:assert/strict');
const {certificateFixture,photo}=require('./supervisor-certificates.cjs');
const M=globalThis.enlSupervisorTrainingModel;
(async()=>{
 const f=await certificateFixture();
 try{
  const id='aaaca1de-8689-451a-9781-b2c11d7c95a4';
  const body={siteId:'qa-site',certificateId:id,appointmentId:f.appointmentId,appointmentRevision:1,folderRevision:1,revision:0,completedOn:'2025-11-13',photos:[photo,photo],trainingMethod:'classroom',trainingHours:16};
  const call=async(role,op,extra={})=>f.call(role,{...body,...extra,action:'platform_org_certificate_'+op});
  const state=async()=> (await f.call('field',{action:'platform_org_list'})).body.sites[0].documentStates.certificate;
  assert.equal((await call('field','save')).status,200);
  assert.equal(await state(),'pending');
  assert.equal((await call('safety','approve',{revision:1,reviewedPhotoRevision:1})).status,200);
  assert.equal(await state(),'approved','approved prior-period documents must show green');
  let record=(await call('field','list')).body.records[0];
  const current=M.current(f.appointment.date,'2026-12-01');
  assert.equal(M.summary(f.appointment,[record],current,'2026-12-01').certificates.length,0,'approval must not imply completion in current training period');
  assert.equal(M.submissionState(f.appointment,[record]),'approved');
  const risk={...record,training_kind:'risk',completed_on:'2026-06-01'};
  assert.equal(M.summary(f.appointment,[risk],M.current(f.appointment.date,'2026-11-01'),'2026-11-01').certificates.length,0,'risk training must not count as supervisor training');
  assert.equal(M.kinds.risk,'위험성평가 교육');
  assert.ok(Array.isArray(M.unregisteredPeriods(f.appointment,[record],'2026-12-01')),'preserve deployed server model API');
  assert.equal(M.siteSubmissionState([{document_id:f.appointmentId,appointment:f.appointment},{document_id:'missing',appointment:f.appointment}],[record]),'pending','missing second supervisor cannot turn whole site green');
  assert.equal((await call('field','save',{revision:2,completedOn:'2025-11-14'})).status,200);
  assert.equal(await state(),'pending','resubmission resets approval');
  assert.equal((await call('safety','approve',{revision:3,reviewedPhotoRevision:3})).status,200);
  assert.equal(await state(),'approved');
  assert.equal((await call('field','save',{certificateId:'abaca1de-8689-451a-9781-b2c11d7c95a4',completedOn:'2026-11-13'})).status,200);
  assert.equal(await state(),'pending','additional unapproved course keeps pending status');
  assert.equal((await f.call('safety',{action:'platform_org_appointment_save',siteId:'qa-site',documentId:f.appointmentId,revision:1,folderRevision:1,appointment:{...f.appointment,name:'새 감독자'}})).status,200);
  assert.equal(await state(),'empty','new appointment must not inherit approvals');
  console.log('PASS prior-period approval, separate annual deadline, multiple supervisors, additional submissions and approval invalidation');
 }finally{await f.db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
