'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {fixture}=require('./final-lifecycle.cjs');
(async()=>{
 const f=await fixture();
 try{
  for(const file of ['20261030004902_executive_closure','20261030025355_parallel_president_approval','20261203080700_safety_recall_pending_approval','20261203083000_recall_audit_only'])
   await f.db.exec(fs.readFileSync('supabase/migrations/'+file+'.sql','utf8'));
  await f.db.query("update enl_hq_users set position='사장' where user_id='qa-executive'");
  const roster=[{id:'prior-executive',name:'검수 임원',position:'상무'},{id:'qa-executive',name:'QA 경영',position:'사장'}];
  const sig={id:'prior-executive',name:'검수 임원',decision:'approve',at:'2026-11-12T01:00:00Z'};
  for(const partial of [false,true]){
   const id='test-recall-'+partial;
   const history=partial?[{round:0,state:'rejected'}]:[];
   const ap={state:'pending',stage:partial?'president':'parallel',round:1,requestedAt:'2026-11-12T00:00:00Z',finalApproverId:'qa-executive',mode:'parallel_then_president',roster,signatures:partial?[sig]:[],history};
   const initial={id,siteId:'qa-site',category:'property',reportDetails:{causeAnalysisStatus:'investigating'},status:'approved',approvedAt:'2026-11-11T10:00:00Z',officialRecord:{safetyActionApproval:{id:'qa-safety'}},corrective:{status:'approved',planDetail:'검수 계획',actionDetail:'검수 조치',actionDate:'2026-10-12',actionOwner:'QA 현장',afterPhotos:[{name:'evidence.png'}]},executiveApproval:ap,_syncVersion:3};
   await f.seedLegacy(initial);
   const request={action:'approval_recall',incidentId:id,approvalRound:1,expectedVersion:3,note:'결재자 변경으로 재상신'};
   for(const role of ['executive','manager','field'])assert.equal((await f.call(role,request)).status,403);
   assert.equal((await f.call('safety',{...request,note:' '})).status,400);
   assert.equal((await f.call('safety',{...request,expectedVersion:2})).status,409);
   const result=await f.call('safety',request);assert.equal(result.status,200,JSON.stringify(result.body));
   const i=result.body.incident;
   assert.equal(i._syncVersion,4);assert.equal(i.corrective.status,'submitted');
   assert.equal(i.corrective.actionDetail,initial.corrective.actionDetail);assert.deepEqual(i.corrective.afterPhotos,initial.corrective.afterPhotos);
   assert.equal(i.approvedAt,initial.approvedAt);assert.equal(i.executiveApproval.recall.id,'qa-safety');
   assert.deepEqual(i.executiveApproval.history,history);
   assert.equal((await f.call('safety',request)).status,409);
   const audit=await f.db.query("select before_payload,after_payload from enl_incident_audit where action='approval_recall' and incident_id=$1",[id]);assert.equal(audit.rows.length,1);
   assert.deepEqual(audit.rows[0].before_payload.executiveApproval,ap);
   assert.equal(audit.rows[0].after_payload.executiveApproval.recall.note,request.note);
   i.corrective.status='approved';i._syncBaseVersion=i._syncVersion;i._syncMutationId=crypto.randomUUID();
   const resub=await f.call('safety',{action:'push',incidents:[i]});assert.equal(resub.status,200,JSON.stringify(resub.body));
   const next=resub.body.incidents[0],a=next.executiveApproval;
   assert.equal(a.round,2);assert.deepEqual(a.signatures,[]);assert.deepEqual(a.history,history);assert.equal(a.recall,undefined);
   assert.ok(a.roster.some(u=>u.id==='qa-executive'));assert.ok(!a.roster.some(u=>u.id==='prior-executive'));
   const sign={action:'executive_decide',incidentId:id,approvalRound:2,expectedVersion:next._syncVersion,decision:'approve'};
   assert.equal((await f.call('executive',{...sign,approvalRound:1})).status,409);
   const done=await f.call('executive',sign);assert.equal(done.body.incident.status,'closed');
   assert.equal((await f.call('safety',{...request,approvalRound:2,expectedVersion:done.body.incident._syncVersion})).status,409);
  }
  console.log('PASS unsigned and partially signed recall, audit, resubmission with refreshed roster, closed-state and version checks');
 }finally{await f.db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
