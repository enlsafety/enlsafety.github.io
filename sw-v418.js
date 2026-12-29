const ENL_SW_VERSION='4.8.13-r302';
const CACHE_NAME='enl-pwa-4.8.13-r302';
const OFFLINE_URL='/stable412.html?offline=1';
const ROOT_URL='/';
const PRECACHE=["/signature-choice.css","/signature-model.js","/signature-choice.js","/webauthn-14.2.0.js","/passkeys.js","/passkeys.css","/schedule.js","/schedule.css","/schedule-export.html","/incident-damage.js","/incident-cause-model.js","/supervisor-training-model.js","/supervisor-certificates.js","/supervisor-certificates.css","/document-photo-viewer.js","/document-photo-viewer.css","/safety-card-model.js","/safety-card.js","/safety-card.css","/storage-usage.js","/storage-usage.css","/management-points.js","/management-points.css","/analysis-target-policy.js","/analysis-targets.js","/processing-state.js","/incident-summary-print.js","/incident-summary-print.css","/incident-analysis.js","/incident-analysis.css","/device-auth.js","/organization.js","/supervisor-appointments.js","/supervisor-appointments.css","/organization.css","/policy-management.js","/policy-management.css","/risk-flow.js","/risk-assessment.js","/risk-rule-2027.svg","/risk-paper-templates.js","/risk-paper.js","/risk-editor.js","/risk-assessment.css","/assets/banners/report-now-r87.webp","/assets/banners/golf-r86.webp","/assets/banners/opening-r86.webp","/assets/banners/fire-r86.webp","/assets/banners/health-r86.webp","/banner-manager.js","/banner-manager.css","/assets/banners/golf-fire-r84.webp","/assets/banners/health-check-2026-r84.webp","/assets/sidebar-pictograms-r58.svg","/assets/safety-cards/policy.webp","/assets/safety-cards/law.webp","/assets/safety-cards/voice.webp","/assets/safety-cards/emergency.webp","/assets/safety-cards/ppe.webp","/assets/safety-cards/ergonomics.webp","/assets/safety-cards/rules.webp","/assets/app-icons/enl-r254/favicon.ico", "/assets/app-icons/enl-r254/favicon-16.png", "/assets/app-icons/enl-r254/favicon-32.png", "/assets/app-icons/enl-r254/pwa-icon-180.png", "/assets/app-icons/enl-r254/pwa-icon-192.png", "/assets/app-icons/enl-r254/pwa-icon-512.png", "/assets/app-icons/enl-r254/pwa-icon-maskable-512.png","/favicon.ico","/favicon-16.png","/favicon-32.png","/apple-touch-icon.png","/pwa-icon-maskable-512.png","/login-scene.css","/assets/login-golf-r46.png","/assets/hub-icons-r43.png","/assets/home-shortcuts-r148.webp","/assets/brand/enl-official.png","/assets/brand/enl-name.webp","/assets/app-icons/enl-r254/badge.png","/assets/sidebar-outline-r135.svg","/platform-dashboard.js","/platform-dashboard.css","/assets/hub-slogan-trail.svg","/platform-hub.css","/platform.js","/","/stable412.html?offline=1","/korea-map-natural-earth-10m.svg","/manifest.webmanifest","/pwa-icon-180.png","/pwa-icon-192.png","/pwa-icon-512.png","/style.css","/safety-ui.css","/v3.css","/field-readability-v331.css","/field-form-v362.css","/accident-app-v375.css","/accident-app-v376.css","/accident-app-v377.css","/accident-app-v382.css","/report-v410.css","/report-calendar-v465.js","/report-calendar-v465.css","/field-ui-v411.css","/responsive-v432.css","/attachment-image-v472.js","/core.js","/attachment-drop-v4813.js","/form-drafts.js","/session-refresh-v412.js","/admin.js","/v3-shell.js","/v3-actions.js","/site-directory-v410.js","/platform-state-v411.js","/auth-v411.js","/site-switcher.js","/login-layout-v412.js","/site-master-seed-v400.js","/site-contract-v451.js","/site-master-ambiguity-v400.js","/incidents-v410.js","/incident-sync-v411.js","/site-directory-sync-v410.js","/site-admin-v415.js","/review-dashboard-v410.js","/interaction-v410.js","/app-control-v410.js","/report-v410.js","/field-ui-v411.js","/field-incidents-v411.js","/historical-followup-v452.js","/app-shell-v411.js","/incident-stats-v426.js","/security-v412.js","/workflow-lifecycle-v413.js","/reader-ui-v414.js","/incident-category-ui-v417.js","/incident-excel-v421.js","/workflow-v412.js","/account-security-v420.js","/pwa-push-v418.js","/notification-profile-v441.js","/ui-stability-v422.js","/reader-experience-v424.js","/push-session-v425.js","/preapproval-edit-v427.js","/sync-conflict-v428.js","/workflow-prevention-v429.js","/incident-review-v431.js","/production-cleanup-v431.js","/workflow-enhancements-v432.js","/site-admin-hotfix-v433.js","/personnel-management-v434.js","/hq-notification-status-v437.js","/legal-review-v435.js","/industrial-report-v436.js","/closed-incident-reopen-v438.js","/incident-one-page-excel-v471.js","/official-records-v439.js","/incident-flow-v440.js","/executive-approval-v482.js","/approval-sheet-v486.js","/management-approval-v448.js","/desktop-back.js","/activity-history.js","/incident-view-v485.js","/historical-correction-v461.js","/required-fields-v453.js","/site-locations-v450.js","/site-dashboard-v450.js"];

