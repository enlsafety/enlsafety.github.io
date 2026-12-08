'use strict';
// The normal shell uses synthetic fixtures for unrelated modules. Only the test-incident
// endpoint goes to real staging. No request is allowed to reach the production host.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {chromium,request}=require('playwright');
const origin='http://127.0.0.1:8729',stage='https://zgwxzfvvpqgdedyobwmg.supabase.co',endpoint=stage+'/functions/v1/enl-incident-sign-stage';
const users=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
async function main(){
 const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_EXEC,args:JSON.parse(process.env.QA_CHROMIUM_ARGS||'[]')});
 const remote=await request.newContext({proxy:process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY}:undefined,timeout:55000});
 async function open(k,width,href){
  const u=users[k],page=await browser.newPage({viewport:{width,height:820}});page.setDefaultTimeout(90000);
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.href===endpoint){const r=await remote.fetch(route.request());await route.fulfill({response:r});await r.dispose();return;}
   if(url.origin!==origin)return route.abort();
   const file=path.resolve('.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
   if(!file.startsWith(process.cwd()+'/')||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
   const ext=path.extname(file);if(!['.js','.css','.html'].includes(ext))return route.fulfill({path:file});
   let body=fs.readFileSync(file,'utf8');
   if(url.pathname==='/stable412.html')body=body.replace('<head>','<head><script src="tests/integrated-home-fixture.js"></script>');
   if(url.pathname.endsWith('/incident-sync-v411.js'))body=body.replace('https://wjelumpbjklfrdjxbesj.supabase.co',stage);
   if(url.pathname.endsWith('/integrated-home-fixture.js')){
    const hash=createHash('sha256').update(u.password).digest('hex');
    body=body.replace(' const directory=', ' Object.assign(actor,'+JSON.stringify({id:u.id,role:u.role,siteId:u.siteId,name:u.name,passwordHash:hash,pinHash:hash})+');\n const directory=')
     .replace('if(url.origin===location.origin)',"if(url.href==="+JSON.stringify(endpoint)+"||url.origin===location.origin)");
   }
   return route.fulfill({body,contentType:{'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css'}[ext]});
  });
  const navigation=new URL(href||origin+'/stable412.html');navigation.searchParams.set('role',u.role);
  await page.goto(navigation.href);
  await page.waitForFunction(()=>window.enlCurrentActor?.());
  return page;
 }
 try{
  const admin=await open('safety',1200);
  await admin.evaluate(()=>window.enlReturnToPlatform(currentUser()));
  await admin.locator('[data-module=incident]').click();
  await admin.locator('.shell411-nav [data-test-incident]').click();
  const work=admin.frameLocator('iframe[title="테스트 사고보고 및 전자서명"]');
  await work.locator('#draft:visible').waitFor();await work.locator('[name=date]').fill('2026-12-08');
  await work.locator('#draft textarea').fill('모바일 화면용 합성 사고');
  await work.getByRole('button',{name:'테스트 사고 만들기'}).click();
  const a=work.locator('#links a').first();await a.waitFor();const suffix=await work.locator('body').evaluate(()=>selectedCase.slice(-6));
  console.log('PASS test entry and personal link in integrated shell');const link=await a.getAttribute('href');assert.ok(link.startsWith(origin+'/stable412.html#test-sign='));
  const field=await open('author',390,link);const sign=field.frameLocator('dialog iframe');
  await sign.locator('#decision:visible').waitFor();assert.match(await sign.locator('#document').innerText(),/모바일 화면용/);
  const pad=sign.locator('#pad');await pad.scrollIntoViewIfNeeded();const box=await pad.boundingBox(),x=box.x+24+Math.random()*10,y=box.y+65;
  await field.mouse.move(x,y);await field.mouse.down();await field.mouse.move(x+36,y-24,{steps:9});await field.mouse.move(x+59,y+12,{steps:9});await field.mouse.up();
  await sign.locator('[name=agree]').check();await sign.getByRole('button',{name:'서명 제출'}).click();
  await sign.locator('#detail:visible').waitFor();await sign.locator('#history summary').first().click();await sign.locator('.evidence canvas').waitFor();
  assert.ok(await sign.locator('html').evaluate(e=>e.scrollWidth<=innerWidth));
  const wrong=await open('safety',1100,link);await wrong.frameLocator('dialog iframe').getByRole('status').filter({hasText:'지정된 본인 계정'}).waitFor();
  // Refresh the evidence version before destructive confirmation.
  await work.locator('[data-home]').first().click();await work.locator('#cases button').filter({hasText:suffix}).click();
  admin.on('dialog',d=>d.accept());await work.getByRole('button',{name:'이 테스트 사고 전체 삭제'}).click();
  await work.getByRole('status').filter({hasText:'관련 자료를 삭제'}).waitFor();
  console.log('PASS integrated safety menu, mobile personal link, staging identity, signature evidence and owner-scoped deletion');
 }finally{await remote.dispose();await browser.close();}
}
main().catch(e=>{console.error((e.stack||e.message).replace(/test-sign=[\w.-]+/g,'test-sign=[redacted]'));process.exitCode=1;});
