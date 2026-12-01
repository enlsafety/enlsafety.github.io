/* Appointment-based annual periods. Dates are civil dates in Asia/Seoul. */
(function(root){
  'use strict';
  const day=86400000;
  function validDate(value){
    if(typeof value!=='string'||!/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value))return false;
    const d=new Date(value+'T00:00:00Z');
    return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value;
  }
  const today=(now=new Date())=>new Date(+now+9*3600000).toISOString().slice(0,10);
  // Feb 29 renews on March 1 in non-leap years; the preceding period ends Feb 28.
  function anniversary(date,offset){const [y,m,d]=date.split('-').map(Number);return new Date(Date.UTC(y+offset,m-1,d)).toISOString().slice(0,10);}
  function period(date,index){
    if(!validDate(date)||!Number.isInteger(index)||index<0||index>300)return null;
    const start=anniversary(date,index),next=anniversary(date,index+1);
    return {index,start,end:new Date(Date.parse(next+'T00:00:00Z')-day).toISOString().slice(0,10),next};
  }
  function current(date,asOf=today()){
    if(!validDate(date)||!validDate(asOf))return null;
    let index=Math.max(0,Number(asOf.slice(0,4))-Number(date.slice(0,4)));
    if(index&&anniversary(date,index)>asOf)index--;
    return period(date,index);
  }
  function matches(record,appointment){return record.appointment?.date===appointment.date&&record.appointment?.name===appointment.name;}
  function summary(appointment,records,p,asOf=today(),kind='supervisor'){
    const certificates=records.filter(r=>(r.training_kind||'supervisor')===kind&&matches(r,appointment)&&r.completed_on>=p.start&&r.completed_on<=p.end&&r.completed_on<=asOf);
    const remaining=Math.round((Date.parse(p.end+'T00:00:00Z')-Date.parse(asOf+'T00:00:00Z'))/day);
    const state=certificates.length?'registered':asOf<p.start?'upcoming':remaining<0?'overdue':remaining<=30?'due':'pending';
    return {state,remaining,certificates,label:{registered:'수료증 등록',upcoming:'교육기간 시작 전',overdue:'기한 경과 / 수료증 미등록',due:'기한 임박 / 수료증 미등록',pending:'수료증 미등록'}[state]};
  }
  function timingWarning(appointment,records,completedOn,excludeId){
    if(!validDate(completedOn)||completedOn<appointment.date)return null;
    const earlier=records.filter(r=>(!excludeId||r.certificate_id!==excludeId)&&matches(r,appointment)&&r.completed_on<completedOn).sort((a,b)=>b.completed_on.localeCompare(a.completed_on));
    const previous=earlier[0],expected=period(appointment.date,previous?current(appointment.date,previous.completed_on).index+1:0);
    if(completedOn<=expected.end)return null;
    return {deadline:expected.end,completedOn,nextDeadline:current(appointment.date,completedOn).end};
  }
  function unregisteredPeriods(appointment,records,asOf=today()){
    const p=current(appointment.date,asOf);if(!p)return [];
    return Array.from({length:p.index},(_,i)=>period(appointment.date,i))
      .filter(p=>!summary(appointment,records,p,asOf).certificates.length);
  }
  const kinds={supervisor:'관리감독자 교육',risk:'위험성평가 교육',other:'기타 교육'};
  const methods={classroom:'집체교육',online:'온라인교육',remote:'Zoom 교육 (실시간)',other:'기타 방식'};
  function totals(records){
    const known=records.filter(r=>r.training_hours!=null&&Number.isFinite(Number(r.training_hours))&&Number(r.training_hours)>0);
    const sum=rows=>Math.round(rows.reduce((n,r)=>n+Number(r.training_hours),0)*100)/100;
    return {hours:sum(known),approvedHours:sum(known.filter(r=>r.event==='approve')),unknown:records.length-known.length};
  }
  function approvalState(records){return !records.length?'empty':records.every(r=>r.event==='approve')?'approved':'pending';}
  // Document approval is independent of the annual training deadline.
  function submissionState(appointment,records){return approvalState(records.filter(r=>matches(r,appointment)));}
  function siteSubmissionState(appointments,records){
    const states=appointments.map(a=>submissionState(a.appointment,records.filter(r=>r.appointment_id===a.document_id)));
    return !states.length||states.every(s=>s==='empty')?'empty':states.every(s=>s==='approved')?'approved':'pending';
  }
  root.enlSupervisorTrainingModel={validDate,today,period,current,matches,summary,timingWarning,unregisteredPeriods,kinds,methods,totals,approvalState,submissionState,siteSubmissionState};
})(globalThis);