async function putSafe(cache,key,response){
  try{if(response&&response.ok)await cache.put(key,response.clone())}catch(e){}
}
async function fetchWithTimeout(request,ms=5000){
  const ctl=typeof AbortController!=='undefined'?new AbortController():null;
  const timer=ctl?setTimeout(()=>ctl.abort(),ms):null;
  try{return await fetch(request,{cache:'no-store',signal:ctl?.signal})}
  finally{if(timer)clearTimeout(timer)}
}

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    const batchSize=6;
    for(let i=0;i<PRECACHE.length;i+=batchSize){
      const batch=PRECACHE.slice(i,i+batchSize);
      await Promise.allSettled(batch.map(async url=>{
        try{const r=await fetch(new Request(url,{cache:'no-cache'}));if(r&&r.ok)await cache.put(url,r.clone())}catch(e){}
      }));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith('enl-pwa-')&&k!==CACHE_NAME).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  // The isolated vendor demo is fetched directly, never stored in the production PWA cache.
  if(url.pathname.startsWith('/zerowiz-')||url.pathname.startsWith('/pilots/incident-approval/signing/web/'))return;
  if(req.mode==='navigate'){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE_NAME);
      const shellKey=url.pathname.endsWith('/stable412.html')?OFFLINE_URL:(url.pathname==='/'||url.pathname.endsWith('/index.html'))?ROOT_URL:null;
      const cached=shellKey?await cache.match(shellKey):await cache.match(req,{ignoreSearch:true});
      const refresh=(async()=>{
        try{
          const fresh=await fetchWithTimeout(req,4500);
          if(fresh&&fresh.ok)await putSafe(cache,shellKey||req,fresh);
          return fresh;
        }catch(e){return null}
      })();
      if(cached&&!url.searchParams.has('_latest')){
        // Prefer the online shell, but open the saved copy promptly on a slow connection.
        event.waitUntil(refresh);
        let timer;
        try{
          const online=await Promise.race([refresh,new Promise(resolve=>{timer=setTimeout(resolve,900,null)})]);
          return online?.ok?online:cached;
        }finally{clearTimeout(timer)}
      }
      const fresh=await refresh;
      if(fresh&&fresh.ok)return fresh;
      return (await cache.match(shellKey||OFFLINE_URL)) || (await cache.match(OFFLINE_URL)) || Response.error();
    })());
    return;
  }
  // Installed copies may request an old query string. Revalidate the manifest
  // and legacy launcher paths online; use the saved response when offline.
  if(url.pathname==='/manifest.webmanifest' || /^\/(?:favicon(?:-16|-32)?\.(?:ico|png)|apple-touch-icon\.png|pwa-icon-(?:180|192|512|maskable-512)\.png)$/.test(url.pathname)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE_NAME);
      try{
        const response=await fetchWithTimeout(req);
        if(response.ok){
          await putSafe(cache,url.pathname,response);
          return response;
        }
        return await cache.match(url.pathname)||response;
      }catch{
        return await cache.match(url.pathname)||Response.error();
      }
    })());
    return;
  }
  const staticAsset=['script','style','image','font','manifest'].includes(req.destination)||/\.(?:js|css|png|svg|ico|webmanifest)$/i.test(url.pathname);
  if(!staticAsset)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    const exact=await cache.match(req);
    if(exact)return exact;
    try{
      const fresh=await fetch(req);
      if(fresh&&fresh.ok){putSafe(cache,req,fresh);putSafe(cache,url.pathname,fresh)}
      return fresh;
    }catch(e){
      return (await cache.match(url.pathname)) || Response.error();
    }
  })());
});

