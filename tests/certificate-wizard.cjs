'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {certificateFixture,photo}=require('./supervisor-certificates.cjs');
require('../supervisor-training-model.js');const M=globalThis.enlSupervisorTrainingModel;
(async()=>{
 const a={name:'검수',date:'2025-01-01'};
 for(const [date,start,end] of [['2025-12-31','2025-01-01','2025-12-31'],['2026-01-01','2026-01-01','2026-12-31'],['2026-03-16','2026-01-01','2026-12-31'],['2027-01-01','2027-01-01','2027-12-31']]){
  const p=M.current(a.date,date);assert.equal(p.start,start);assert.equal(p.end,end);
 }
 assert.deepEqual(M.unregisteredPeriods(a,[{appointment:a,completed_on:'2026-03-16'}],'2026-11-30').map(p=>p.end),['2025-12-31']);
 assert.equal(M.current('2025-08-09','2026-08-08').start,'2025-08-09');
 assert.equal(M.current('2025-08-09','2026-08-09').end,'2027-08-08');
 assert.equal(fs.readFileSync('supervisor-training-model.js','utf8'),fs.readFileSync('edge-functions/enl-incident-sync-v411/supervisor-training-model.js','utf8'));
 const f=await certificateFixture();
 try{
  const call=(op,data={})=>f.call('safety',{action:'platform_org_certificate_'+op,siteId:'qa-site',...data});
  const base={appointmentId:f.appointmentId,appointmentRevision:1,folderRevision:1,revision:0,certificateId:'cccccccc-3333-4333-8333-333333333333',completedOn:'2026-03-16',trainingKind:'risk',trainingMethod:'remote',trainingHours:16,photos:[photo,photo]};
  for(const trainingKind of ['',null,'invalid','constructor'])assert.equal((await call('save',{...base,trainingKind})).status,400);
  assert.equal((await call('save',base)).status,200);
  assert.equal((await call('approve',{...base,revision:1,reviewedPhotoRevision:1})).status,200);
  let records=(await call('list')).body.records;
  assert.equal(records[0].training_kind,'risk');assert.equal(records[0].timing_warning,null);
  assert.equal(M.summary(f.appointment,records,M.current(f.appointment.date,'2026-11-30'),'2026-11-30').certificates.length,0,'risk training must not fulfill supervisor education');
  assert.notEqual((await f.call('safety',{action:'platform_org_list'})).body.sites.find(s=>s.site_id==='qa-site').documentStates.certificate,'approved');
  assert.equal((await call('save',{...base,revision:2,trainingKind:undefined,photos:undefined})).status,200);
  let opened=(await call('open',{certificateId:base.certificateId})).body;
  assert.equal(opened.document.training_kind,'risk','legacy update preserves category');assert.equal(opened.history[1].training_kind,'risk','approval retains category');
  // A persisted old warning is not interpreted as lateness in this completion's period.
  await f.db.exec(`update private.enl_supervisor_certificates set timing_warning='{"deadline":"2025-11-30","completedOn":"2026-03-16"}'::jsonb`);
  assert.equal((await call('list')).body.records[0].timing_warning,null);
  assert.equal((await call('open',{certificateId:base.certificateId})).body.document.timing_warning,null);
  const supervisor={...base,certificateId:'dddddddd-4444-4444-8444-444444444444',trainingKind:'supervisor',trainingHours:8};
  assert.equal((await call('save',supervisor)).status,200);assert.equal((await call('approve',{...supervisor,revision:1,reviewedPhotoRevision:1})).status,200);
  records=(await call('list')).body.records;
  assert.equal(M.totals(M.summary(f.appointment,records,M.current(f.appointment.date,'2026-11-30'),'2026-11-30').certificates).approvedHours,8);
  assert.equal((await f.call('safety',{action:'platform_org_list'})).body.sites.find(s=>s.site_id==='qa-site').documentStates.certificate,'approved');
  console.log('PASS annual renewal, missing prior periods, mixed categories, category validation/history, legacy writes, stale warning suppression and supervisor-only totals/badge');
 }finally{await f.db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
