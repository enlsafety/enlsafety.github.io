'use strict';
// Incident-only test pages do not otherwise have a platform catalog.
module.exports=async function openSupport(p){
 await p.locator('[data-worktab=home]').waitFor();
 await p.evaluate(async()=>{
  const host=document.querySelector('.platform-hub');
  if(!host.querySelector('.hub-support-card')){
   const base=window.enlIncidentApi,make=key=>({key,state:'live',enabled:true,canEnter:true,roles:[currentUser().role]});
   window.enlIncidentApi=b=>{
    if(b.action==='platform_catalog')return Promise.resolve({revision:1,modules:[make('incident')],services:[make('history')]});
    if(b.action==='platform_enter')return Promise.resolve({ok:true,key:b.key,state:'live'});
    return base(b);
   };
   await host.reloadCatalog();
  }
 });
 await p.locator('[data-worktab=home]').click();
 await p.locator('.hub-support-card .platform-card').click();
};