self.addEventListener('push',event=>{
  let data={};
  try{data=event.data?event.data.json():{};}catch(e){try{data={body:event.data?.text()||''};}catch(_){data={};}}
  const title=String(data.title||'이앤엘 사고보고앱');
  const body=String(data.body||'새로운 알림이 있습니다.');
  const tag=String(data.tag||`enl-${Date.now()}`);
  const payload=data.data&&typeof data.data==='object'?data.data:{};
  event.waitUntil((async()=>{
    const options={
      body,
      tag,
      renotify:true,
      icon:'/assets/app-icons/enl-r254/pwa-icon-192.png',
      badge:'/assets/app-icons/enl-r254/badge.png',
      data:payload,
      vibrate:[160,80,160]
    };
    if(String(payload.kind||'')==='admin_push_test'){
      options.actions=[{action:'confirm',title:'확인'}];
      options.requireInteraction=true;
    }
    try{await self.registration.showNotification(title,options)}
    catch(e){
      delete options.actions;delete options.requireInteraction;
      await self.registration.showNotification(title,options);
    }
  })());
});

const PUSH_CONFIRM_API='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-push-admin-v437';
async function confirmAdminPushTest(d,method){
  const checkId=String(d?.checkId||'').trim(),confirmToken=String(d?.confirmToken||'').trim();
  if(!checkId||!confirmToken)return false;
  try{
    const r=await fetch(PUSH_CONFIRM_API,{
      method:'POST',
      headers:{'Content-Type':'application/json','X-ENL-App':'incident-report-v2'},
      body:JSON.stringify({action:'ack_test_token',checkId,confirmToken,method}),
      cache:'no-store'
    });
    return r.ok;
  }catch(e){return false}
}

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const d=event.notification?.data&&typeof event.notification.data==='object'?event.notification.data:{};
  const incidentId=String(d.incidentId||'').trim();
  const kind=String(d.kind||'').trim();
  const action=String(event.action||'').trim();
  const origin=self.location.origin;
  const appTarget=(value)=>{
    try{
      const u=new URL(String(value||'/'),origin);
      if(['https://enlsafety.github.io','https://safety.enlife.co.kr'].includes(u.origin))return origin+u.pathname+u.search+u.hash;
      return u.href;
    }catch(e){return origin+'/';}
  };
  const target=d.followupId
    ? `${origin}/stable412.html?followup=${encodeURIComponent(String(d.followupId))}`
    : incidentId
    ? `${origin}/stable412.html?push=1&incident=${encodeURIComponent(incidentId)}${kind?`&kind=${encodeURIComponent(kind)}`:''}`
    : appTarget(d.url);
  event.waitUntil((async()=>{
    if(kind==='admin_push_test'){
      await confirmAdminPushTest(d,action==='confirm'?'action':'notification');
      if(action==='confirm')return;
    }
    const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of list){
      try{
        if(new URL(client.url).origin===self.location.origin){await client.focus();if('navigate' in client)await client.navigate(target);return;}
      }catch(e){}
    }
    if(self.clients.openWindow)await self.clients.openWindow(target);
  })());
});
