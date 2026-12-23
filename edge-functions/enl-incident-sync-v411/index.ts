import './incident-damage.js';
import {inboxAction} from './approval-inbox.ts';
import {passwordFlow} from "./incident-password.ts";
import {talkAction,advanceTalk} from './incident-talk.ts';
import './incident-cause-model.js';
import { incident as Deno, isAllowedOrigin } from "../_shared/device-runtime.ts";
import { formDraftRequest, consumeFormDraft } from "./form-drafts.ts";
import { platformRequest, serviceAllowed } from "./platform-api.ts";
import "./site-contract-v451.js";
import "./executive-approval-v482.js";
import { validateLifecycle, correctedIncident, isHistoricalEditable } from "./lifecycle-policy.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.5";

const ORIGIN="https://enlsafety.github.io";
const APP="incident-report-v2";
const VERSION="4.8.13-sign-v2";
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"content-type, x-client-info, apikey, authorization, x-enl-app","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const clean=(v:any)=>String(v??"").trim();
function rejectWrite(message:string,status=409,detail?:string):never{throw Object.assign(new Error(message),{httpStatus:status,responseDetail:detail})}
const norm=(v:any)=>clean(v).replace(/\s+/g,"").toLocaleLowerCase("ko-KR");
const roleNorm=(v:any)=>clean(v)==="final"?"manager":clean(v);
const parsePayload=(v:any)=>{if(v&&typeof v==="object")return v;if(typeof v==="string"){try{return JSON.parse(v)}catch{return null}}return null};
function isBulkImported(i:any){return !!(clean(i?.historicalOrigin?.batchId)&&clean(i?.historicalOrigin?.candidateId)&&["verified","unverifiable"].includes(i?.externalInitialApproval?.state))}
function bulkInactive(i:any){return isBulkImported(i)&&i?.bulkInvalidation?.active===true}
function legacyUnverified(i:any){return isBulkImported(i)&&i.externalInitialApproval?.state==='unverifiable'}
const versionOf=(v:any)=>{const n=Number(v);return Number.isFinite(n)&&n>=0?Math.trunc(n):0;};
const validVisit=(visit:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visit);
function actorFrom(body:any){const a=body?.actor||{};return {id:clean(a.id),name:clean(a.name)||"사용자",role:roleNorm(a.role||body?.role),position:clean(a.position),siteId:clean(a.siteId||body?.siteId)};}
async function verifyActor(sql:any,body:any,strong=false){
  const a=actorFrom(body);
  if(!a.id||!["worker","field","safety","manager","executive"].includes(a.role))return null;
  if(["safety","manager","executive"].includes(a.role)){
    const rows=await sql`select user_id,name,role,position,active,password_hash from public.enl_hq_users where user_id=${a.id} limit 1`,u=rows[0];
    if(!u||u.active===false||roleNorm(u.role)!==a.role)return null;
    const hash=clean(body?.actorPasswordHash),stored=clean(u.password_hash);
    if(strong&&(!stored||hash!==stored))return null;
    return {id:clean(u.user_id),name:clean(u.name),role:roleNorm(u.role),position:clean(u.position),siteId:"",hasCredential:!!stored,proof:strong?"password":"account"};
  }
  const rows=await sql`select personnel_id::text as personnel_id,site_id,name,job_title,active,access_role,pin_hash from public.enl_site_personnel where personnel_id::text=${a.id} limit 1`,u=rows[0];
  if(!u||u.active===false||clean(u.site_id)!==a.siteId||clean(u.access_role)!==a.role)return null;
  const hash=clean(body?.actorPinHash),stored=clean(u.pin_hash);
  if(strong&&a.role==="field"&&(!stored||hash!==stored))return null;
  if(strong&&stored&&hash!==stored)return null;
  return {id:clean(u.personnel_id),name:clean(u.name),role:clean(u.access_role),position:clean(u.job_title),siteId:clean(u.site_id),hasCredential:!!stored,proof:strong&&stored?"pin":"account"};
}
const enc=new TextEncoder();
async function sha256Hex(v:string){const b=await crypto.subtle.digest("SHA-256",enc.encode(v));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
/** Eight-minute, record-version-bound reauthentication; the password is never retained. */
async function historicalTicketKey(){
  const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
  if(!secret)rejectWrite('historical_reauth_unavailable',503);
  return crypto.subtle.importKey('raw',enc.encode('enl-history-edit-v1:'+secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
async function issueHistoricalTicket(actorId:string,incidentId:string,version:number){
  const expiresAt=Date.now()+8*60*1000;
  const payload=encodeURIComponent(JSON.stringify({v:1,actorId,incidentId,version,expiresAt,nonce:crypto.randomUUID()}));
  const key=await historicalTicketKey();
  const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(payload)));
  return {ticket:payload+'.'+Array.from(mac,x=>x.toString(16).padStart(2,'0')).join(''),expiresAt};
}
async function verifyHistoricalTicket(raw:any,actorId:string,incidentId:string,version:number){
  const token=clean(raw),dot=token.lastIndexOf('.');
  if(dot<1||dot>1800||!/^[a-f0-9]{64}$/i.test(token.slice(dot+1)))return false;
  const payload=token.slice(0,dot),hex=token.slice(dot+1);
  try{
    const data=JSON.parse(decodeURIComponent(payload));
    if(data.v!==1||data.actorId!==actorId||data.incidentId!==incidentId||data.version!==version||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<Date.now()||data.expiresAt>Date.now()+8*60*1000||typeof data.nonce!=='string')return false;
    const signature=Uint8Array.from(hex.match(/.{2}/g)!,v=>parseInt(v,16));
    return crypto.subtle.verify('HMAC',await historicalTicketKey(),signature,enc.encode(payload));
  }catch(_){return false}
}

function canonicalValue(v:any):any{if(Array.isArray(v))return v.map(canonicalValue);if(v&&typeof v==="object"){const o:any={};for(const k of Object.keys(v).sort())o[k]=canonicalValue(v[k]);return o;}return v}
function reportForHash(i:any){if(!i||typeof i!=="object")return {};const x=structuredClone(i);for(const k of ["executiveApproval","status","priority","prioritySource","prioritySetBy","prioritySetAt","legalReview","safetyNote","approvedBy","approvedAt","rejectedBy","rejectedAt","rejectionNote","closedAt","corrective","readReceipts","acknowledgements","reportWorkflow","reviewHistory","lifecycleHistory","officialRecord","updatedAt","lastModifiedBy","lastModifiedRole","lastModifiedPosition","lastModifiedAt","resubmittedBy","resubmittedById","resubmittedAt","reopenedBy","reopenedAt","reopenReason","_syncBaseVersion","_syncVersion","_syncMutationId"])delete x[k];return canonicalValue(x)}
async function reportHash(i:any){return sha256Hex(JSON.stringify(reportForHash(i)))}
function finalForHash(i:any){const x=structuredClone(i||{});if(x.officialRecord){x.officialRecord={...x.officialRecord};delete x.officialRecord.reportHash;delete x.officialRecord.finalHash;}for(const k of ["updatedAt","lastModifiedAt","readReceipts","acknowledgements","_syncBaseVersion","_syncVersion","_syncMutationId"])delete x[k];return canonicalValue(x)}
async function finalHash(i:any){return sha256Hex(JSON.stringify(finalForHash(i)))}
function attachmentEntries(i:any){
  const out:any[]=[];const add=(arr:any[],scope:string)=>{for(const f of Array.isArray(arr)?arr:[]){const name=clean(f?.name||f?.fileName),url=clean(f?.url||f?.storageUrl||f?.dataUrl),path=clean(f?.path||f?.storagePath),id=clean(f?.id);const key=[scope,id,path,url,name,clean(f?.size)].join("|");out.push({key,scope,name,id,path,url:url?url.slice(0,240):""})}};
  add(i?.photos||[],"report");add(i?.supplement?.attachments||[],"supplement");add(i?.corrective?.afterPhotos||[],"corrective");return out;
}
function attachmentDiff(prev:any,next:any){
  const a=attachmentEntries(prev),b=attachmentEntries(next),am=new Map(a.map(x=>[x.key,x])),bm=new Map(b.map(x=>[x.key,x]));
  return {added:[...bm].filter(([k])=>!am.has(k)).map(([,v])=>v),removed:[...am].filter(([k])=>!bm.has(k)).map(([,v])=>v)};
}
async function writeAudit(sql:any,id:string,siteId:string,action:string,actor:any,before:any,after:any,at:string){
  await sql`insert into public.enl_incident_audit(incident_id,site_id,action,editor_id,editor_name,editor_role,editor_position,changed_at,before_payload,after_payload) values(${id},${siteId},${action},${actor.id},${actor.name},${actor.role},${actor.position},${at},${before?sql.json(before):null}::jsonb,${after?sql.json(after):null}::jsonb)`;
}
function semanticAction(prev:any,next:any,requestedStatus:string,prevReportHash:string,nextReportHash:string){
  if(!prev)return "create";
  if(["approved","closed"].includes(clean(prev.status))&&prevReportHash!==nextReportHash)return "post_approval_revision";
  if(requestedStatus==="supplement"&&clean(prev.status)!=="supplement")return "supplement_request";
  if(requestedStatus==="supplement_submitted"&&clean(prev.status)==="supplement")return "supplement_submit";
  if(requestedStatus==="supplement_submitted"&&clean(prev.status)==="supplement_submitted")return "supplement_resubmit";
  if(requestedStatus==="rejected"&&clean(prev.status)!=="rejected")return "reject";
  if(requestedStatus==="approved"&&!["approved","closed"].includes(clean(prev.status)))return "approve";
  if(clean(next.status)==="closed"&&clean(prev.status)!=="closed")return "final_approval";
  const a=clean(prev?.corrective?.status),b=clean(next?.corrective?.status);
  if(a!==b&&b==="submitted")return "corrective_submit";
  if(a!==b&&b==="rejected")return "corrective_reject";
  if(a!==b&&b==="approved")return "corrective_approve";
  return "update";
}
const isManualArchive=(i:any)=>clean(i?.recordMode)==="historical_manual"&&clean(i?.historicalTransfer?.mode)==="historical_manual";
function isHistoricalTransfer(i:any){
  if(!i||typeof i!=="object")return false;
  const h=i.historicalImport&&typeof i.historicalImport==="object"?i.historicalImport:{};
  return clean(i.recordMode)==="historical_transfer"
    || clean(i?.historicalTransfer?.mode)==="historical_transfer"
    || (h.enabled===true&&h.erpApproved===true&&h.workflowExempt===true&&clean(h.transferState)==="closed");
}
function historicalMeta(i:any){
  const t=i?.historicalTransfer&&typeof i.historicalTransfer==="object"?i.historicalTransfer:{};
  const h=i?.historicalImport&&typeof i.historicalImport==="object"?i.historicalImport:{};
  const evidence=clean(t.existingActionEvidence)||clean(h.existingActionStatus)||"none";
  const followType=clean(t?.followUp?.type)||(clean(h.additionalAction)==="field_check"?"site_check":clean(h.additionalAction)==="new_improvement"?"improvement":"none");
  return {
    erpApproved:t.erpApproved===true||h.erpApproved===true,
    erpApprovalDate:clean(t.erpApprovalDate||h.erpApprovalDate),
    erpReference:clean(t.erpReference||h.erpApprovalRef),
    originalReporterName:clean(t.originalReporterName||h.originalReporterName),
    existingActionEvidence:evidence==="not_available"?"none":evidence,
    existingActionSummary:clean(t.existingActionSummary||h.existingActionNote),
    followType,
    followStatus:clean(t?.followUp?.status)||(followType==="none"?"not_required":"open"),
    followNote:clean(t?.followUp?.note||h.additionalActionNote),
    transferredBy:clean(t.transferredBy||h.transferredByName),
    transferredAt:clean(t.transferredAt||h.transferredAt),
    closedAt:clean(t.closedAt||h.closedAt),
    closeReason:clean(t.closeReason||h.closureReason)
  };
}
function isMine(i:any,a:any){if(!i||!a||isHistoricalTransfer(i)||isBulkImported(i))return false;const rid=clean(i.reporterId);if(rid&&a.id&&rid===a.id)return true;return !!(clean(i.reporterName)&&a.name&&norm(i.reporterName)===norm(a.name));}
function reportApproved(i:any){return ["approved","closed"].includes(clean(i?.status));}
// Only the digest enters shared records, revisions, offline caches and notifications.
// Consumption and the new mark are committed together in the approval transaction.
async function receiptRef(sql:any,ticket:string){
  const [row]=await sql`select evidence->>'payload' as proof from private.enl_pk_receipts
    where id=${ticket} and consumed_at is not null`;
  if(!row?.proof||!Array.isArray(JSON.parse(row.proof)[5]))rejectWrite('passkey_required');
  return await sha256Hex(row.proof);
}
async function incidentInk(sql:any,record:any){
  const official=record.officialRecord,approval=record.executiveApproval;
  const marks=[...(official?.siteSigns||[]),...(approval?.state==='recalled'?[]:approval?.signatures||[])];
  if(approval?.state==='rejected'&&approval.rejection)marks.push(approval.rejection);
  const refs=new Map<string,any>();
  for(const mark of marks)if(['passkey','password'].includes(mark?.authentication)&&/^[a-f0-9]{64}$/.test(mark.inkRef))refs.set(mark.inkRef,mark);
  const result:Record<string,any>={};
  if(!refs.size)return result;
  const rows=await sql`select account_key,binding,evidence->>'payload' as proof,'passkey' as method from private.enl_pk_receipts
    where binding->>'id'=${record.id} and binding->>'type' in ('closing','executive')
    and consumed_at is not null and evidence->'userVerified'='true'::jsonb
    union all select account_key,binding,evidence->>'payload','password' from private.enl_password_receipts where binding->>'id'=${record.id}`;
  for(const row of rows){
    if(!row.proof)continue;
    const ref=await sha256Hex(row.proof),m=refs.get(ref),b=row.binding;
    if(!m||m.authentication!==row.method||row.account_key!==(m.role==='field'?'site:':'hq:')+m.id)continue;
    if(b.type==='closing'){
      if(!m.stage||b.path?.stage!==m.stage||b.path.cycle!==official?.signRequest?.cycle)continue;
    }else if(!m.decision||b.decision!==m.decision||b.round!==approval?.round)continue;
    const ink=JSON.parse(row.proof)[5];
    if(Array.isArray(ink))result[ref]=ink;
  }
  return result;
}
function reportVisibleToReaders(i:any){return ["reported","supplement","supplement_submitted","approved","closed"].includes(clean(i?.status));}
function redact(v:any,names:any[]=[]){let s=clean(v).replace(/\s+/g," ");for(const n0 of names){const n=clean(n0);if(n&&n.length>=2)s=s.split(n).join("근로자");}s=s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,"[이메일 비공개]");s=s.replace(/(?:01[016789]|02|0[3-6][1-5])-?\d{3,4}-?\d{4}/g,"[연락처 비공개]");s=s.replace(/\b\d{6}-?[1-4]\d{6}\b/g,"[개인정보 비공개]");return s;}
function readerMedicalText(value:any,details:any){let v=clean(value);for(const key of ['diagnosis','doctorOpinion','medicalCostDetail']){const token=clean(details?.[key]);if(token.length>=2)v=v.split(token).join('[의료정보 비공개]');}return v.replace(/(?:진단명|의사 소견|치료 상세)\s*:[^/\n]+/g,'[의료정보 비공개]');}
function readerIncident(i:any){
  if(!i||bulkInactive(i)||!reportVisibleToReaders(i))return null;
  const out=structuredClone(i);
  const d=out?.reportDetails&&typeof out.reportDetails==="object"?out.reportDetails:{};
  out.summary=readerMedicalText(clean(d.incidentHow)||out.summary,d);
  if(d.incidentHow)d.incidentHow=readerMedicalText(d.incidentHow,d);
  delete d.diagnosis;delete d.doctorOpinion;delete d.medicalCostDetail;
  if(clean(out.category)==="person"){
    if(out.supplement&&typeof out.supplement==="object"){
      out.supplement={...out.supplement,attachments:[],medicalDocumentRestricted:true};
    }
  }
  out.reportDetails=d;
  const c=out.corrective;
  if(!c||typeof c!=="object")out.corrective=null;
  else if(clean(c.status)!=="approved")out.corrective=clean(c.status)?{status:clean(c.status)}:null;
  return out;
}
function publicSummary(i:any){
  const d=i?.reportDetails||{},hist=isHistoricalTransfer(i),hm=historicalMeta(i),c=i?.corrective||{},actionApproved=clean(c.status)==="approved",names=[i?.injuredName,i?.reporterName,i?.approvedBy,c?.ownerName,c?.submittedBy,c?.reviewedBy],place=redact(d.place||i?.place||"",names),work=redact(d.workAction||"",names),how=redact(d.incidentHow||"",names),type=redact(i?.eventType||"사고",names);
  let overview=[place?`${place}에서`:"",work?`${work} 중`:"",how].filter(Boolean).join(" ");
  if(!overview)overview=legacyUnverified(i)?`${type} 관련 과거사고 이관자료이며 기존 결재근거는 확인되지 않았습니다.`:isBulkImported(i)?`${type} 관련 ERP 기결재 과거사고 이관자료입니다.`:hist?`${type} 관련 과거사고 이관자료입니다.`:`${type} 관련 사고가 발생하여 안전관리자가 검토·승인하였습니다.`;
  if(hist){
    const ev=hm.existingActionEvidence==="confirmed"?"확인됨":hm.existingActionEvidence==="partial"?"일부 확인":"확인자료 없음";
    const follow=hm.followType==="site_check"?"현장 확인 필요":hm.followType==="improvement"?"신규 개선조치 필요":"추가조치 없음";
    return {occurredDate:clean(i?.occurredAt).slice(0,10),eventType:type||"안전사고",category:clean(i?.category),place,overview,cause:"기존 ERP 기결재 사고자료 이관",preventiveAction:hm.existingActionSummary?redact(hm.existingActionSummary,names):`기존 조치자료: ${ev}`,actionStatus:`과거사고 이관종결 · ${follow}`,approvedAt:"",publishedAt:clean(i?.updatedAt||hm.transferredAt)};
  }
  const cause=actionApproved?(redact((globalThis as any).ENLIncidentCause.text(i),names)||"승인된 사고조치의 원인 분석 내용을 확인하고 있습니다."):"사고조치는 사고보고와 별도로 작성·검토됩니다.";
  const action=actionApproved?(redact(c.actionDetail||"",names)||"안전관리자가 승인한 재발방지 조치를 시행했습니다."):clean(c.status)==="submitted"?"사고조치가 안전관리자 검토대기 중입니다.":clean(c.status)==="rejected"?"사고조치가 반려되어 수정 중입니다.":clean(c.status)?"사고조치를 작성·진행 중입니다.":"승인된 사고보고에 대한 사고조치가 아직 작성되지 않았습니다.";
  const actionStatus=actionApproved?"사고조치 승인완료":clean(c.status)==="submitted"?"사고조치 검토대기":clean(c.status)==="rejected"?"사고조치 반려":clean(c.status)?"사고조치 진행 중":"사고조치 미작성";
  return {occurredDate:clean(i?.occurredAt).slice(0,10),eventType:type||"안전사고",category:clean(i?.category),place,overview,cause,preventiveAction:action,actionStatus,approvedAt:clean(i?.approvedAt),publishedAt:clean(i?.updatedAt||i?.approvedAt)};
}
function publicIncident(i:any){
  const hist=isHistoricalTransfer(i);
  if(!i||bulkInactive(i)||!reportApproved(i)||(!hist&&!isBulkImported(i)&&!clean(i.approvedAt)))return null;
  const p=publicSummary(i),hm=historicalMeta(i);
  return {id:clean(i.id),siteId:clean(i.siteId),status:clean(i.status),approvedAt:hist?"":clean(i.approvedAt),updatedAt:clean(i.updatedAt||i.approvedAt||hm.transferredAt),category:p.category,eventType:p.eventType,occurredAt:p.occurredDate,workerPublicOnly:true,workerPublic:p,publicSummary:p,corrective:hist?null:(i?.corrective?.status?{status:clean(i.corrective.status)}:null),recordMode:hist?"historical_transfer":undefined,historicalImport:hist?{enabled:true,erpApproved:true,workflowExempt:true,transferState:"closed",additionalAction:hm.followType==="site_check"?"field_check":hm.followType==="improvement"?"new_improvement":"none"}:undefined,historicalTransfer:hist?{mode:"historical_transfer",status:"closed",erpApproved:true,followUp:{type:hm.followType,status:hm.followStatus}}:undefined};
}
function stableValue(v:any):any{if(Array.isArray(v))return v.map(stableValue);if(v&&typeof v==="object"){const out:any={};for(const k of Object.keys(v).sort())out[k]=stableValue(v[k]);return out;}return v;}
function comparableIncident(v:any){if(!v||typeof v!=="object")return v;const x=structuredClone(v);for(const k of ["updatedAt","lastModifiedBy","lastModifiedRole","lastModifiedPosition","lastModifiedAt","_syncBaseVersion","_syncVersion","_syncMutationId"])delete x[k];if(x.corrective&&typeof x.corrective==="object")for(const k of ["lastModifiedBy","lastModifiedRole","lastModifiedPosition","lastModifiedAt"])delete x.corrective[k];return JSON.stringify(stableValue(x));}
function preserveWorkflow(prev:any,next:any,actor:any){
  if(!prev||!["worker","field"].includes(actor?.role))return next;
  const out={...next},isFieldManager=actor.role==="field"&&["현장소장","파트장","서무"].includes(clean(actor.position));
  const allowSupplement=isFieldManager&&clean(prev.status)==="supplement"&&clean(next.status)==="supplement_submitted";
  for(const k of ["approvedBy","approvedAt","closedAt","safetyNote"]){if(k in prev)out[k]=prev[k];}
  if(allowSupplement){
    out.status="supplement_submitted";
    out.supplement={...(prev.supplement||{}),...(next.supplement||{}),status:"submitted",submittedBy:actor.name,submittedById:actor.id,submittedAt:new Date().toISOString()};
  }else if(prev.supplement)out.supplement=prev.supplement;
  if(prev.corrective&&out.corrective){out.corrective={...out.corrective,reviewNote:prev.corrective.reviewNote||"",reviewedBy:prev.corrective.reviewedBy||"",reviewedAt:prev.corrective.reviewedAt||null};if(prev.corrective.status==="approved")out.corrective.status="approved";}
  return out;
}
function normalizeLifecycle(prev:any,next:any,actor:any,now:string){
  if(isHistoricalTransfer(next)){
    const hm=historicalMeta(next);
    next.status="closed";
    next.corrective=null;
    next.approvedBy="";
    next.approvedAt=null;
    next.closedAt=hm.closedAt||clean(next.closedAt)||now;
    return next;
  }
  const cs=clean(next?.corrective?.status);if(clean(next.status)==="closed"&&cs!=="approved"){next.status=clean(next.approvedAt)?"approved":"reported";next.closedAt=null;}return next;
}

// Both authentication methods share the same row-locked approval transaction.
async function applyClosing(sql:any,prev:any,actor:any,note:string,route:any,digest:string,now:string,signatureProof:any){
  const id=prev.id,version=versionOf(prev._syncVersion);
  const next=structuredClone(prev),official=next.officialRecord||{},siteId=prev.siteId;
  const mark={id:actor.id,name:actor.name,position:actor.position,role:actor.role,stage:route.stage,substitute:route.stage==='author'&&route.substitute,at:now,...signatureProof,version:version+1,digest};
  const req=official.signRequest;
  official.siteSigns=[...official.siteSigns,{...mark,note}];
  const done=official.siteSigns.length===3;
  if(done){
    const safety=official.siteSigns.find((x:any)=>x.stage==='safety');
    if(!safety||new Set(official.siteSigns.map((x:any)=>x.stage)).size!==3)rejectWrite('talk_changed');
    const c=next.corrective;
    Object.assign(c,{status:'approved',reviewNote:safety.note,reviewedBy:safety.name,reviewedById:safety.id,reviewedAt:safety.at,lastModifiedBy:actor.name,lastModifiedAt:now,lastModifiedRole:actor.role});
    c.reviewHistory=[...(c.reviewHistory||[]),{action:'prevention_action_confirmed',by:safety.name,byId:safety.id,at:safety.at,note:safety.note}];
    const roster=req.roster;
    const presidents=roster.filter((globalThis as any).ENLExecutiveApproval.isPresident);
    if(presidents.length!==1||roster.length!==5)rejectWrite("president_approver_required");
    next.status="approved";next.closedAt=null;
    next.executiveApproval={state:"pending",mode:"parallel_then_president",stage:"parallel",finalApproverId:presidents[0].id,finalRequestedAt:null,round:Number(prev?.executiveApproval?.round||0)+1,requestedAt:now,requestedBy:safety.id,roster,signatures:[],history:prev?.executiveApproval?.history||[]};
    official.safetyActionApproval={id:safety.id,name:safety.name,role:safety.role,position:safety.position,at:safety.at,proof:safety.authentication};
  }
  official.lastModified={id:actor.id,name:actor.name,role:actor.role,position:actor.position,at:now};
  Object.assign(next,{officialRecord:official,_syncBaseVersion:version,_syncMutationId:'closing:'+crypto.randomUUID(),updatedAt:now,lastModifiedAt:now,lastModifiedBy:actor.name,lastModifiedRole:actor.role,lastModifiedPosition:actor.position});
  const [saved]=await sql`update public.enl_incident_shared set payload=${sql.json(next)}::jsonb,updated_at=${now} where incident_id=${id} returning payload`;
  const after=parsePayload(saved.payload);
  if(after._syncVersion!==version+1)throw Error('enl_sync_conflict_version');
  if(done)await advanceTalk(sql,after);
  await writeAudit(sql,id,siteId,done?semanticAction(prev,after,'approved','',''):'acknowledge',actor,prev,after,now);
  return after;
}
async function applyExecutive(sql:any,prev:any,actor:any,note:string,decision:string,now:string,signatureProof:any){
  const incidentId=prev.id,ap=prev.executiveApproval;
  if(!ap||ap.state!=='pending'||!(globalThis as any).ENLExecutiveApproval.canDecide(ap,actor.id))rejectWrite('approval_turn_not_ready');
  const next=structuredClone(prev),a=next.executiveApproval;
  const signature={id:actor.id,name:actor.name,position:actor.position,role:actor.role,at:now,note,decision,...signatureProof};
  if(decision==='reject'){
    a.state='rejected';a.history=[...(a.history||[]),{round:a.round,requestedAt:a.requestedAt,mode:a.mode,stage:a.stage,finalApproverId:a.finalApproverId,finalRequestedAt:a.finalRequestedAt,roster:a.roster,signatures:a.signatures,rejection:signature}];a.rejection=signature;
    next.corrective.status='submitted';next.corrective.reviewNote=note;
  }else{
    a.signatures=[...(a.signatures||[]),signature];
    const updated=(globalThis as any).ENLExecutiveApproval.describe(a);
    a.stage=updated.stage;
    if(updated.stage==='president'&&!a.finalRequestedAt)a.finalRequestedAt=now;
    if(actor.id===updated.president.id&&a.roster.every((u:any)=>updated.approved(u.id))){
      a.state='approved';a.completedAt=now;next.status='closed';next.closedAt=now;
      const year=new Date(Date.parse(now)+9*3600000).getUTCFullYear();
      const seq=await sql`insert into public.enl_document_counters(year,last_number) values(${year},1) on conflict(year) do update set last_number=enl_document_counters.last_number+1 returning last_number`;
      const documentNumber=`ENL-ACC-${year}-${String(seq[0].last_number).padStart(5,'0')}`;
      next.officialRecord={...next.officialRecord,documentNumber,finalApproval:{id:actor.id,name:actor.name,role:actor.role,at:now,method:'parallel_then_president',signatures:a.signatures}};
    }
  }
  next._syncBaseVersion=versionOf(prev._syncVersion);next._syncMutationId='executive:'+crypto.randomUUID();next.updatedAt=now;next.lastModifiedAt=now;next.lastModifiedBy=actor.name;next.lastModifiedRole=actor.role;
  if(next.status==='closed')next.officialRecord.finalHash=await finalHash(next);
  await sql`select set_config('enl.executive_decision','1',true)`;
  const saved=await sql`update public.enl_incident_shared set payload=${sql.json(next)}::jsonb,updated_at=${now} where incident_id=${incidentId} returning payload`;
  const after=parsePayload(saved[0].payload);
  if(after.status==='closed')await sql`insert into public.enl_final_documents(incident_id,document_number,payload,created_at) values(${incidentId},${after.officialRecord.documentNumber},${sql.json(after)}::jsonb,${now})`;
  if(after.executiveApproval?.state==='pending'&&after.executiveApproval.stage==='president'&&ap.stage!=='president')await advanceTalk(sql,after);
  await writeAudit(sql,incidentId,prev.siteId,after.status==='closed'?'final_approval':'acknowledge',actor,prev,after,now);
  return after;
}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json({ok:false,message:"method_not_allowed"},405);
  const origin=req.headers.get("origin")||"";if(!isAllowedOrigin(origin))return json({ok:false,message:"origin_not_allowed"},403);
  if(req.headers.get("x-enl-app")!==APP)return json({ok:false,message:"invalid_client"},403);
  let body:any={};try{body=await req.json()}catch{return json({ok:false,message:"invalid_json"},400)}
  const action=clean(body.action);if(action==="health")return json({ok:true,version:VERSION});
  const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";if(!dbUrl)return json({ok:false,message:"server_not_configured"},500);
  const now=new Date().toISOString(),sql=postgres(dbUrl,{prepare:false,max:4,connect_timeout:5,idle_timeout:2});
  try{
    if(['signature_access','signature_change','signature_submit','signature_template_grant','signature_template'].includes(action)){
      try{return await passwordFlow(sql,body,Deno.env,applyClosing,applyExecutive,json)}
      catch(e:any){
        if(e?.httpStatus&&String(e.message).startsWith('signature_'))return json({ok:false,message:e.message},e.httpStatus);
        console.error('incident signature transaction failed',e?.code||e?.name||'unknown');
        return json({ok:false,message:'signature_unavailable'},503);
      }
    }
    let actor=await verifyActor(sql,body,true);if(!actor)return json({ok:false,message:"auth_proof_required"},403);

    if(action==="incident_ink"){
      const field=actor.role==="field"&&["현장소장","파트장","서무"].includes(actor.position);
      if(!field&&!["safety","manager","executive"].includes(actor.role))return json({ok:false,message:"forbidden"},403);
      const id=clean(body.incidentId);
      const [row]=await sql`select site_id,payload from public.enl_incident_active where incident_id=${id}`;
      const doc=parsePayload(row?.payload);
      if(!doc||doc.id!==id||bulkInactive(doc)||!reportVisibleToReaders(doc)||
        (field&&(!actor.siteId||row.site_id!==actor.siteId||doc.siteId!==actor.siteId)))return json({ok:false,message:"forbidden"},403);
      return json({ok:true,ink:await incidentInk(sql,doc)});
    }

    if(action.startsWith("draft_"))return await formDraftRequest(sql,actor,body,json);

    // Only the verified safety administrator may read the separate login audit.
    if(action==="activity_login_list"){
      if(actor.role!=="safety")return json({ok:false,message:"forbidden"},403);
      const cursor=clean(body.before),from=clean(body.fromDate),to=clean(body.toDate),term=clean(body.search).slice(0,120);
      const validDay=(v:string)=>!v||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);
      if(cursor&&!/^\d{1,18}$/.test(cursor)||!validDay(from)||!validDay(to)||(from&&to&&from>to))
        return json({ok:false,message:"invalid_login_history_filter"},400);
      const rows=await sql`select id::text,logged_at,display_name,role_label,affiliation
        from private.enl_login_history h
        where (nullif(${cursor},'') is null or (logged_at,id) <
          (select logged_at,id from private.enl_login_history where id=nullif(${cursor},'')::bigint))
          and logged_at >= now()-interval '90 days'
          and (${from}='' or logged_at >= (nullif(${from},'')::timestamp at time zone 'Asia/Seoul'))
          and (${to}='' or logged_at < ((nullif(${to},'')::timestamp+interval '1 day') at time zone 'Asia/Seoul'))
          and (${term}='' or display_name ilike '%'||${term}||'%'
            or affiliation ilike '%'||${term}||'%' or role_label ilike '%'||${term}||'%')
        order by h.logged_at desc,h.id desc limit 51`;
      return json({ok:true,rows:rows.slice(0,50),more:rows.length>50});
    }

    if(action.startsWith("platform_"))return await platformRequest(sql,actor,body,json);
    let feed=clean(body.feed);
    if(action.startsWith("activity_")&&feed!=="incident"&&!await serviceAllowed(sql,actor,"history")){
      if(feed)return json({ok:false,message:"service_unavailable"},403);
      if(!feed)feed="incident";
    }
    if(feed&&!["all","common","incident","risk","tbm","organization","training","msds"].includes(feed))return json({ok:false,message:"invalid_feed"},400);
    if(action==="activity_cleanup_audit"){
      if(actor.role!=="safety")return json({ok:false,message:"forbidden"},403);
      const rows=await sql`select id::text,actor_name,at,mode,scope,reason,coalesce((scope->>'removedCount')::int,cardinality(event_ids)) as count,restored_at,restored_by,restore_reason
        from private.enl_platform_cleanup where (${feed} in ('','all') or scope->>'feed'=${feed}) and id<coalesce(nullif(${clean(body.before)},'')::bigint,9223372036854775807) order by id desc limit 51`;
      return json({ok:true,rows:rows.slice(0,50),more:rows.length>50});
    }
    if(["activity_count","activity_open","activity_list","activity_page","activity_document","activity_delete","activity_restore","activity_remove","activity_remove_preview"].includes(action)){
      const safety=actor.role==="safety",field=actor.role==="field"&&!!actor.siteId&&["현장소장","파트장","서무"].includes(actor.position);
      if(!safety&&!field&&!["manager","executive"].includes(actor.role))return json({ok:false,message:"forbidden"},403);
      const legacyKey=safety?actor.id:JSON.stringify([actor.role,actor.siteId,actor.id]);
      const readKey=feed?'hub-history:'+feed+':'+legacyKey:legacyKey;
      const from=clean(body.fromDate),to=clean(body.toDate);
      const dayOk=(v:string)=>!v||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v&&v>="1900-01-01"&&v<="9998-12-31");
      if(action==="activity_remove"||action==="activity_remove_preview"){
        if(!safety)return json({ok:false,message:"forbidden"},403);
        const mode=clean(body.mode),id=clean(body.id),preview=action==="activity_remove_preview";
        if(!["one","range","all"].includes(mode)||(mode==="one"?!/^\d{1,18}$/.test(id):!!id)||
           (mode==="range"?(!from||!to||!dayOk(from)||!dayOk(to)||from>to):!!from||!!to)||
           (!preview&&body.confirmed!==true))return json({ok:false,message:"invalid_delete_scope"},400);
        return await sql.begin(async(tx:any)=>{
          const [operator]=await tx`select 1 from public.enl_hq_users where user_id=${actor.id} and active and role='safety' for share`;
          if(!operator)return json({ok:false,message:"forbidden"},403);
          const rows=await tx`select e.id::text as id from private.enl_activity_events e
            where e.id in (select h.id from private.enl_platform_history h
              where h.happened_at>now()-interval '720 hours' and (${feed} in ('','all') or h.module_key=${feed})
              and (${mode}<>'one' or h.id=nullif(${id},'')::bigint)
              and (${mode}<>'range' or (h.happened_at >= (nullif(${from},'')::date::timestamp at time zone 'Asia/Seoul')
                and h.happened_at < ((nullif(${to},'')::date+1)::timestamp at time zone 'Asia/Seoul'))))
            and e.listed order by e.id ${preview?tx``:tx`for update of e`}`;
          const ids=rows.map((r:any)=>r.id);
          if(mode!=="one"){
            const token=await sha256Hex(JSON.stringify([actor.id,feed,mode,from,to,ids]));
            if(preview)return json({ok:true,count:ids.length,token});
            if(body.previewToken!==token)return json({ok:false,message:"preview_changed"},409);
          }else if(preview)return json({ok:true,count:ids.length});
          if(ids.length){
            // Older databases require explicit removal of the feed's per-user read markers.
            await tx`delete from private.enl_activity_reads where event_id in
              (select value::bigint from jsonb_array_elements_text(${tx.json(ids)}::jsonb))`;
            await tx`delete from private.enl_activity_events where id in
              (select value::bigint from jsonb_array_elements_text(${tx.json(ids)}::jsonb))`;
            await tx`insert into private.enl_platform_cleanup(actor_id,actor_name,mode,scope,reason,event_ids)
              values (${actor.id},${actor.name},${mode},${tx.json({id,from,to,feed,permanent:true,removedCount:ids.length})}::jsonb,'','{}'::bigint[])`;
          }
          return json({ok:true,removed:ids.length});
        });
      }
      if(action==="activity_delete"||action==="activity_restore"){
        if(!safety)return json({ok:false,message:"forbidden"},403);
        const mode=action==="activity_restore"?"restore":clean(body.mode),id=clean(body.id);
        if(body.confirmed!==true||!["one","range","all","restore"].includes(mode)||((mode==="restore")!==(action==="activity_restore"))||
           (["one","restore"].includes(mode)?!/^\d{1,18}$/.test(id):!!id)||
           (mode==="range"?(!from||!to||!dayOk(from)||!dayOk(to)||from>to):!!from||!!to))
          return json({ok:false,message:"invalid_delete_scope"},400);
        const reason=clean(body.reason),password=body.password;
        if(reason.length<2||reason.length>1000||typeof password!=="string"||!password||password.length>256)return json({ok:false,message:"reauth_and_reason_required"},400);
        const entered=await sha256Hex(password);
        return await sql.begin(async(tx:any)=>{
          const [credential]=await tx`select password_hash from public.enl_hq_users where user_id=${actor.id} and active and role='safety' for share`;
          if(!credential)return json({ok:false,message:"forbidden"},403);
          await tx`insert into private.enl_incident_delete_attempts(actor_id) values(${actor.id}) on conflict do nothing`;
          const [attempt]=await tx`select * from private.enl_incident_delete_attempts where actor_id=${actor.id} for update`;
          const fresh=Date.now()-new Date(attempt.window_started_at).getTime()<900000,failures=fresh?attempt.failures:0;
          if(failures>=5)return json({ok:false,message:"password_attempts_exceeded"},429);
          if(credential.password_hash!==entered){
            await tx`update private.enl_incident_delete_attempts set failures=${failures+1},window_started_at=case when ${fresh} then window_started_at else now() end where actor_id=${actor.id}`;
            return json({ok:false,message:"password_incorrect"},403);
          }
          await tx`update private.enl_incident_delete_attempts set failures=0 where actor_id=${actor.id}`;
          if(mode==="restore"){
            const [restored]=await tx`with batch as (update private.enl_platform_cleanup set restored_at=now(),restored_by=${actor.id},restore_reason=${reason}
              where id=${id}::bigint and restored_at is null and not (scope ? 'permanent') and (${feed} in ('','all') or scope->>'feed'=${feed}) returning event_ids),
              changed as (update private.enl_activity_events set listed=true where not listed and id in (select unnest(event_ids) from batch) returning id)
              select count(*)::int as count from changed`;
            return json({ok:true,restored:restored.count});
          }
          const [result]=await tx`with removed as (update private.enl_activity_events set listed=false where listed
            and (${feed} in ('','all') or coalesce(module_key,case when split_part(kind,'_',1) in ('hq','site','personnel') then 'common' else 'incident' end)=${feed})
            and (${mode}<>'one' or id=nullif(${id},'')::bigint)
            and (${mode}<>'range' or happened_at >= (nullif(${from},'')::date::timestamp at time zone 'Asia/Seoul')
              and happened_at < ((nullif(${to},'')::date+1)::timestamp at time zone 'Asia/Seoul')) returning id)
            insert into private.enl_platform_cleanup(actor_id,actor_name,mode,scope,reason,event_ids)
            select ${actor.id},${actor.name},${mode},${tx.json({id,from,to,feed})}::jsonb,${reason},coalesce(array_agg(id),'{}'::bigint[]) from removed returning cardinality(event_ids) as removed`;
          return json({ok:true,removed:result.removed});
        });
      }
      // Both the unread count and every search/page use this same server-verified scope.
      const permitted=!field?sql`true`:sql`(
        (e.site_id=${actor.siteId} and (e.module_key<>'incident' or exists (
          select 1 from public.enl_incident_active a where a.incident_id=e.incident_id and a.site_id=${actor.siteId}
          and not (coalesce(a.payload#>>'{bulkInvalidation,active}','false')='true'
            and coalesce(a.payload#>>'{historicalOrigin,batchId}','')<>'' and coalesce(a.payload#>>'{historicalOrigin,candidateId}','')<>''
            and coalesce(a.payload#>>'{externalInitialApproval,state}','') in ('verified','unverifiable')))))
        or (e.module_key='common' and nullif(e.site_id,'') is null and e.actor_role in ('safety','manager','executive','final'))
      )`;
      const visible=sql`(${body.recentOnly!==true} or e.happened_at>now()-interval '720 hours') and (${feed} in ('','all') or e.module_key=${feed}) and (${permitted})`;
      if(action==="activity_count"){
        const [r]=await sql`select count(*)::int as unread from private.enl_platform_history e
          left join private.enl_history_checkpoints c on c.actor_id=${readKey}
          where ${visible} and (c.seen is null or (e.write_xid>=pg_snapshot_xmin(c.seen) and not pg_visible_in_snapshot(e.write_xid,c.seen))) and not exists
          (select 1 from private.enl_activity_reads r where r.actor_id=${legacyKey} and r.event_id=e.id)`;
        return json({ok:true,unread:r.unread});
      }
      if(action==="activity_document"){
        const id=clean(body.incidentId);
        if(!safety){
          const [active]=await sql`select site_id,payload from public.enl_incident_active where incident_id=${id}`;
          const doc=parsePayload(active?.payload);
          if(!doc||bulkInactive(doc)||(field?active.site_id!==actor.siteId:!reportVisibleToReaders(doc)))
            return json({ok:false,message:"not_found"},404);
          return json({ok:true,archived:false});
        }
        const [r]=await sql`select case when d.deleted_at is not null then s.payload end as payload,s.site_id,d.deleted_at,d.deleted_by_name,d.reason from public.enl_incident_shared s
          left join private.enl_incident_deletions d using(incident_id) where s.incident_id=${id}`;
        if(r&&!r.deleted_at)return json({ok:true,archived:false});
        if(r){
          return json({ok:true,archived:true,incident:parsePayload(r.payload),deletedAt:r.deleted_at,deletedBy:r.deleted_by_name,reason:r.reason});
        }
        const [old]=await sql`select coalesce(before_payload,private.enl_evidence_get(before_hash)) as doc,changed_at,editor_name
          from public.enl_incident_audit where incident_id=${id} and action='delete' order by changed_at desc limit 1`;
        if(!old?.doc)return json({ok:false,message:"archive_not_found"},404);
        return json({ok:true,archived:true,incident:parsePayload(old.doc),deletedAt:old.changed_at,deletedBy:old.editor_name});
      }
      const cursor=action==="activity_page"?clean(body.before):"";
      if(action==="activity_page"&&!/^\d{1,18}$/.test(cursor))return json({ok:false,message:"invalid_cursor"},400);
      const term=clean(body.search).toLowerCase().replace(/\s+/g," ");
      if(!dayOk(from)||!dayOk(to)||from&&to&&from>to||term.length>120)return json({ok:false,message:"invalid_history_filter"},400);
      // One statement, one MVCC snapshot. Concurrent later commits remain unread,
      // even if their sequence values or timestamps precede the displayed rows.
      const rows=await sql`with marked as (
          insert into private.enl_history_checkpoints(actor_id,seen,marked_at)
          select ${readKey},pg_current_snapshot(),statement_timestamp() where ${action==="activity_open"}
          on conflict(actor_id) do update set seen=excluded.seen,marked_at=excluded.marked_at
          where excluded.marked_at>=enl_history_checkpoints.marked_at returning actor_id)
        select id::text as id,incident_id,happened_at,actor_name,actor_role,site_name,site_id,incident_title,occurred_text,kind,display_sentence as sentence,role_label,module_key,result_label
        from private.enl_platform_history e where ${visible} and (nullif(${cursor},'') is null or (happened_at,id) <
          (select happened_at,id from private.enl_activity_events where id=nullif(${cursor},'')::bigint))
        and (nullif(${from},'') is null or happened_at >= (nullif(${from},'')::date::timestamp at time zone 'Asia/Seoul'))
        and (nullif(${to},'') is null or happened_at < ((nullif(${to},'')::date+1)::timestamp at time zone 'Asia/Seoul'))
        and (nullif(${clean(body.module)},'') is null or module_key=${clean(body.module)})
        and (nullif(${clean(body.result)},'') is null or result_label=${clean(body.result)})
        and (nullif(${clean(body.kind)},'') is null or kind=${clean(body.kind)})
        and (nullif(${clean(body.site)},'') is null or strpos(coalesce(site_name,'')||' '||coalesce(site_id,''),${clean(body.site)})>0)
        and (nullif(${clean(body.person)},'') is null or strpos(coalesce(actor_name,'')||' '||coalesce(actor_id,''),${clean(body.person)})>0)
        and not exists(select 1 from unnest(string_to_array(${term},' ')) word where
          strpos(replace(lower(concat_ws(' ',display_sentence,role_label,incident_id,occurred_text,
            case when kind='view' then '최초조회 열람' when kind in ('supplement_request','corrective_reject') then '보완요청'
            when kind='corrective_approve' then '재발방지조치승인 최종사고승인' when kind='plan_create' then '재발방지계획작성 현장조치요청'
            when kind='corrective_submit' then '재발방지조치작성 안전관리자제출' when kind='final_approval' then '최종결재 종결처리'
            when kind='executive_sign' then '결재완료' when kind='approve' then '최초사고승인' when kind='create' then '최초사고등록'
            when kind like 'personnel_%' or kind like 'hq_%' then '사용자설정' when kind like 'site_%' then '현장설정' end)),' ',''),word)=0)
        order by e.happened_at desc,e.id desc limit 51`;
      return json({ok:true,rows:rows.slice(0,50),more:rows.length>50});
    }

    // Shared dashboard: authenticated HQ read access, no incident content or writes.
    if(action==="dashboard_read"){
      if(!["safety","manager","executive"].includes(actor.role))return json({ok:false,message:"forbidden"},403);
      const verified=await verifyActor(sql,body,true);
      if(!verified)return json({ok:false,message:"auth_proof_required"},403);
      const sites=await sql`select site_id,site_name,site_type,region,address,regular_count,daily_count,total_count,manager_name,part_name,clerk_name,active,start_date,to_jsonb(enl_site_master)->>'contract_end_date' as contract_end_date,to_jsonb(enl_site_master)->>'contract_period' as contract_period from public.enl_site_master order by site_name`;
      const metrics=await sql`select site_id as "siteId",payload->>'occurredAt' as "occurredAt",payload->>'status' as status,payload->>'category' as category,
        jsonb_build_object('damageParty',payload#>>'{reportDetails,damageParty}','injuredName',coalesce(nullif(payload#>>'{reportDetails,injuredName}',''),payload->>'injuredName'),'job',coalesce(nullif(payload#>>'{reportDetails,job}',''),payload->>'job'),'damagedItem',coalesce(nullif(payload#>>'{reportDetails,damagedItem}',''),payload->>'damagedItem')) as "reportDetails",payload->>'priority' as priority,payload->>'severity' as severity,payload->'potentialMajor' as "potentialMajor",payload->>'recordMode' as "recordMode",payload->'historicalTransfer'->>'mode' as "transferMode",payload->'historicalImport'->'enabled' as "historicalEnabled" from public.enl_incident_active where not (coalesce(payload->'bulkInvalidation'->>'active','false')='true' and coalesce(payload->'historicalOrigin'->>'batchId','')<>'' and coalesce(payload->'historicalOrigin'->>'candidateId','')<>'' and coalesce(payload->'externalInitialApproval'->>'state','') in ('verified','unverifiable'))`;
      return json({ok:true,sites,metrics:metrics.map(({reportDetails,...i}:any)=>({...i,category:(globalThis as any).ENLDamage.bucket({...i,reportDetails}),historicalTransfer:{mode:i.transferMode},historicalImport:{enabled:i.historicalEnabled===true}}))});
    }

    if(action==="approval_roster_legacy_disabled"){
      if(!["safety","manager","executive"].includes(actor.role))return json({ok:false,message:"forbidden"},403);
      const users=await sql`select user_id,name,role,position,department from public.enl_hq_users where active=true and role in ('safety','manager','executive','final') order by name`;
      return json({ok:true,users:users.map((u:any)=>({id:clean(u.user_id),name:clean(u.name),role:roleNorm(u.role),position:clean(u.position),department:clean(u.department)}))});
    }

    if(action==="pull"){
      if(!["worker","field","safety","manager","executive"].includes(actor.role))return json({ok:false,message:"forbidden"},403);
      let rows:any[];if(["worker","field"].includes(actor.role)){if(!actor.siteId)return json({ok:false,message:"site_required"},400);rows=await sql`select payload from public.enl_incident_active where site_id=${actor.siteId} order by updated_at desc`;}else rows=await sql`select payload from public.enl_incident_active order by updated_at desc`;
      const raw=rows.map((r:any)=>parsePayload(r.payload)).filter((i:any)=>i&&!bulkInactive(i));
      const deleted=await sql`select incident_id from private.enl_incident_deletions where (${'worker'===actor.role||'field'===actor.role} = false or site_id=${actor.siteId})`;
      const deletedIds=deleted.map((r:any)=>r.incident_id);
      if(actor.role==="worker"){const incidents:any[]=[];for(const i of raw){if(isMine(i,actor)){const mine={...i};if(reportApproved(i)&&(clean(i.approvedAt)||isBulkImported(i)))mine.workerPublic=publicSummary(i);incidents.push(mine);}else{const pub=publicIncident(i);if(pub)incidents.push(pub);}}incidents.sort((a,b)=>new Date(b.occurredAt||0).getTime()-new Date(a.occurredAt||0).getTime());return json({ok:true,incidents,deletedIds,workerPublicMode:true});}
      if(["manager","executive"].includes(actor.role)){
        const incidents=raw.map(readerIncident).filter(Boolean);
        if(body.includeUnreadReports!==true)return json({ok:true,incidents,deletedIds});
        // Restrict the count to this authenticated reader's visible reports. The
        // notification recipient list is separate from per-user read tracking.
        const candidates=incidents.map(i=>i.id);
        const unread=candidates.length?await sql`select id from jsonb_array_elements_text(${sql.json(candidates)}::jsonb) ids(id)
          where not exists(select 1 from public.enl_document_views v where v.incident_id=ids.id
            and v.viewer_id=${actor.id} and v.document_type in ('incident_report','final_pdf'))`:[];
        return json({ok:true,incidents,deletedIds,unreadReportIds:unread.map(r=>r.id)});
      }
      return json({ok:true,incidents:raw,deletedIds});
    }

    if(action.startsWith('inbox_'))return await inboxAction(sql,actor,body,json);
    if(action.startsWith('talk_'))return await talkAction(sql,actor,body,now,json,writeAudit);
    if(action==='closing_inbox'){
      if(!['field','safety'].includes(actor.role))return json({ok:false,message:'forbidden'},403);
      const rows=await sql`select incident_id from public.enl_incident_active where (${actor.role}::text='safety' or site_id=${actor.siteId})
        and payload#>>'{corrective,status}'='submitted' and private.enl_closing_step(payload,${(actor.role==='safety'?'hq:':'site:')+actor.id})->>'canSign'='true'`;
      return json({ok:true,ids:rows.map((r:any)=>r.incident_id)});
    }
    if(action==="closing_status"||action==="closing_sign"){
      if(!['safety','field'].includes(actor.role))return json({ok:false,message:"forbidden"},403);
      const id=clean(body.incidentId),accountKey=(actor.role==='field'?'site:':'hq:')+actor.id;
      return await sql.begin(async(sql:any)=>{
        await sql`select set_config('enl.actor',${JSON.stringify({id:actor.id,role:actor.role})},true)`;
        const [row]=await sql`select site_id,payload,private.enl_closing_step(payload::jsonb,${accountKey}) route,
           encode(sha256(convert_to(payload::jsonb::text,'UTF8')),'hex') digest from public.enl_incident_active where incident_id=${id} for update`;
        const prev=parsePayload(row?.payload);
        if(!prev||row.site_id!==prev.siteId||(actor.role==='field'&&row.site_id!==actor.siteId))return json({ok:false,message:'forbidden'},403);
        const version=versionOf(prev._syncVersion),route=row.route;
        if(!route||!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion>version)return json({ok:false,message:'enl_sync_conflict_version'},409);
        if(action==='closing_status')return json({ok:true,route});
        const note=clean(body.note);
        if(!route.canSign||body.stage!==route.stage||note.length>2000||route.stage!=='safety'&&note)return json({ok:false,message:'approval_turn_not_ready'},403);
        if(body.expectedVersion!==version){
          const [source]=await sql`select encode(sha256(convert_to(private.enl_talk_document(payload,${String(body.expectedVersion)})::text,'UTF8')),'hex') digest from public.enl_incident_active where incident_id=${id}`;
          if(!source?.digest)return json({ok:false,message:'enl_sync_conflict_version'},409);
          row.digest=source.digest;
        }
        const doc={type:'closing',id,version:body.expectedVersion,path:route,note,digest:row.digest};
        const [proof]=await sql`select private.enl_pk_consume(${accountKey},${await sha256Hex(body.deviceSession||'')},${String(body.passkeyTicket||'')},${JSON.stringify(doc)}::text::jsonb) as receipt`;
        if(!proof||proof.receipt==='deny'||proof.receipt==='legacy')return json({ok:false,message:'passkey_required'},403);
        const after=await applyClosing(sql,prev,actor,note,route,row.digest,now,{authentication:'passkey',inkRef:await receiptRef(sql,proof.receipt)});
        return json({ok:true,incident:after});
      });
    }

    if(action==="executive_decide"||action==="final_document"||action==="approval_recall"){
      if(action==="approval_recall"&&actor.role!=="safety")return json({ok:false,message:"forbidden"},403);
      const fieldPrint=action==="final_document"&&actor.role==="field"&&["현장소장","파트장","서무"].includes(clean(actor.position));
      if(!["safety","manager","executive"].includes(actor.role)&&!fieldPrint)return json({ok:false,message:"forbidden"},403);
      const incidentId=clean(body.incidentId);
      return await sql.begin(async(sql:any)=>{
        await sql`select set_config('enl.actor',${JSON.stringify({id:actor.id,role:actor.role})},true)`;
        const rr=await sql`select site_id,payload from public.enl_incident_active where incident_id=${incidentId} for update`,row=rr[0],prev=parsePayload(row?.payload);
        if(!prev)return json({ok:false,message:"not_found"},404);
        if(action==="final_document"){
          if(fieldPrint&&(!actor.siteId||clean(row.site_id)!==actor.siteId||clean(prev.siteId)!==actor.siteId))return json({ok:false,message:"forbidden"},403);
          if(prev.status!=="closed")return json({ok:false,message:"closed_required"},409);
          const records=await sql`select payload,document_number from public.enl_final_documents where incident_id=${incidentId}`;
          const record=records[0]?.payload||prev;
          await sql`insert into public.enl_document_views(incident_id,document_type,viewer_id,viewer_name,viewer_role,first_viewed_at) values(${incidentId},'final_pdf',${actor.id},${actor.name},${actor.role},${now}) on conflict do nothing`;
          return json({ok:true,ink:await incidentInk(sql,record),incident:actor.role==='safety'||fieldPrint?record:readerIncident(record),documentNumber:records[0]?.document_number||null,archived:!!records.length});
        }
        if(action==="approval_recall"){
          const ap=prev.executiveApproval,note=clean(body.note);
          if(!note||note.length>1000)return json({ok:false,message:"recall_reason_required"},400);
          if(prev.status!=="approved"||prev.corrective?.status!=="approved"||ap?.state!=="pending")
            return json({ok:false,message:"not_pending_approval"},409);
          if(!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion!==versionOf(prev._syncVersion)||
             !Number.isSafeInteger(body.approvalRound)||body.approvalRound!==ap.round)
            return json({ok:false,message:"enl_sync_conflict_version"},409);
          await sql`select set_config('enl.recall_reason',${note},true)`;
          const envelope={_syncBaseVersion:body.expectedVersion,_syncMutationId:"recall:"+crypto.randomUUID()};
          const [saved]=await sql`update public.enl_incident_shared set payload=payload||${sql.json(envelope)}::jsonb,updated_at=${now}
            where incident_id=${incidentId} returning payload`;
          const after=parsePayload(saved.payload);
          if(after?.executiveApproval?.state!=="recalled")throw new Error("recall_transition_unavailable");
          await writeAudit(sql,incidentId,clean(row.site_id),"approval_recall",actor,prev,after,now);
          return json({ok:true,incident:after});
        }
        if(actor.role!=="executive")return json({ok:false,message:"forbidden"},403);
        const ap=prev.executiveApproval;
        if(!ap?.roster?.some((u:any)=>u.id===actor.id))return json({ok:false,message:"not_assigned_approver"},403);
        const decision=clean(body.decision),note=clean(body.note);
        if(!['approve','reject'].includes(decision)||note.length>2000||(decision==='reject'&&!note))return json({ok:false,message:"decision_reason_required"},400);
        if(ap.signatures?.some((u:any)=>u.id===actor.id)&&decision==='approve')return json({ok:true,duplicate:true,incident:readerIncident(prev)});
        if(ap.state!=="pending"||prev.status!=="approved"||prev.corrective?.status!=="approved")return json({ok:false,message:"not_pending_approval"},409);
        const plan=(globalThis as any).ENLExecutiveApproval.describe(ap);
        if(!plan.valid)return json({ok:false,message:"president_approver_required"},409);
        if(!(globalThis as any).ENLExecutiveApproval.canDecide(ap,actor.id))return json({ok:false,message:"approval_turn_not_ready"},409);
        // The pending round locks all report edits. Independent signatures can
        // therefore accept an older version within the SAME explicitly named round.
        const expected=versionOf(body.expectedVersion),current=versionOf(prev._syncVersion);
        if(body.expectedVersion===undefined||expected<1||expected>current||(expected!==current&&body.approvalRound!==ap.round)||(body.approvalRound!==undefined&&body.approvalRound!==ap.round))return json({ok:false,message:"enl_sync_conflict_version"},409);
        const [proof]=await sql`select private.enl_pk_consume(${'hq:'+actor.id},${await sha256Hex(body.deviceSession||'')},
          ${String(body.passkeyTicket||'')},jsonb_build_object('type','executive','id',incident_id,'round',${ap.round}::int,
          'version',${expected}::int,'decision',${decision}::text,'note',${note}::text,
          'digest',encode(sha256(convert_to(private.enl_talk_document(payload::jsonb,${String(expected)})::text,'UTF8')),'hex'))) as receipt
          from public.enl_incident_active where incident_id=${incidentId}`;
        if(!proof||proof.receipt==='deny')return json({ok:false,message:'passkey_required'},403);
        const after=await applyExecutive(sql,prev,actor,note,decision,now,proof.receipt==='legacy'?{}:{authentication:'passkey',inkRef:await receiptRef(sql,proof.receipt)});
        return json({ok:true,incident:readerIncident(after)});
      });
    }

    if(action==="acknowledge"||action==="approval_roster")return json({ok:false,message:"approval_retired_read_only"},410);

    if(["view","revision_list","historical_reauth","correct_closed","erp_record","export_snapshot","export_completed"].includes(action)){
      const incidentId=clean(body.incidentId);if(!incidentId)return json({ok:false,message:"incident_required"},400);
      return await sql.begin(async(sql:any)=>{
        await sql`select set_config('enl.actor',${JSON.stringify({id:actor.id,role:actor.role})},true)`;
        const rows=await sql`select site_id,payload from public.enl_incident_active where incident_id=${incidentId} for update`,row=rows[0],prev=parsePayload(row?.payload);
        if(!prev)return json({ok:false,message:"not_found"},404);
        if(!["safety","manager","executive"].includes(actor.role)&&clean(row.site_id)!==actor.siteId)return json({ok:false,message:"forbidden"},403);
        if(actor.role==="worker"&&!(action==="view"&&body.visitId&&isMine(prev,actor)))return json({ok:false,message:"forbidden"},403);
        if(action==="view"){
          const visit=clean(body.visitId);
          if(visit&&!validVisit(visit))return json({ok:false,message:"invalid_visit"},400);
          await sql`insert into public.enl_document_views(incident_id,document_type,viewer_id,viewer_name,viewer_role,first_viewed_at) values(${incidentId},'incident_report',${actor.id},${actor.name},${actor.role},${now}) on conflict do nothing`;

          return json({ok:true,viewed:true});
        }
        if(action==="revision_list"){
          if(!["safety","manager","executive"].includes(actor.role))return json({ok:false,message:"forbidden"},403);
          const revisions=await sql`select revision,reason,editor_id,editor_name,created_at,coalesce(changes,private.enl_evidence_get(changes_hash)) as changes,coalesce(before_payload,private.enl_evidence_get(before_hash)) as before_payload,coalesce(after_payload,private.enl_evidence_get(after_hash)) as after_payload from public.enl_incident_revisions where incident_id=${incidentId} order by revision desc`;
          // Reader access follows the same medical-information limits as pull.
          for(const r of revisions){if(actor.role!=="safety")r.changes=r.changes.map((d:any)=>d.field==='reportDetails'?{field:d.field,before:readerIncident({...r.before_payload,reportDetails:d.before})?.reportDetails,after:readerIncident({...r.after_payload,reportDetails:d.after})?.reportDetails}:d.field==='summary'?{...d,before:readerMedicalText(d.before,r.before_payload?.reportDetails),after:readerMedicalText(d.after,r.after_payload?.reportDetails)}:d);delete r.before_payload;delete r.after_payload;}
          return json({ok:true,revisions});
        }
        if(action==="historical_reauth"){
          if(actor.role!=="safety")return json({ok:false,message:"forbidden"},403);
          if(!isHistoricalEditable(prev)||!["approved","closed"].includes(clean(prev.status)))return json({ok:false,message:"historical_correction_unavailable"},409);
          const rawPassword=body.reauthPassword;
          if(typeof rawPassword!=="string"||rawPassword.length<1||rawPassword.length>256)return json({ok:false,message:"historical_password_required"},400);
          const credential=await sql`select password_hash from public.enl_hq_users where user_id=${actor.id} and role='safety' and active=true limit 1`;
          if(!credential.length||!clean(credential[0].password_hash)||await sha256Hex(rawPassword)!==clean(credential[0].password_hash))return json({ok:false,message:"historical_password_invalid"},403);
          const permit=await issueHistoricalTicket(actor.id,incidentId,versionOf(prev._syncVersion));
          return json({ok:true,verified:true,incident:prev,reauthTicket:permit.ticket,expiresAt:permit.expiresAt});
        }
        if(actor.role!=="safety")return json({ok:false,message:"forbidden"},403);
        if(prev.status!=="closed"&&!(action==="correct_closed"&&prev.status==="approved"))return json({ok:false,message:"approved_or_closed_required"},409);
        const mutationId=clean(body.mutationId);if(!mutationId||mutationId.length>160)return json({ok:false,message:"mutation_id_required"},400);
        const requestHash=await sha256Hex(JSON.stringify(canonicalValue({action,incidentId,expectedVersion:body.expectedVersion,changes:body.changes,reason:body.reason,...(body.contractConfirmed===true?{contractConfirmed:true}:{}),record:body.record,snapshotId:body.snapshotId,fileHash:body.fileHash,filename:body.filename})));
        const duplicate=await sql`select action,editor_id,details from public.enl_incident_operations where incident_id=${incidentId} and mutation_id=${mutationId}`;
        if(duplicate.length){
          const prior=duplicate[0];
          if(prior.action!==action||prior.editor_id!==actor.id||prior.details?.requestHash!==requestHash)return json({ok:false,message:"mutation_id_conflict"},409);
          if(action==='export_completed'&&(prior.details?.snapshotId!==clean(body.snapshotId)||prior.details?.fileHash!==clean(body.fileHash)||prior.details?.filename!==clean(body.filename)))return json({ok:false,message:"mutation_id_conflict"},409);
          if(action==='export_snapshot'&&prior.details?.version!==versionOf(prev._syncVersion))return json({ok:false,message:'enl_sync_conflict_version'},409);
          if(action==='export_snapshot')return json({ok:true,duplicate:true,incident:prev,snapshotHash:prior.details?.hash,generatedAt:prior.details?.generatedAt,snapshotId:mutationId});
          return json({ok:true,duplicate:true,incident:prev});
        }
        if(body.expectedVersion===undefined||versionOf(body.expectedVersion)!==versionOf(prev._syncVersion))return json({ok:false,message:"enl_sync_conflict_version"},409);
        if(action==="correct_closed"&&isHistoricalEditable(prev)&&!await verifyHistoricalTicket(body.reauthTicket,actor.id,incidentId,versionOf(prev._syncVersion)))return json({ok:false,message:"historical_reauth_required"},403);
        if(action==="export_completed"){
          const source=await sql`select revision,details,editor_id from public.enl_incident_operations where incident_id=${incidentId} and mutation_id=${clean(body.snapshotId)} and action='export_snapshot'`;
          if(!source.length||source[0].editor_id!==actor.id||source[0].details?.version!==versionOf(prev._syncVersion)||source[0].details?.hash!==await finalHash(prev)||source[0].revision!==versionOf(prev.officialRecord?.revisionNumber)||! /^[a-f0-9]{64}$/i.test(clean(body.fileHash))||!clean(body.filename).endsWith('.xlsx'))return json({ok:false,message:"export_snapshot_required"},409);
          await sql`insert into public.enl_incident_operations(incident_id,mutation_id,action,revision,editor_id,editor_name,created_at,details) values(${incidentId},${mutationId},${action},${source[0].revision},${actor.id},${actor.name},${now},${sql.json({requestHash,snapshotId:clean(body.snapshotId),fileHash:clean(body.fileHash),filename:clean(body.filename).slice(0,240),status:'file_generated'})}::jsonb)`;
          return json({ok:true,generated:true});
        }
        if(action==="export_snapshot"){
          const digest=await finalHash(prev);
          await sql`insert into public.enl_incident_operations(incident_id,mutation_id,action,revision,editor_id,editor_name,created_at,details) values(${incidentId},${mutationId},${action},${versionOf(prev.officialRecord?.revisionNumber)},${actor.id},${actor.name},${now},${sql.json({requestHash,hash:digest,status:'snapshot_created',version:versionOf(prev._syncVersion),generatedAt:now})}::jsonb)`;
          return json({ok:true,incident:prev,snapshotHash:digest,generatedAt:now,snapshotId:mutationId});
        }
        let next:any;
        if(action==="correct_closed"){
          const result=correctedIncident(prev,body.changes,body.reason,actor,now);next=result.next;
          if(result.diff.some((d:any)=>d.field==="occurredAt")){
            const contracts=(globalThis as any).ENLContracts;
            const day=new Date(new Date(next.occurredAt).getTime()+9*3600000).toISOString().slice(0,10);
            const masterRows=await sql`select site_id,active,start_date,to_jsonb(enl_site_master)->>'contract_end_date' as contract_end_date,to_jsonb(enl_site_master)->>'contract_period' as contract_period from public.enl_site_master where site_id=${clean(row.site_id)} limit 1`;
            const master=masterRows[0]||{site_id:clean(row.site_id)},assessment=contracts.assess(master,day);
            const needsConfirmation=assessment.outsideContractPeriod===true||(assessment.currentStatus==='closed'&&assessment.statusAtOccurrence==='unknown');
            if(needsConfirmation&&body.contractConfirmed!==true)return json({ok:false,message:"contract_period_confirmation_required",detail:assessment.warning},409);
            const oldSnapshot=prev.siteContractSnapshot??null;
            next.siteContractSnapshot=contracts.snapshot(master,day,actor,needsConfirmation&&body.contractConfirmed===true);
            result.diff.push({field:"siteContractSnapshot",before:oldSnapshot,after:next.siteContractSnapshot});
          }
          await consumeFormDraft(sql,actor,body.formDraft,incidentId,clean(row.site_id));
          await sql`insert into public.enl_incident_revisions(incident_id,revision,mutation_id,reason,editor_id,editor_name,created_at,changes,before_payload,after_payload) values(${incidentId},${result.revision},${mutationId},${clean(body.reason)},${actor.id},${actor.name},${now},${sql.json(result.diff)}::jsonb,${sql.json(prev)}::jsonb,${sql.json(next)}::jsonb)`;
        }else{
          const record=body.record||{},reason=clean(body.reason);
          if(!reason||reason.length>2000)return json({ok:false,message:"revision_reason_required"},400);
          if(record.submitted!==true||!/^\d{4}-\d{2}-\d{2}$/.test(clean(record.draftedAt))||clean(record.documentNumber).length>120)return json({ok:false,message:"erp_record_invalid"},400);
          next=structuredClone(prev);next.officialRecord={...prev.officialRecord,erpManual:{submitted:true,documentNumber:clean(record.documentNumber),draftedAt:clean(record.draftedAt),recordedBy:actor.name,recordedById:actor.id,recordedAt:now,revision:versionOf(prev.officialRecord?.revisionNumber)}};
        }
        next._syncBaseVersion=versionOf(prev._syncVersion);next._syncMutationId=mutationId;next.updatedAt=now;next.lastModifiedBy=actor.name;next.lastModifiedAt=now;next.lastModifiedRole=actor.role;
        const saved=await sql`update public.enl_incident_shared set payload=${sql.json(next)}::jsonb,updated_at=${now} where incident_id=${incidentId} returning payload`;
        const after=parsePayload(saved[0].payload);
        await sql`insert into public.enl_incident_operations(incident_id,mutation_id,action,revision,editor_id,editor_name,created_at,details) values(${incidentId},${mutationId},${action},${versionOf(after.officialRecord?.revisionNumber)},${actor.id},${actor.name},${now},${sql.json({requestHash,reason:clean(body.reason)})}::jsonb)`;
        await writeAudit(sql,incidentId,clean(row.site_id),action,actor,prev,after,now);
        return json({ok:true,incident:after});
      });
    }

    if(action==="push"){
      if(!["worker","field","safety"].includes(actor.role))return json({ok:false,message:"forbidden"},403);
      const strong=await verifyActor(sql,body,true);if(!strong)return json({ok:false,message:"auth_proof_required"},403);actor=strong;
      const incoming=Array.isArray(body.incidents)?body.incidents:[],deletedIds=(Array.isArray(body.deletedIds)?body.deletedIds:[]).map(clean).filter(Boolean);
      if(deletedIds.length)return json({ok:false,message:"delete_requires_compliance_api"},409);
      return await sql.begin(async(sql:any)=>{
      await sql`select set_config('enl.actor',${JSON.stringify({id:actor.id,role:actor.role})},true)`;
      let pushed=0,ignored=0;const savedIncidents:any[]=[];
      for(const input of incoming){
        const {_formDraft:formDraft,...raw0}=input||{};
        if(!raw0||typeof raw0!=="object")continue;const id=clean(raw0.id),siteId=clean(raw0.siteId);if(!id||!siteId)continue;if(["worker","field"].includes(actor.role)&&siteId!==actor.siteId)continue;
        const incomingHistorical=isHistoricalTransfer(raw0);
        await sql`select pg_advisory_xact_lock(hashtextextended(${id},0))`;
        if(incomingHistorical){
          if(actor.role!=="safety")rejectWrite("historical_transfer_safety_only",403);
          const hm=historicalMeta(raw0);
          if(!hm.erpApproved||clean(raw0.status)!=="closed")rejectWrite("invalid_historical_transfer",400);
        }
        const rr=await sql`select incident_id,site_id,payload,created_at from public.enl_incident_active where incident_id=${id} limit 1 for update`,row=rr[0],prev=parsePayload(row?.payload);
        if(prev&&clean(raw0._syncMutationId)&&clean(raw0._syncMutationId)===clean(prev._syncMutationId)){savedIncidents.push(prev);ignored++;continue;}
        await consumeFormDraft(sql,actor,formDraft,id,siteId);
        if(prev&&comparableIncident(raw0)===comparableIncident(prev)){savedIncidents.push(prev);ignored++;continue;}
        // Check the locked row's version before comparing server-managed fields.
        // Otherwise an ordinary stale draft is misreported as record tampering.
        const baseVersion=Object.prototype.hasOwnProperty.call(raw0,"_syncBaseVersion")?versionOf(raw0._syncBaseVersion):versionOf(raw0._syncVersion);
        if(baseVersion!==versionOf(prev?._syncVersion))rejectWrite("enl_sync_conflict_version",409);
        const policy=validateLifecycle(prev,raw0,actor,now);
        if(bulkInactive(prev)){if(formDraft)rejectWrite("draft_incident_changed");ignored++;continue;} // A stale client may still hold a now-invalidated incident.
        if(!prev&&isBulkImported(raw0))rejectWrite("bulk_registration_requires_import_api",409);
        if(prev&&isBulkImported(prev)){
          if(legacyUnverified(prev)){
            const status=clean(raw0.status);
            if(!["reported","supplement","supplement_submitted","rejected","approved","closed"].includes(status))rejectWrite("bulk_legacy_workflow_invalid",409);
            if(actor.role!=="safety"&&(clean(raw0.approvedAt)!==clean(prev.approvedAt)||clean(raw0.approvedBy)!==clean(prev.approvedBy)||(!["approved","closed"].includes(clean(prev.status))&&["approved","closed"].includes(status))))rejectWrite("bulk_legacy_approval_proof_required",409);
          }else if(!["approved","closed"].includes(clean(raw0.status))||clean(raw0.approvedAt)!==clean(prev.approvedAt)||clean(raw0.approvedBy)!==clean(prev.approvedBy))rejectWrite("bulk_initial_approval_locked",409);
          if(prev.corrective&&!raw0.corrective)rejectWrite("bulk_followup_preservation_required",409);
          if(!isBulkImported(raw0)||["historicalOrigin","externalInitialApproval","bulkInvalidation"].some(k=>JSON.stringify(canonicalValue(prev[k]??null))!==JSON.stringify(canonicalValue(raw0[k]??null))))rejectWrite("bulk_record_scope_locked",409);
        }
        if(actor.role==="worker"&&prev&&!isMine(prev,actor)){if(formDraft)rejectWrite("forbidden",403);ignored++;continue;}
        if(prev&&isHistoricalTransfer(prev)&&actor.role!=="safety")rejectWrite("historical_transfer_locked",403);
        if(prev&&isHistoricalTransfer(prev)&&!incomingHistorical)rejectWrite("historical_transfer_locked",409);
        let next={...raw0,id,siteId};
        const contract=(globalThis as any).ENLContracts;
        const occurrenceDate=(i:any)=>{if(clean(i?.historicalTransfer?.occurredDate))return clean(i.historicalTransfer.occurredDate);const d=new Date(i?.occurredAt||"");return Number.isFinite(d.getTime())?new Date(d.getTime()+9*60*60*1000).toISOString().slice(0,10):""};
        if(!prev||clean(prev.siteId)!==siteId||occurrenceDate(prev)!==occurrenceDate(next)){
          const masterRows=await sql`select site_id,active,start_date,to_jsonb(enl_site_master)->>'contract_end_date' as contract_end_date,to_jsonb(enl_site_master)->>'contract_period' as contract_period from public.enl_site_master where site_id=${siteId} limit 1`;
          const master=masterRows[0]||{site_id:siteId},date=occurrenceDate(next),check=contract.assess(master,date);
          const needsConfirmation=(incomingHistorical||isManualArchive(raw0)||!!raw0.pastReport)&&(check.outsideContractPeriod===true||(check.currentStatus==="closed"&&check.statusAtOccurrence==="unknown"));
          const confirmed=actor.role==="safety"&&raw0.siteContractSnapshot?.confirmation?.confirmed===true;
          if(needsConfirmation&&!confirmed)rejectWrite("contract_period_confirmation_required",409,check.warning);
          next.siteContractSnapshot=contract.snapshot(master,date,actor,needsConfirmation&&confirmed);
        }else if(prev.siteContractSnapshot)next.siteContractSnapshot=structuredClone(prev.siteContractSnapshot);
        else delete next.siteContractSnapshot;
        if(prev&&comparableIncident(next)===comparableIncident(prev)){savedIncidents.push(prev);ignored++;continue;}
        next=preserveWorkflow(prev,next,actor);
        const requestedStatus=clean(raw0.status),prevReportHash=prev?await reportHash(prev):"",candidateHash=await reportHash(next);
        next=normalizeLifecycle(prev,next,actor,now);
        if(!prev)delete next.executiveApproval;
        const official:any=structuredClone(prev?.officialRecord||next?.officialRecord||{});
        if(!prev||next.corrective?.status!=='approved'){delete official.siteSigns;delete official.signRequest}
        if(!prev){
          next.reporterName=actor.name;next.reporterId=actor.id;next.registeredAt=now;
          official.reporter={id:actor.id,name:actor.name,role:actor.role,position:actor.position,siteId:actor.siteId,at:now,proof:actor.proof};
          next.status="reported";next.safetyNote="";next.approvedBy="";next.approvedAt=null;next.closedAt=null;
        }else if(isBulkImported(prev)){next.reporterName=prev.reporterName||"";next.reporterId=prev.reporterId||"";}else{next.reporterName=prev.reporterName||next.reporterName||(incomingHistorical?"기존 ERP 자료":actor.name);next.reporterId=prev.reporterId||next.reporterId||(incomingHistorical?"":actor.id);}
        const nextReportHash=await reportHash(next);
        if(prev&&!policy.costChanges.length&&!isManualArchive(prev)&&["approved","closed"].includes(clean(prev.status))&&prevReportHash!==nextReportHash){
          official.revisions=Array.isArray(official.revisions)?official.revisions:[];
          official.revisions.push({fromHash:prevReportHash,toHash:nextReportHash,byId:actor.id,by:actor.name,role:actor.role,position:actor.position,at:now});
          official.approvalInvalidatedAt=now;official.approvalInvalidatedBy=actor.name;
        }
        if(prev&&isManualArchive(prev)&&prevReportHash!==nextReportHash){
          official.historicalCostSupplementAudit=Array.isArray(official.historicalCostSupplementAudit)?official.historicalCostSupplementAudit:[];
          official.historicalCostSupplementAudit.push({byId:actor.id,by:actor.name,role:actor.role,at:now,note:"기존 사고내용 유지 · 미기재 비용 추가"});
        }
        if(requestedStatus==="supplement"&&actor.role==="safety"){
          next.status="supplement";next.approvedBy="";next.approvedAt=null;next.closedAt=null;
          next.supplement={...(next.supplement||{}),status:"waiting",requestedBy:actor.name,requestedById:actor.id,requestedAt:now};
          official.review={id:actor.id,name:actor.name,role:actor.role,position:actor.position,at:now,result:"supplement_requested",proof:actor.proof};
          official.reportHash="";
        }
        if(requestedStatus==="rejected"&&clean(prev?.status)!=="rejected"&&actor.role==="safety"){
          next.status="rejected";next.rejectedBy=actor.name;next.rejectedAt=now;next.approvedBy="";next.approvedAt=null;next.closedAt=null;
          official.review={id:actor.id,name:actor.name,role:actor.role,position:actor.position,at:now,result:"rejected",proof:actor.proof};
          official.reportHash="";
        }
        if(requestedStatus==="approved"&&!["approved","closed"].includes(clean(prev?.status))&&actor.role==="safety"){
          next.status="approved";next.approvedBy=actor.name;next.approvedAt=now;next.rejectionNote="";
          if(next.supplement&&typeof next.supplement==="object")next.supplement={...next.supplement,status:"accepted",approvedBy:actor.name,approvedById:actor.id,approvedAt:now};
          official.review={id:actor.id,name:actor.name,role:actor.role,position:actor.position,at:now,result:"approved",proof:actor.proof};
          official.approval={id:actor.id,name:actor.name,role:actor.role,position:actor.position,at:now,proof:actor.proof};
          official.reportHash=await reportHash(next);official.approvalInvalidatedAt=null;official.approvalInvalidatedBy="";
        }
        if(clean(next.corrective?.status)==="approved"&&clean(prev?.corrective?.status)!=="approved"&&!isHistoricalTransfer(next)){
          rejectWrite("closing_signature_required",403);
        }
        if(isHistoricalTransfer(next)){const hm=historicalMeta(next);official.transferClosure={id:actor.id,name:actor.name,role:actor.role,position:actor.position,at:now,source:"erp",erpApproved:true,erpApprovalDate:hm.erpApprovalDate,erpReference:hm.erpReference,existingActionEvidence:hm.existingActionEvidence,followUpType:hm.followType,closeReason:hm.closeReason||"ERP 기결재 과거사고 이력관리 목적 이관종결"};}
        official.lastModified={id:actor.id,name:actor.name,role:actor.role,position:actor.position,at:now};
        if(policy.costChanges.length)official.costAdditions=[...(prev?.officialRecord?.costAdditions||[]),...policy.costChanges];
        next.officialRecord=official;
        if(clean(next.status)==="closed"&&clean(prev?.status)!=="closed")next.officialRecord.finalHash=await finalHash(next);

        const prevCorr=JSON.stringify(prev?.corrective||null),nextCorr=JSON.stringify(next?.corrective||null);if(next.corrective&&prevCorr!==nextCorr)next.corrective={...next.corrective,lastModifiedBy:actor.name,lastModifiedRole:actor.role,lastModifiedPosition:actor.position,lastModifiedAt:now,submittedBy:next.corrective.submittedBy||actor.name};
        const hadBase=Object.prototype.hasOwnProperty.call(next,"_syncBaseVersion");
        if(!hadBase){next._syncBaseVersion=Object.prototype.hasOwnProperty.call(raw0,"_syncVersion")?versionOf(raw0._syncVersion):0;next._syncMutationId=`edge:${actor.id||"user"}:${id}:${crypto.randomUUID()}`;}
        else if(!clean(next._syncMutationId))next._syncMutationId=`edge:${actor.id||"user"}:${id}:${crypto.randomUUID()}`;
        if(versionOf(next._syncBaseVersion)!==versionOf(prev?._syncVersion))rejectWrite("enl_sync_conflict_version");
        next.lastModifiedBy=actor.name;next.lastModifiedRole=actor.role;next.lastModifiedPosition=actor.position||(actor.role==="worker"?"일반근로자":"");next.lastModifiedAt=now;next.updatedAt=now;
        // Pass the object to the JSON serializer; a pre-stringified value can reach
        // BEFORE triggers as a JSON string before the legacy normalizer runs.
        const saved=prev
          ?await sql`update public.enl_incident_shared set site_id=${siteId},payload=${sql.json(next)}::jsonb,updated_at=${now} where incident_id=${id} returning payload`
          :await sql`insert into public.enl_incident_shared(incident_id,site_id,payload,created_at,updated_at) values(${id},${siteId},${sql.json(next)}::jsonb,${now},${now}) returning payload`;
        const after=parsePayload(saved[0]?.payload)||next;
        const actionName=policy.costChanges.length?"cost_added":semanticAction(prev,after,requestedStatus,prevReportHash,nextReportHash);
        await writeAudit(sql,id,siteId,actionName,actor,prev,after,now);
        const ad=attachmentDiff(prev,after);
        if(ad.added.length)await writeAudit(sql,id,siteId,"attachment_add",actor,{attachments:[]},{attachments:ad.added},now);
        if(ad.removed.length)await writeAudit(sql,id,siteId,"attachment_delete",actor,{attachments:ad.removed},{attachments:[]},now);
        savedIncidents.push(after);pushed++;
      }
      return json({ok:true,pushed,ignored,deleted:0,incidents:savedIncidents});
      });
    }
    return json({ok:false,message:"invalid_action"},400);
  }catch(e:any){const m=String(e?.message||e);return json({ok:false,message:m,...(e?.responseDetail?{detail:e.responseDetail}:{})},e?.httpStatus||(m.includes("enl_sync_conflict")||clean(e?.code)==="40001"?409:500))}finally{await sql.end({timeout:1}).catch(()=>{})}
});
