import { hasHealth as Deno, isAllowedOrigin } from "../_shared/device-runtime.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.5";

const ORIGIN="https://enlsafety.github.io";
const CLIENT="incident-report-v2";
const VERSION="4.8.13-personnel-r256";
const sharedSite=(id:string)=>id==="s24"||id==="s25";
const alp=(id:string)=>id==="s15"||id==="s16";
const FIELD_TITLES=["현장소장","파트장","서무"];
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"content-type, x-enl-app","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const clean=(v:any)=>String(v??"").trim();
const sameProof=(a:string,b:string)=>{let mismatch=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)mismatch|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return mismatch===0;};
const norm=(v:any)=>clean(v).replace(/\s+/g,"").toLocaleLowerCase("ko-KR");
const roleNorm=(v:any)=>clean(v)==="final"?"manager":clean(v);
const isFieldTitle=(v:any)=>FIELD_TITLES.includes(clean(v));
const stripTitle=(v:any)=>clean(v).replace(/ \((현장소장|파트장|서무)\)$/,'');
const sha256=async(v:string)=>{const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")};

// Only a complete domestic mobile number may establish a new worker's initial PIN.
function mobile(value:any){
  const s=clean(value);
  if(!/^[0-9 ()-]+$/.test(s))return "";
  const digits=s.replace(/\D/g,"");
  return /^(?:010\d{8}|01[16789]\d{7,8})$/.test(digits)?digits:"";
}
async function workerPin(phone:string){
  const digits=mobile(phone);
  return digits?await sha256(digits.slice(-4)):null;
}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
  if(req.method!=="POST")return json({ok:false,message:"method_not_allowed"},405);
  const origin=req.headers.get("origin")||"";if(!isAllowedOrigin(origin))return json({ok:false,message:"origin_not_allowed"},403);
  if(req.headers.get("x-enl-app")!==CLIENT)return json({ok:false,message:"invalid_client"},403);
  const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";if(!dbUrl)return json({ok:false,message:"server_not_configured"},500);
  let body:any={};try{body=await req.json()}catch{return json({ok:false,message:"invalid_json"},400)}
  const action=clean(body.action),rawActor=body.actor||{},actor={id:clean(rawActor.id),name:clean(rawActor.name),role:roleNorm(rawActor.role),position:clean(rawActor.position),siteId:clean(rawActor.siteId)},now=new Date().toISOString();
  const connection=postgres(dbUrl,{prepare:false,max:3,connect_timeout:5,idle_timeout:2});
  async function handle(sql:any){
    async function verifiedActor(){
      if(!actor.id)return null;
      if(actor.role==="safety"){
        const proof=clean(body.actorPasswordHash);if(!proof)return null;
        const rows=await sql`select user_id,name,role,position,active,password_hash from public.enl_hq_users where user_id=${actor.id} limit 1`,u=rows[0];
        if(!u||u.active!==true||roleNorm(u.role)!=="safety"||!clean(u.password_hash)||!sameProof(clean(u.password_hash),proof))return null;
        return {id:clean(u.user_id),name:clean(u.name),role:"safety",position:clean(u.position),siteId:""};
      }
      if(actor.role==="field"){
        const proof=clean(body.actorPinHash);if(!proof)return null;
        const rows=await sql`select personnel_id,site_id,name,job_title,access_role,active,pin_hash from public.enl_site_personnel where personnel_id::text=${actor.id} limit 1`,u=rows[0];
        if(!u||u.active!==true||clean(u.access_role)!=="field"||!isFieldTitle(u.job_title)||!clean(u.pin_hash)||!sameProof(clean(u.pin_hash),proof))return null;
        if(actor.siteId&&clean(u.site_id)!==actor.siteId)return null;
        return {id:clean(u.personnel_id),name:clean(u.name),role:"field",position:clean(u.job_title),siteId:clean(u.site_id)};
      }
      return null;
    }
    async function counts(siteId:string){
      const rows=await sql`select
        count(*) filter (where active) as active_total,
        count(*) filter (where active and access_role='worker') as active_workers,
        count(*) filter (where active and access_role='field') as active_field,
        count(*) filter (where not active) as inactive_total
        from public.enl_site_personnel where site_id=${siteId}`;
      const r=rows[0]||{};return {activeTotal:Number(r.active_total||0),activeWorkers:Number(r.active_workers||0),activeField:Number(r.active_field||0),inactiveTotal:Number(r.inactive_total||0)};
    }
    async function audit(saved:any,prev:any,v:any,actionName:string){
      // Pass objects to the driver's JSON serializer; pre-stringifying turns snapshots into JSON strings.
      await sql`insert into public.enl_personnel_audit(personnel_id,site_id,action,editor_id,editor_name,editor_role,editor_position,changed_at,before_payload,after_payload)
        values(${saved?.personnel_id||prev?.personnel_id||null},${saved?.site_id||prev?.site_id},${actionName},${v.id},${v.name},${v.role},${v.position},${now},${prev?sql.json(prev):null}::jsonb,${saved?sql.json(saved):null}::jsonb)`;
    }
    async function clearMasterIfOwned(prev:any){
      if(!prev||!isFieldTitle(prev.job_title))return;
      const sid=clean(prev.site_id),name=stripTitle(prev.name),title=clean(prev.job_title),rows=await sql`select manager_name,part_name,clerk_name from public.enl_site_master where site_id=${sid} limit 1`,m=rows[0];if(!m)return;
      if(title==="현장소장"&&norm(m.manager_name)===norm(name))await sql`update public.enl_site_master set manager_name='',manager_phone='',updated_at=${now} where site_id=${sid}`;
      if(title==="파트장"&&norm(m.part_name)===norm(name))await sql`update public.enl_site_master set part_name='',part_phone='',updated_at=${now} where site_id=${sid}`;
      if(title==="서무"&&norm(m.clerk_name)===norm(name))await sql`update public.enl_site_master set clerk_name='',clerk_phone='',updated_at=${now} where site_id=${sid}`;
    }
    async function syncMaster(saved:any){
      if(!saved||saved.active===false||clean(saved.access_role)!=="field")return;
      const sid=clean(saved.site_id),name=stripTitle(saved.name),phone=clean(saved.phone),title=clean(saved.job_title);
      if(title==="현장소장")await sql`update public.enl_site_master set manager_name=${name},manager_phone=${phone},updated_at=${now} where site_id=${sid}`;
      else if(title==="파트장")await sql`update public.enl_site_master set part_name=${name},part_phone=${phone},updated_at=${now} where site_id=${sid}`;
      else if(title==="서무")await sql`update public.enl_site_master set clerk_name=${name},clerk_phone=${phone},updated_at=${now} where site_id=${sid}`;
    }
    async function managerPinFromMaster(siteId:string,name:string,title:string){
      const rows=await sql`select manager_name,manager_phone,part_name,part_phone,clerk_name,clerk_phone from public.enl_site_master where site_id=${siteId} limit 1`,m=rows[0];if(!m)return "";
      let masterName="",phone="";if(title==="현장소장"){masterName=clean(m.manager_name);phone=clean(m.manager_phone)}else if(title==="파트장"){masterName=clean(m.part_name);phone=clean(m.part_phone)}else if(title==="서무"){masterName=clean(m.clerk_name);phone=clean(m.clerk_phone)};
      if(!masterName||norm(masterName)!==norm(stripTitle(name)))return "";const digits=phone.replace(/\D/g,"");return digits.length>=4?await sha256(digits.slice(-4)):"";
    }

    if(action==="health")return json({ok:true,version:VERSION});

    if(action==="personnel_import"){
      const v=await verifiedActor();
      if(v?.role!=="safety")return json({ok:false,message:"forbidden"},403);
      const commit=body.mode==="apply";
      if((!commit&&body.mode!=="preview")||!Array.isArray(body.rows)||!body.rows.length||body.rows.length>1500)
        return json({ok:false,message:"invalid_roster"},400);
      const rows=body.rows.map((r:any)=>({
        row:Number(r?.row),name:clean(r?.name),department:clean(r?.department),company:clean(r?.company),title:clean(r?.title),
        phone:mobile(r?.phone),email:clean(r?.email).toLowerCase()
      }));
      if(rows.some((r:any)=>!Number.isSafeInteger(r.row)||r.row<1||Object.values(r).some(x=>String(x).length>160||String(x).includes("\u0000")))||
        new Set(rows.map((r:any)=>r.row)).size!==rows.length)return json({ok:false,message:"invalid_roster"},400);

      // Lock in the same order as an individual edit. A stale preview cannot create
      // a second site or redirect someone to a different account.
      if(commit)await sql`lock table public.enl_site_master,public.enl_site_personnel,private.enl_shared_roster in share row exclusive mode`;
      const sites=await sql`select site_id,site_name,active,manager_name,manager_phone,part_name,part_phone,clerk_name,clerk_phone
        from public.enl_site_master order by site_id`;
      const intake=await sql`select id as personnel_id,'shared' as site_id,name,phone,email,updated_at,true as active,'worker' as access_role from private.enl_shared_roster`;
      const people=await sql`select personnel_id,site_id,name,phone,email,access_role,job_title,active,updated_at from public.enl_site_personnel order by personnel_id`;
      const hq=await sql`select name,email from public.enl_hq_users`;
      const mail=(s:any)=>clean(s).toLowerCase();
      const siteKey=(s:any)=>norm(s).normalize('NFKC').replace(/(cc|gc)$/,'');
      const counts=new Map<string,number>();
      function keys(r:any){
        return ["n:"+norm(r.name),r.phone&&"p:"+r.phone,r.email&&"e:"+r.email].filter(Boolean);
      }
      for(const r of rows)for(const k of keys(r))counts.set(k,(counts.get(k)||0)+1);
      const directory=new Map<string,any[]>(),protectedKeys=new Set<string>();
      for(const p of hq){
        protectedKeys.add('n:'+norm(p.name));
        if(mail(p.email))protectedKeys.add('e:'+mail(p.email));
      }
      for(const p of [...people,...intake]){
        const identity={name:stripTitle(p.name),phone:mobile(p.phone),email:mail(p.email)};
        for(const k of keys(identity)){
          if(!directory.has(k))directory.set(k,[]);
          directory.get(k)!.push(p);
        }
      }
      const changes:any[]=[],newSites:any[]=[];
      const siteName=(sid:string)=>sid==="shared"?"용평·버치힐 (소속 미정)":alp(sid)?"알펜시아":sites.find((s:any)=>s.site_id===sid)?.site_name;
      const nextSite=()=> "s"+String(1+Math.max(0,...sites.map((s:any)=>/^s\d{1,8}$/.test(s.site_id)?Number(s.site_id.slice(1)):0))).padStart(2,'0');
      const result=rows.map((r:any)=>{
        const info:any={row:r.row};
        const skip=(reason:string)=>({...info,state:"check",reason});
        const manager=r.title==="소장"?"현장소장":isFieldTitle(r.title)?r.title:"";
        if(!/^(01_)?이앤엘$/.test(r.company)||!/^B\d+_/i.test(r.department)||
           (!manager&&!/^(?:매니저(?:\(계\)(?:\d{1,2}\/\d{1,2})?)?|일반근로자|과장)$/.test(r.title)))
          return skip("법인·부서·직책 확인");
        if(!r.name||r.name.length>50||stripTitle(r.name)!==r.name||/[\x00-\x1f<>]/.test(r.name))return skip("이름 확인");
        if(!r.phone)return skip("휴대폰 번호 확인");
        if(keys(r).some(k=>!k.startsWith("p:")&&(counts.get(k)||0)>1))return skip("파일 내 이름·이메일 중복");
        const email=/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@enlife\.co\.kr$/.test(r.email)?r.email:"";
        if(!email)info.warning="회사 이메일 미반영";
        const sameName=(p:any)=>norm(stripTitle(p.name))===norm(r.name);
        const sameEmail=(p:any)=>!!email&&mail(p.email)===email;
        const samePhone=(p:any)=>mobile(p.phone)===r.phone;
        const identityKeys=keys({...r,email});
        if(identityKeys.some(k=>protectedKeys.has(k)))return skip("본사 계정 확인");
        const linked=[...new Set(identityKeys.flatMap(k=>directory.get(k)||[]))];
        // A shared number is not an account key. Never merge two different names on phone alone.
        const sharedPhone=(counts.get("p:"+r.phone)||0)>1||linked.some(p=>samePhone(p)&&!sameName(p));
        const matches=linked.filter(p=>sameName(p)||sameEmail(p));
        if(sharedPhone){
          if(!email||(!matches.length&&manager)||linked.some(p=>p.site_id==="shared"&&!sameName(p)))
            return skip("공용 번호 · 본인 확인 필요");
          if(!matches.length)info.warning="전화번호 중복 · 별도 계정 생성";
        }
        const active=matches.filter(p=>p.active);
        if(matches.length&&!active.length)return skip("퇴사 계정 확인");
        if(matches.some(p=>!sameName(p)||(!samePhone(p)&&!sameEmail(p))||
            (email&&mail(p.email)&&!sameEmail(p))||(!p.active&&sameEmail(p))))return skip("기존 이름·연락처 불일치");
        const prev=active[0];
        const raw=clean(r.department.replace(/^B\d+_/i,"")),dep=siteKey(raw);
        if(!dep||raw.length>80||/[\x00-\x1f<>_]/.test(raw)||/^(본사|미정|미지정|기타부서|없음|-+)$/.test(dep))return skip("사업장명 확인");
        const joint=dep==="용평,버치힐",alpine=dep==="알펜시아";
        const candidates=sites.filter((s:any)=>joint?sharedSite(s.site_id):alpine?alp(s.site_id):siteKey(s.site_name)===dep);
        if(candidates.some((s:any)=>!s.active||s.site_id==='site-hq'))return skip("비활성 또는 본사 사업장 확인");
        if((joint||alpine)?candidates.length!==2:candidates.length>1)return skip("사업장 중복·공동 소속 확인");
        if(!joint&&/[,/·]/.test(raw)&&!candidates.length)return skip("복수 사업장 확인");
        const existingManager=prev?.access_role==='field';
        if(active.length>1&&(!(joint||alpine)||!existingManager||
          active.some(p=>p.access_role!=='field'||p.job_title!==prev.job_title||!sameEmail(p)||!candidates.some((s:any)=>s.site_id===p.site_id))))
          return skip("겸임 또는 기존 계정 중복 확인");
        if(prev&&manager&&!existingManager)return skip("관리자 권한 변경 확인");
        if(existingManager&&!isFieldTitle(prev.job_title))return skip("관리자 직책 확인");
        const title=existingManager?prev.job_title:manager||"일반근로자";
        const role=isFieldTitle(title)?"field":"worker";
        info.jobTitle=title;
        if(existingManager&&title!==manager)info.warning="기존 "+title+" 유지";
        if(joint&&sharedPhone&&!prev)return skip("공동 명단 전화번호 중복 확인");
        if(joint&&(!prev||!sharedSite(prev.site_id))&&role==='field')return skip("관리자 소속을 용평 또는 버치힐로 지정");
        if(joint&&prev&&prev.site_id!=='shared'&&!sharedSite(prev.site_id))return skip("이동할 사업장을 용평 또는 버치힐로 지정");
        if(prev?.site_id==='shared'&&!joint)return skip("공동 명단에서 소속 먼저 확정");
        let target=candidates[0];
        if(!target){
          target={site_id:nextSite(),site_name:raw,active:true};
          newSites.push(target);sites.push(target);
        }
        const targetId=joint?'shared':alpine?'s15':target.site_id;
        const phone=r.phone.replace(/^(\d{3})(\d{3,4})(\d{4})$/,"$1-$2-$3");
        const reasons=new Set<string>();
        for(const old of (prev?active:[null])){
          const site=old&&(joint||alpine)&&candidates.some((s:any)=>s.site_id===old.site_id)?old.site_id:targetId;
          info.site=site;
          info.siteName=joint&&active.length>1?"용평·버치힐 (겸임)":siteName(site);
          info.newSite=newSites.includes(target);
          const moved=old&&old.site_id!==site,addPhone=old&&!samePhone(old),addMail=old&&!mail(old.email)&&!!email;
          if(old&&!moved&&!addPhone&&!addMail)continue;
          if(moved)reasons.add((siteName(old.site_id)||old.site_id)+" → "+siteName(site));
          if(addPhone)reasons.add("전화번호 변경");
          if(addMail)reasons.add("이메일 추가");
          changes.push({id:old?.personnel_id||null,stamp:old?.updated_at||null,from:old?.site_id||null,site,
            name:old?.name||r.name,phone,email:old?.email||email,role,title});
        }
        if(!prev)return {...info,state:"create",reason:"신규 등록"};
        return reasons.size?{...info,state:"update",reason:[...reasons].join(" · ")}:{...info,state:"same",reason:"변경 없음"};
      });
      const affected=new Set<string>();
      for(const c of changes.filter(c=>c.role==="field")){
        affected.add(c.site);if(c.from)affected.add(c.from);
      }
      const contactScope=sites.filter((s:any)=>affected.has(s.site_id));
      const token=await sha256(JSON.stringify([v.id,rows,result,newSites,changes,contactScope]));
      if(!commit)return json({ok:true,result,token,newSites});
      if(!changes.length||token!==body.token)return json({ok:false,message:"roster_changed"},409);
      for(const site of newSites){
        const [created]=await sql`insert into public.enl_site_master(site_id,site_name,active,source,needs_verification,updated_by_id,updated_by_name,updated_by_role,updated_by_position)
          values(${site.site_id},${site.site_name},true,'roster-xlsx',true,${v.id},${v.name},${v.role},${v.position}) returning *`;
        await sql`insert into public.enl_site_audit(site_id,action,editor_id,editor_name,editor_role,editor_position,after_payload)
          values(${site.site_id},'create',${v.id},${v.name},${v.role},${v.position},${sql.json(created)}::jsonb)`;
      }
      const inserts=changes.filter(c=>!c.id&&c.site!=="shared"),updates=changes.filter(c=>c.id&&c.site!=="shared");
      const shared=changes.filter(c=>c.site==="shared");
      if(shared.length){
        await sql`insert into private.enl_shared_roster(name,phone,email,updated_at,updated_by_id)
          select name,phone,email,${now},${v.id} from jsonb_to_recordset(${sql.json(shared)}::jsonb)
          as x(id text,name text,phone text,email text) where id is null`;
        await sql`update private.enl_shared_roster q set phone=x.phone,email=x.email,updated_at=${now},updated_by_id=${v.id}
          from jsonb_to_recordset(${sql.json(shared)}::jsonb) as x(id text,phone text,email text) where q.id::text=x.id`;
      }
      if(inserts.length){
        const prepared=await Promise.all(inserts.map(async c=>({...c,proof:await workerPin(c.phone)})));
        const [done]=await sql`with added as (
          insert into public.enl_site_personnel(site_id,name,job_title,access_role,phone,email,active,pin_hash,source,
            created_at,updated_at,updated_by_id,updated_by_name,updated_by_role,updated_by_position)
          select x.site,x.name,x.title,x.role,x.phone,x.email,true,x.proof,'roster-xlsx',
            ${now},${now},${v.id},${v.name},${v.role},${v.position}
          from jsonb_to_recordset(${sql.json(prepared)}::jsonb) as x(site text,name text,title text,role text,phone text,email text,proof text) returning *
        ), logged as (
          insert into public.enl_personnel_audit(personnel_id,site_id,action,editor_id,editor_name,editor_role,editor_position,changed_at,after_payload)
          select personnel_id,site_id,'create',${v.id},${v.name},${v.role},${v.position},${now},to_jsonb(a)-'pin_hash' from added a returning 1
        ) select count(*) as n from logged`;
        if(Number(done.n)!==inserts.length)throw Error("insert_count");
      }
      if(updates.length){
        const [done]=await sql`with prior as (
          select p.personnel_id,to_jsonb(p)-'pin_hash' as snapshot,x.phone,x.email,x.site
          from public.enl_site_personnel p join jsonb_to_recordset(${sql.json(updates)}::jsonb)
          as x(id text,site text,"from" text,phone text,email text,role text) on p.personnel_id::text=x.id and p.site_id=x."from"
          where p.active and p.access_role=x.role
        ), edited as (
          update public.enl_site_personnel p set site_id=x.site,phone=x.phone,email=x.email,updated_at=${now},
            updated_by_id=${v.id},updated_by_name=${v.name},updated_by_role=${v.role},updated_by_position=${v.position}
          from prior x where p.personnel_id=x.personnel_id
          returning p.personnel_id,p.site_id,x.snapshot,to_jsonb(p)-'pin_hash' as updated
        ), logged as (
          insert into public.enl_personnel_audit(personnel_id,site_id,action,editor_id,editor_name,editor_role,editor_position,changed_at,before_payload,after_payload)
          select personnel_id,site_id,'update',${v.id},${v.name},${v.role},${v.position},${now},snapshot,updated from edited returning 1
        ) select count(*) as n from logged`;
        if(Number(done.n)!==updates.length)throw Error("update_count");
      }
      // Keep all managers as individual accounts. Never overwrite another primary
      // contact when two people hold the same position.
      for(const sid of [...affected].sort()){
        const [before]=await sql`select * from public.enl_site_master where site_id=${sid} for update`;
        const contacts=await sql`select name,job_title,phone from public.enl_site_personnel
          where site_id=${sid} and active and access_role='field'`;
        const next={...before},patch:Record<string,string>={};
        for(const [title,key,line] of [["현장소장","manager","14"],["파트장","part","15"],["서무","clerk","16"]]){
          const touched=changes.filter(c=>c.role==="field"&&c.title===title&&(c.site===sid||c.from===sid));
          if(!touched.length)continue;
          const name=norm(stripTitle(before[key+'_name']));
          if(name&&!touched.some(c=>norm(stripTitle(c.name))===name))continue;
          const group=contacts.filter((p:any)=>p.job_title===title);
          const owner=group.find((p:any)=>norm(stripTitle(p.name))===name)||(group.length===1?group[0]:null);
          if(!name&&!owner)continue;
          patch['D'+line]=next[key+'_name']=stripTitle(owner?.name);
          patch['F'+line]=next[key+'_phone']=clean(owner?.phone);
        }
        if(!Object.keys(patch).length)continue;
        // The source of the current contact fields may be a versioned site card.
        // Append only those fields, preserving the original revision and notes.
        if(before.safety_card_profile?._source==='safety_card'){
          const [doc]=await sql`select revision,template_version,content from private.enl_safety_cards
            where site_id=${sid} order by revision desc limit 1`;
          if(doc?.content?.authority!=='card-v1')throw Error("card_changed");
          const content=doc.content;
          content.masterValues={...content.masterValues,...patch};
          for(const k of Object.keys(patch))if(content.overrides)delete content.overrides[k];
          await sql`insert into private.enl_safety_cards(site_id,revision,template_version,content,source,actor_id,actor_name)
            values(${sid},${doc.revision+1},${doc.template_version},${sql.json(content)}::jsonb,'edit',${v.id},${v.name})`;
        }
        const [after]=await sql`update public.enl_site_master set manager_name=${next.manager_name??null},manager_phone=${next.manager_phone??null},
          part_name=${next.part_name??null},part_phone=${next.part_phone??null},clerk_name=${next.clerk_name??null},clerk_phone=${next.clerk_phone??null},
          updated_at=${now},updated_by_id=${v.id},updated_by_name=${v.name},updated_by_role=${v.role},updated_by_position=${v.position}
          where site_id=${sid} returning *`;
        await sql`insert into public.enl_site_audit(site_id,action,editor_id,editor_name,editor_role,editor_position,before_payload,after_payload)
          values(${sid},'update',${v.id},${v.name},${v.role},${v.position},${sql.json(before)}::jsonb,${sql.json(after)}::jsonb)`;
      }
      return json({ok:true,created:result.filter((r:any)=>r.state==="create").length,
        updated:result.filter((r:any)=>r.state==="update").length,shared:shared.length,newSites});
    }

    if(action==="personnel_pull"){
      const siteId=clean(body.siteId),v=await verifiedActor();if(!siteId)return json({ok:false,message:"site_required"},400);
      if(!(v?.role==="safety"||(v?.role==="field"&&v.siteId===siteId)))return json({ok:false,message:"forbidden"},403);
      if(siteId==="*"&&body.roster===true){
        if(v.role!=="safety")return json({ok:false,message:"forbidden"},403);
        const key=clean(body.query).toLowerCase().replace(/[\s-]/g,"").slice(0,80);
        const emp=clean(body.employment);
        const role=clean(body.roleFilter);
        if(!['','field','worker','executive','manager','safety','hq_worker'].includes(role))return json({ok:false,message:'invalid_role'},400);
        if((!key&&!emp&&!role&&!body.sortBy)||!["","상용직","일용직","미지정"].includes(emp))return json({ok:true,personnel:[]});
        const rows=await sql`with directory as (
          select p.site_id,p.name,p.phone,p.job_title,p.employment_type,p.active,p.access_role
            from public.enl_site_personnel p join public.enl_site_master s using(site_id)
            where s.active and p.source is distinct from 'role-demonstration'
          union all select 'shared',name,phone,'일반근로자',employment_type,true,'worker' from private.enl_shared_roster
          union all select 'hq',h.name,c.phone,h.position,null,h.active,case when h.role='final' then 'manager' else h.role end from public.enl_hq_users h
            left join private.enl_talk_contacts c on c.user_id=h.user_id and c.person=h.name and c.email=lower(trim(h.email))
            where ${emp}='' and h.source is distinct from 'role-demonstration'
        ) select * from directory where (${role}='' or access_role=${role}) and (${emp}='' or coalesce(employment_type,'미지정')=${emp})
          and (strpos(regexp_replace(lower(name),'[[:space:]-]','','g'),${key})>0 or
               strpos(regexp_replace(coalesce(phone,''),'[[:space:]-]','','g'),${key})>0)
          order by active desc,name,site_id`;
        return json({ok:true,personnel:rows});
      }
      const combined=body.roster===true&&alp(siteId);
      const rows=await sql`select personnel_id,site_id,name,job_title,access_role,phone,employment_type,email,push_enabled,email_enabled,active,created_at,updated_at,updated_by_name,updated_by_role,updated_by_position,case when ${v.role}='safety' then array(select d.duty from private.enl_duty_assignments d where d.source='site' and d.account_id=p.personnel_id::text and d.ended_at is null order by d.duty) else '{}'::text[] end as duties from public.enl_site_personnel p where site_id=${siteId} or
        (${combined} and site_id in ('s15','s16') and (${v.role}='safety' or (access_role='worker' and job_title='일반근로자'))) order by active desc,case when job_title='현장소장' then 0 when job_title='파트장' then 1 when job_title='서무' then 2 else 3 end,name`;
      if(body.roster===true&&sharedSite(siteId)){
        const pending=await sql`select id::text as personnel_id,name,phone,employment_type,updated_at,true as pending,
          true as active,'worker' as access_role,'일반근로자' as job_title from private.enl_shared_roster order by name`;
        rows.unshift(...pending);
      }
      return json({ok:true,personnel:rows,counts:await counts(siteId)});
    }

    function changed(row:any,expected:unknown){
      const stamp=(x:any)=>x==null?null:new Date(x).getTime();
      return stamp(row.updated_at)!==stamp(expected);
    }
    if(action==="personnel_retire"){
      const siteId=clean(body.siteId),id=clean(body.personnelId),v=await verifiedActor();
      if(!siteId||!id)return json({ok:false,message:'invalid_personnel'},400);
      if(!(v?.role==='safety'||(v?.role==='field'&&(v.siteId===siteId||(alp(siteId)&&alp(v.siteId))))))return json({ok:false,message:'forbidden'},403);
      await sql`select site_id from public.enl_site_master where site_id=${siteId} for update`;
      const [prev]=await sql`select * from public.enl_site_personnel where site_id=${siteId} and personnel_id::text=${id} for update`;
      if(!prev)return json({ok:false,message:'person_not_found'},404);
      if(v.role==='field'&&(prev.access_role!=='worker'||isFieldTitle(prev.job_title)||id===v.id))
        return json({ok:false,message:'manager_edit_safety_only'},403);
      if(prev.active!==true||body.expectedUpdatedAt===undefined||changed(prev,body.expectedUpdatedAt))
        return json({ok:false,message:'person_changed'},409);
      await clearMasterIfOwned(prev);
      const [saved]=await sql`update public.enl_site_personnel set active=false,updated_at=${now},updated_by_id=${v.id},
        updated_by_name=${v.name},updated_by_role=${v.role},updated_by_position=${v.position}
        where personnel_id=${prev.personnel_id} and site_id=${siteId} returning *`;
      await audit(saved,prev,v,'retire');
      return json({ok:true,siteId,retiredId:id,counts:await counts(siteId)});
    }

    if(action==="personnel_upsert"){
      const p=body.person||{},siteId=clean(p.siteId||body.siteId),name=stripTitle(p.name),targetId=clean(p.personnelId),requestedRole=clean(p.accessRole)==="field"?"field":"worker",requestedTitle=clean(p.jobTitle),phone=clean(p.phone),hasEmail=Object.prototype.hasOwnProperty.call(p,"email"),hasPush=Object.prototype.hasOwnProperty.call(p,"pushEnabled"),hasMail=Object.prototype.hasOwnProperty.call(p,"emailEnabled"),active=p.active!==false,passwordHash=clean(p.passwordHash),v=await verifiedActor();
      if(!siteId||!name)return json({ok:false,message:"invalid_personnel"},400);
      if(!(v?.role==="safety"||(v?.role==="field"&&(v.siteId===siteId||(alp(siteId)&&alp(v.siteId)&&!p.selfEdit)))))return json({ok:false,message:"forbidden"},403);
      if(p.duties!==undefined&&(!Array.isArray(p.duties)||p.duties.some((d:any)=>!['supervisor','safety','responsible','health'].includes(d))))return json({ok:false,message:'invalid_duty'},400);
      const pendingId=clean(p.pendingId);
      if(pendingId){
        const dest=clean(p.destination);
        if(!sharedSite(siteId)||!sharedSite(dest)||targetId||!active||requestedRole!=="worker"||
          requestedTitle!=="일반근로자"||!mobile(phone)||p.duties!==undefined||hasEmail||passwordHash)
          return json({ok:false,message:"invalid_assignment"},400);
        const emp=clean(p.employmentType)||null;
        if(emp&&!['상용직','일용직'].includes(emp))return json({ok:false,message:"invalid_employment_type"},400);
        const live=await sql`select site_id from public.enl_site_master where active and site_id in ('s24','s25') order by site_id for update`;
        if(live.length!==2)return json({ok:false,message:"forbidden"},403);
        const [row]=await sql`select * from private.enl_shared_roster where id::text=${pendingId} for update`;
        if(!row||p.expectedUpdatedAt===undefined||changed(row,p.expectedUpdatedAt))return json({ok:false,message:"person_changed"},409);
        if(name!==row.name||mobile(phone)!==mobile(row.phone))return json({ok:false,message:"invalid_assignment"},400);
        const existing=await sql`select name,phone,email from public.enl_site_personnel`;
        if(existing.some((x:any)=>norm(stripTitle(x.name))===norm(name)||mobile(x.phone)===mobile(phone)||(row.email&&clean(x.email).toLowerCase()===row.email)))
          return json({ok:false,message:"duplicate_personnel"},409);
        const [saved]=await sql`insert into public.enl_site_personnel(site_id,name,job_title,access_role,phone,email,employment_type,active,pin_hash,
          source,created_at,updated_at,updated_by_id,updated_by_name,updated_by_role,updated_by_position)
          values(${dest},${row.name},'일반근로자','worker',${row.phone},${row.email},${emp??row.employment_type??null},true,${await workerPin(row.phone)},
          'roster-xlsx',${now},${now},${v.id},${v.name},${v.role},${v.position}) returning *`;
        await audit(saved,null,v,"create");
        await sql`delete from private.enl_shared_roster where id=${row.id}`;
        return json({ok:true,siteId:dest,assigned:true,counts:await counts(dest)});
      }
      const [master]=await sql`select site_id,manager_name,part_name,clerk_name from public.enl_site_master where site_id=${siteId} for update`;
      const self=p.selfEdit===true;
      if(self){
        const allowed=['selfEdit','personnelId','siteId','name','phone','employmentType','expectedUpdatedAt'];
        if(v.role!=="field"||v.siteId!==siteId||targetId!==v.id||!master||Object.keys(p).some(k=>!allowed.includes(k)))
          return json({ok:false,message:"forbidden"},403);
        await sql`select personnel_id from public.enl_site_personnel where site_id=${siteId} and personnel_id::text=${targetId} for update`;
      }
      const list=await sql`select * from public.enl_site_personnel where site_id=${siteId}`;
      const prev=targetId?list.find((x:any)=>String(x.personnel_id)===targetId):null;const email=hasEmail?clean(p.email).toLowerCase():clean(prev?.email),pushEnabled=hasPush?p.pushEnabled!==false:prev?.push_enabled!==false,emailEnabled=hasMail?p.emailEnabled!==false:prev?.email_enabled!==false;
      const employment=p.employmentType===undefined?(prev?.employment_type??null):(clean(p.employmentType)||null);
      if(employment!==null&&!['상용직','일용직'].includes(employment))return json({ok:false,message:"invalid_employment_type"},400);
      if(targetId&&!prev)return json({ok:false,message:"person_not_found"},404);
      if(self){
        if(!prev||prev.active!==true||prev.access_role!=="field"||!isFieldTitle(prev.job_title)||!sameProof(clean(prev.pin_hash),clean(body.actorPinHash)))
          return json({ok:false,message:"forbidden"},403);
        if(p.expectedUpdatedAt===undefined)return json({ok:false,message:"person_changed"},409);
      }else if(v.role==="field"){
        if(p.duties!==undefined)return json({ok:false,message:"forbidden"},403);
        if(prev&&(clean(prev.access_role)!=="worker"||isFieldTitle(prev.job_title)))return json({ok:false,message:"manager_edit_safety_only"},403);
        if(requestedRole!=="worker"||isFieldTitle(requestedTitle))return json({ok:false,message:"role_change_safety_only"},403);
      }
      if(prev&&p.expectedUpdatedAt!==undefined&&changed(prev,p.expectedUpdatedAt))return json({ok:false,message:'person_changed'},409);
      if(!targetId){
        if(sharedSite(siteId)){
          const waiting=await sql`select name,phone from private.enl_shared_roster`;
          if(waiting.some((x:any)=>norm(x.name)===norm(name)||(mobile(phone)&&mobile(x.phone)===mobile(phone))))
            return json({ok:false,message:"pending_assignment"},409);
        }
        const same=list.filter((x:any)=>x.active!==false&&norm(stripTitle(x.name))===norm(name));
        if(same.some((x:any)=>clean(x.access_role)==="field"||isFieldTitle(x.job_title)))return json({ok:false,message:"manager_name_conflict"},409);
        if(same.length)return json({ok:false,message:"duplicate_personnel"},409);
      }
      const accessRole=v.role==="field"?"worker":requestedRole;
      const jobTitle=accessRole==="field"?requestedTitle:"일반근로자";
      if(accessRole==="field"&&!isFieldTitle(jobTitle))return json({ok:false,message:"invalid_position"},400);
      if(prev&&norm(name)!==norm(stripTitle(prev.name))){
        const collision=list.find((x:any)=>String(x.personnel_id)!==String(prev.personnel_id)&&x.active!==false&&norm(stripTitle(x.name))===norm(name));
        if(collision)return json({ok:false,message:(clean(collision.access_role)==="field"||isFieldTitle(collision.job_title))?"manager_name_conflict":"duplicate_personnel"},409);
      }
      if(self){
        // Keep account status, role, login credentials, preferences and duty assignments untouched.
        const [saved]=await sql`update public.enl_site_personnel set name=${name},phone=${phone},employment_type=${employment},
          updated_at=${now},updated_by_id=${v.id},updated_by_name=${v.name},updated_by_role=${v.role},updated_by_position=${v.position}
          where personnel_id=${prev.personnel_id} and site_id=${siteId} and active=true and access_role='field' returning *`;
        if(!saved)return json({ok:false,message:"person_changed"},409);
        await audit(saved,prev,v,"update");
        // A second manager sharing the same title must not replace the primary contact.
        const contact=prev.job_title==="현장소장"?master.manager_name:prev.job_title==="파트장"?master.part_name:master.clerk_name;
        const shared=list.some((x:any)=>x.personnel_id!==prev.personnel_id&&x.active&&x.access_role==="field"&&x.job_title===prev.job_title);
        if((name!==stripTitle(prev.name)||phone!==clean(prev.phone))&&
           (norm(stripTitle(contact))===norm(stripTitle(prev.name))||(!clean(contact)&&!shared)))await syncMaster(saved);
        return json({ok:true,person:{...saved,pin_hash:undefined},counts:await counts(siteId)});
      }
      // Editing the phone or name of one of several incumbents is not a replacement.
      const samePost=prev?.active&&prev.access_role==="field"&&prev.job_title===jobTitle;
      const replacing=active&&accessRole==="field"&&!samePost;
      const primary=jobTitle==="현장소장"?master?.manager_name:jobTitle==="파트장"?master?.part_name:master?.clerk_name;
      const sharedPost=samePost&&list.some((r:any)=>r.personnel_id!==prev.personnel_id&&r.active&&r.access_role==="field"&&r.job_title===jobTitle);
      if(replacing){
        if(!master)return json({ok:false,message:'invalid_site'},404);
        const holders=list.filter((x:any)=>x.active!==false&&x.access_role==="field"&&x.job_title===jobTitle);
        if(holders.length>1||clean(holders[0]?.personnel_id)!==clean(p.expectedHolder))return json({ok:false,message:"holder_changed"},409);
      }
      let pinHash:string|null=null;
      if(accessRole==="field"){
        if(passwordHash)pinHash=passwordHash;
        else if(prev&&clean(prev.pin_hash))pinHash=clean(prev.pin_hash);
        else{const digits=phone.replace(/\D/g,"");pinHash=digits.length>=4?await sha256(digits.slice(-4)):await managerPinFromMaster(siteId,name,jobTitle)}
        if(!pinHash)return json({ok:false,message:"manager_phone_required"},400);
      }else if(!prev){
        pinHash=await workerPin(phone);
      }
      if(prev&&isFieldTitle(prev.job_title)&&(accessRole!=="field"||jobTitle!==clean(prev.job_title)||!active))await clearMasterIfOwned(prev);
      if(v.role==="safety"&&replacing){
        for(const other of list){
          if(prev&&String(other.personnel_id)===String(prev.personnel_id))continue;
          if(other.active!==false&&clean(other.access_role)==="field"&&clean(other.job_title)===jobTitle){
            const before={...other};const q=await sql`update public.enl_site_personnel set job_title='일반근로자',access_role='worker',pin_hash=null,updated_at=${now},updated_by_id=${v.id},updated_by_name=${v.name},updated_by_role=${v.role},updated_by_position=${v.position} where personnel_id=${other.personnel_id} returning *`;await audit(q[0],before,v,"update");
          }
        }
      }
      let rows:any[];
      if(prev)rows=await sql`update public.enl_site_personnel set name=${name},job_title=${jobTitle},access_role=${accessRole},phone=${phone},employment_type=${employment},email=${email},push_enabled=${pushEnabled},email_enabled=${emailEnabled},active=${active},pin_hash=case when access_role='worker' and ${accessRole}='worker' then pin_hash else ${pinHash} end,updated_at=${now},updated_by_id=${v.id},updated_by_name=${v.name},updated_by_role=${v.role},updated_by_position=${v.position},source=${prev.source||"app-v434"} where personnel_id=${prev.personnel_id} returning *,private.enl_assign_duties('site',personnel_id::text,site_id,${p.duties===undefined?null:sql.json(p.duties)}::jsonb,${v.id}) as duty_saved`;
      else rows=await sql`insert into public.enl_site_personnel(site_id,name,job_title,access_role,phone,employment_type,email,push_enabled,email_enabled,active,pin_hash,source,created_at,updated_at,updated_by_id,updated_by_name,updated_by_role,updated_by_position) values(${siteId},${name},${jobTitle},${accessRole},${phone},${employment},${email},${pushEnabled},${emailEnabled},${active},${pinHash},'app-v434',${now},${now},${v.id},${v.name},${v.role},${v.position}) returning *,private.enl_assign_duties('site',personnel_id::text,site_id,${p.duties===undefined?null:sql.json(p.duties)}::jsonb,${v.id}) as duty_saved`;
      const saved=rows[0];await audit(saved,prev,v,!prev?"create":prev.active&&!active?"retire":!prev.active&&active?"reactivate":"update");
      if(!sharedPost||norm(stripTitle(primary))===norm(stripTitle(prev.name)))await syncMaster(saved);
      return json({ok:true,person:{...saved,pin_hash:undefined},counts:await counts(siteId)});
    }

    if(action==="personnel_delete"){
      const personnelId=clean(body.personnelId||body.person?.personnelId),v=await verifiedActor();if(!personnelId)return json({ok:false,message:"personnel_id_required"},400);if(!v)return json({ok:false,message:"forbidden"},403);
      const rows=await sql`select * from public.enl_site_personnel where personnel_id::text=${personnelId} limit 1`,prev=rows[0];if(!prev)return json({ok:false,message:"person_not_found"},404);
      const siteId=clean(prev.site_id);
      if(!(v?.role==="safety"||(v?.role==="field"&&(v.siteId===siteId||(alp(siteId)&&alp(v.siteId))))))return json({ok:false,message:"forbidden"},403);
      if(v.role==="field"&&(clean(prev.access_role)!=="worker"||isFieldTitle(prev.job_title)))return json({ok:false,message:"manager_delete_safety_only"},403);
      if(String(v.id)===String(prev.personnel_id))return json({ok:false,message:"cannot_delete_self"},409);
      if(isFieldTitle(prev.job_title)||clean(prev.access_role)==="field")await clearMasterIfOwned(prev);
      await audit(null,prev,v,"delete");
      await sql`delete from public.enl_push_subscriptions where user_id=${String(prev.personnel_id)}`;
      await sql`delete from public.enl_site_personnel where personnel_id=${prev.personnel_id}`;
      return json({ok:true,deletedId:String(prev.personnel_id),siteId,counts:await counts(siteId)});
    }

    return json({ok:false,message:"invalid_action"},400);
  }
  try{return ["personnel_upsert","personnel_delete","personnel_retire","personnel_import"].includes(action)?await connection.begin(handle):await handle(connection)}catch(e:any){return json({ok:false,message:"request_failed"},500)}finally{await connection.end({timeout:1}).catch(()=>{})}
});
