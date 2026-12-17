'use strict';
// Run from the repository root after updating asset URLs. No network or deployment.
const fs=require('node:fs'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const read=name=>fs.readFileSync(name,'utf8');
const meta=JSON.parse(read('version.json'));
const current=Number(meta.build.split('-r').pop());
const check=process.argv[2]==='--check';
const next=check?current:Number(process.argv[2]||current+1);
assert.ok(Number.isSafeInteger(next)&&next>=227&&(check||next>current),'Choose a new, increasing revision');
assert.equal(meta.currentStableVersion,meta.version);
assert.equal(meta.stableEntry,'stable412.html');
const build=meta.version+'-r'+next,short=build.replaceAll('.','');
let html=read(meta.stableEntry),index=read('index.html'),worker=read('sw-v418.js');
const swUrl='/sw-v418.js?v='+build;
if(!check){
  html=html.replace(/name="enl-build" content="[^"]+"/,'name="enl-build" content="'+build+'"')
    .replace(/\/sw-v418\.js\?v=[\d.]+-r\d+/g,swUrl);
  index=index.replace(/const BUILD='[^']+'/,"const BUILD='"+short+"'")
    .replace(/_latest=\d+-r\d+/g,'_latest='+short).replace(/\/sw-v418\.js\?v=[\d.]+-r\d+/g,swUrl);
  worker=worker.replace(/const ENL_SW_VERSION='[^']+'/,"const ENL_SW_VERSION='"+build+"'")
    .replace(/const CACHE_NAME='[^']+'/,"const CACHE_NAME='enl-pwa-"+build+"'");
  meta.build='stable-'+short;
  meta.updatedAt=new Date().toISOString();
}
// Catch a changed application shell deployed with stale version metadata.
const hash=createHash('sha256').update(html).digest('hex');
assert.equal(meta.build,'stable-'+short);
assert.ok(html.includes('name="enl-build" content="'+build+'"')&&index.includes("BUILD='"+short+"'"));
assert.ok(html.includes(swUrl+"'")&&index.includes(swUrl+"'"));
assert.ok(worker.includes("ENL_SW_VERSION='"+build+"'")&&worker.includes("CACHE_NAME='enl-pwa-"+build+"'"));
if(check){
  assert.equal(meta.shellSha256,hash,'App shell changed. Run node scripts/release-build.cjs before deploying');
}else{
  meta.shellSha256=hash;
  for(const [file,body] of Object.entries({[meta.stableEntry]:html,'index.html':index,'sw-v418.js':worker,'version.json':JSON.stringify(meta,null,2)+'\n'})){
    fs.writeFileSync(file,body);
  }
}
console.log((check?'Verified ':'Prepared ')+build);
