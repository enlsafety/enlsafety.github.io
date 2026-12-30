import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {project,sections,validate,periods} from '../edge-functions/enl-client-dashboard/model.mjs'
import {bridge,ready,digest} from '../edge-functions/enl-client-dashboard/bridge.mjs'
import {admin} from '../edge-functions/enl-client-dashboard/report.mjs'
const now='2026-12-30',id='s01',period='2026-12'
const input={enabled:false,sections,period,revision:0,stats:{learnTotal:20,learnDone:12}}
const c=validate(input,now)
assert.throws(()=>validate({...input,enabled:true},now),/code_required/)
assert.throws(()=>validate({...input,copy:'예산'},now),/invalid_copy/)
assert.throws(()=>validate({...input,stats:{learnTotal:1,learnDone:2}},now),/invalid_count/)
assert.throws(()=>validate({...input,sections:['law']},now),/select_section/)
const site={site_id:id,site_name:'A'}
const rows=[{occurredAt:'2026-11-30T16:00:00Z',reportDetails:{injuredName:'비공개',damageParty:'customer'},category:'person',actionStatus:'approved'},{category:'property',occurredAt:now,actionStatus:'planned',due:'2026-12-20'}]
const docs={org:{lead:'비공개',supervisor:'비공개',teams:3,period:'2026-2'},policy:{year:2026,effective:'2026-01-01',revision:3,raw:'비공개'},risks:[{kind:'regular',hazards:2}]}
const run=scope=>project(site,{sections:scope,policy_copy:'비공개',policy_revision:2},[c],rows,docs,now,globalThis.ENLDamage.bucket)
const data=run(sections),r=data.months.at(-1)
assert.equal(data.months.length,24)
assert.equal(periods('2027-01-01').at(-2),'2026-12')
assert.deepEqual(r.accidents,{person:0,property:1,customer:1,other:0})
assert.deepEqual(r.education,[12,20]);assert.deepEqual(r.actions,[1,0,1])
assert.equal(data.docs.risk.hazards,2)
assert.doesNotMatch(JSON.stringify(data),/비공개|injuredName|site_id/)
assert.deepEqual(run(['organization']).months.at(-1),{period})
assert.deepEqual(Object.keys(run(['policy']).docs),['policy'])
assert.equal(ready(()=>undefined),false)
await assert.rejects(admin(()=>[],{action:'preview',actor:{id:'example'},site:id},now,false),/site_closed/)
const raw=readFileSync('edge-functions/enl-client-dashboard/index.ts','utf8')
const js=stripTypeScriptTypes(raw).replace(/^import .*$/gm,'')
let handler
const {check,today}=await import('../edge-functions/enl-client-dashboard/model.mjs')
const env={};const Deno={serve:f=>handler=f,env:{get:k=>env[k]}}
const postgres=()=>({begin:f=>f(()=>[])})
new Function('Deno','check','today','admin','bridge','digest','ready','postgres',js)(Deno,check,today,admin,bridge,digest,ready,postgres)
const request=(b,path='/client-dashboard',origin='https://safety.enlife.co.kr')=>handler(new Request('https://example.invalid/functions/v1/enl-hq-auth'+path,{method:'POST',headers:{'content-type':'application/json',origin,'x-enl-app':'incident-report-v2'},body:JSON.stringify(b)}))
const b={action:'list',actor:{role:'safety',id:'sample'},deviceSession:'a'.repeat(64),actorPasswordHash:'sample'}
assert.equal((await request(b,'')).status,410)
assert.equal((await request(b)).status,403)
assert.equal((await request({...b,actor:{role:'manager'}})).status,403)
assert.equal((await request({action:'issue'},'/client-dashboard','')).status,403)
const fixture={user_ref:'u',session_ref:'s',site_code:'A',role:'client_executive',issued_at:new Date().toISOString(),flow_id:'f'.repeat(32),request_id:'r'}
const g={origin_session:await digest('s'),subject_ref:await digest('u'),external_code:'A',flow_hash:await digest(fixture.flow_id),site_id:id,expires_at:new Date(Date.now()+10000)}
let used=false,active=true
const tx=(s,...args)=>{
 const t=s.join(' ')
 if(t.includes('select site_id,site_name'))return [site]
 if(t.includes('select site_id,revision'))return [{site_id:id,revision:2}]
 if(t.includes('count(*)::int n'))return [{n:0}]
 if(t.includes('insert into private.enl_client_grants'))return [g]
 if(t.includes('select g.*'))return [g]
 if(t.includes('set token_hash')){if(used)return [];used=true;return [g]}
 if(t.includes('select * from private.enl_client_settings'))return [{sections:['incident']}]
 return []
}
globalThis.fetch=async(url,opt)=>({ok:true,json:async()=>({...JSON.parse(opt.body),role:'client_executive',active,site_code:'A'})})
const call=(action,v={})=>bridge(tx,{...fixture,action,...v},now,()=>null)
const {code}=await call('issue')
await assert.rejects(call('exchange',{code,flow_id:'bad'}),/denied/)
const {token}=await call('exchange',{code})
await assert.rejects(call('exchange',{code}),/denied/)
assert.equal((await call('summary',{token,site:'s02'})).result.name,'A')
active=false
await assert.rejects(call('summary',{token}),/denied/)
console.log('PASS projection, auth, inactive site, legacy route, mock session checks and exchange')
const {createGateway}=await import('../edge-functions/enl-client-dashboard/gateway.mjs')
const origin='https://client.invalid',course='https://course.invalid'
const template=readFileSync('client-view.html','utf8')
const settings={origin,course,api:'https://api.invalid',key:'x'.repeat(48),template}
const start=new Request(origin+'/start')
assert.equal((await createGateway(settings)(start)).status,403)
const gate=createGateway({...settings,live:true})
const waiting=await gate(start)
assert.equal(waiting.status,200)
const flow_id=(await waiting.text()).match(/data-flow="([a-f0-9]+)"/)[1]
const cookie=waiting.headers.get('set-cookie').split(';')[0]
const post=(path,cookie,body,source=origin)=>gate(new Request(origin+'/'+path,{method:'POST',headers:{'content-type':'application/json',origin:source,cookie},body:JSON.stringify(body)}))
assert.equal((await post('exchange','',{code,flow_id})).status,403)
assert.equal((await post('exchange',cookie,{code,flow_id},course)).status,403)
globalThis.fetch=async(url,opt)=>({ok:true,json:async()=>JSON.parse(opt.body).action==='exchange'?{ok:true,token}:{ok:true,result:data}})
const success=await post('exchange',cookie,{code,flow_id})
assert.equal(success.status,204)
const session=success.headers.getSetCookie()[1].split(';')[0]
assert.equal((await post('summary',session,{flow_id:'0'.repeat(64)})).status,403)
const view=await post('summary',session,{flow_id})
assert.equal(view.status,200)
const html=await view.text()
assert.ok(!html.includes('/*CLIENT_PAYLOAD*/')&&!html.includes(token))
console.log('PASS gateway mock, isolated per-tab cookies, closed-by-default, origin validation')
