'use strict';
const assert=require('node:assert/strict'),{fixture}=require('./final-lifecycle.cjs');
(async()=>{
 const f=await fixture();
 try{
  const reports=['reported','supplement','supplement_submitted','approved','closed','rejected'];
  for(const status of reports)await f.seedLegacy({id:'qa-'+status,siteId:'qa-site',category:'property',status,summary:'검수',reportDetails:{},corrective:status==='closed'?{status:'approved'}:null});
  const unread=async who=>{
   const r=await f.call(who,{action:'pull',includeUnreadReports:true});
   assert.equal(r.status,200,JSON.stringify(r.body).slice(0,150));
   return r.body.unreadReportIds?.sort();
  };
  const all=reports.slice(0,-1).map(s=>'qa-'+s).sort();
  assert.deepEqual(await unread('manager'),all);assert.deepEqual(await unread('executive'),all);
  for(const id of all){
   const read=await f.call('manager',{action:'view',incidentId:id,visitId:crypto.randomUUID()});
   assert.equal(read.status,200);
  }
  assert.deepEqual(await unread('manager'),[]);assert.deepEqual(await unread('executive'),all);
  assert.equal(await unread('field'),undefined);
  assert.equal(await unread('safety'),undefined);
  console.log('PASS separate read counts across stages and roles');
 }finally{await f.db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
