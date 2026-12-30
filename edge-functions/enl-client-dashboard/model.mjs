// All public projections are constructed here. No source records or form text are copied.
export const sections=['incident','education','tbm','corrective','organization','policy','risk']
export const fields=['learnTotal','learnDone','meetingTotal','meetingDone','inspections']
export const today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10)
export function fail(code,status=400){throw Object.assign(new Error(code),{status})}
export function check(v,code='invalid_input',status=400){if(!v)fail(code,status)}
export function validate(input,now){
 const d=input||{},code=String(d.code||'').trim().toUpperCase()
 check(!code||/^[A-Z0-9_-]{1,48}$/.test(code),'invalid_code')
 check(typeof d.enabled==='boolean'&&(!d.enabled||code),'code_required')
 check(Array.isArray(d.sections)&&d.sections.length&&d.sections.every(k=>sections.includes(k)),'select_section')
 const stats={}
 for(const k of fields){
  const n=d.stats?.[k]??null
  check(n===null||(Number.isInteger(n)&&n>=0&&n<=100000),'invalid_count')
  stats[k]=n
 }
 for(const k of ['learn','meeting']){
  const a=stats[k+'Total'],b=stats[k+'Done']
  check((a===null)===(b===null)&&b<=a,'invalid_count')
 }
 const copy=String(d.copy??'').trim()
 check(copy.length<=300&&!/[<>@]|https?:|www\.|\d{2,3}[ .-]?\d{3,4}[ .-]?\d{4}|예산|법령요지|인건비|비밀번호|주민등록/.test(copy),'invalid_copy')
 check(/^20\d\d-(0[1-9]|1[0-2])$/.test(d.period)&&d.period<=now.slice(0,7),'invalid_period')
 check(Number.isInteger(d.revision)&&d.revision>=0)
 return {enabled:d.enabled,code:code||null,sections:[...new Set(d.sections)],copy,period:d.period,stats,revision:d.revision}
}
const monthAt=(date,diff)=>new Date(Date.UTC(+date.slice(0,4),+date.slice(5,7)-1+diff,1)).toISOString().slice(0,7)
export const periods=now=>Array.from({length:24},(_,i)=>monthAt(now,i-23))
const normalizeDate=x=>{
 if(!x)return ''
 if(/[zZ]$|[+-]\d\d:?\d\d$/.test(x)&&Number.isFinite(Date.parse(x)))return new Date(Date.parse(x)+32400000).toISOString().slice(0,10)
 return /^\d{4}-\d\d-\d\d/.test(x)?x.slice(0,10):''
}
export function project(site,settings,stats,rows,docs,now,damage){
 const allowed=new Set(settings.sections)
 const data={name:site.site_name,asOf:now,sections:sections.filter(k=>allowed.has(k)),docs:{}}
 const series=periods(now).map(period=>{
  const r={period},v=stats.find(x=>x.period===period)?.stats||{}
  if(allowed.has('incident'))r.accidents={person:0,property:0,customer:0,other:0}
  if(allowed.has('corrective'))r.actions=[0,0,0]
  if(allowed.has('education'))r.education=[v.learnDone??null,v.learnTotal??null]
  if(allowed.has('tbm'))r.tbm=[v.meetingDone??null,v.meetingTotal??null]
  if(allowed.has('risk'))r.inspections=v.inspections??null
  return r
 })
 for(const i of rows){
  const day=normalizeDate(i.occurredAt)
  const r=series.find(x=>x.period===day.slice(0,7))
  if(!r||day>now)continue
  if(r.accidents)r.accidents[damage(i)]++
  if(r.actions&&i.actionStatus){
   const due=normalizeDate(i.due)
   r.actions[i.actionStatus==='approved'?0:due&&due<now?2:1]++
  }
 }
 if(allowed.has('organization'))data.docs.organization=docs.org?{lead:!!docs.org.lead,supervisor:!!docs.org.supervisor,teams:Number(docs.org.teams),period:docs.org.period}:null
 if(allowed.has('policy'))data.docs.policy=docs.policy?{year:docs.policy.year,effective:docs.policy.effective,goals:!!docs.policy.goals,copy:settings.policy_revision===docs.policy.revision?settings.policy_copy:''}:null
 if(allowed.has('risk'))data.docs.risk={ack:!!docs.ack,counts:['initial','regular','event'].map(k=>docs.risks.filter(x=>x.kind===k).length),hazards:docs.risks.reduce((n,r)=>n+Number(r.hazards),0)}
 data.months=series
 return data
}
