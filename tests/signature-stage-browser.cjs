'use strict';
// Only the supplied staging test accounts are used. Do not print account data or links.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium,request}=require('playwright');
const users=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const origin='http://127.0.0.1:8729';
(async()=>{
 const http=require('node:http'),path=require('node:path');
 const root=path.resolve('pilots/incident-approval/signing/web');
 const server=http.createServer((req,res)=>{const file=({'/':'index.html','/sign.js':'sign.js','/style.css':'style.css'})[req.url];if(!file){res.writeHead(404).end();return;}
 res.setHeader('Content-Type',file.endsWith('html')?'text/html; charset=utf-8':file.endsWith('css')?'text/css':'application/javascript');res.end(fs.readFileSync(path.join(root,file)));});
 await new Promise((resolve,reject)=>server.once('error',reject).listen(8729,'127.0.0.1',resolve));
 const args=process.env.QA_CHROMIUM_ARGS ? JSON.parse(process.env.QA_CHROMIUM_ARGS):[];
 const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_EXEC||undefined,args});
 const remote=await request.newContext({proxy:process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY}:undefined,timeout:60000});
 try{
  const login=async(actor,width,href)=>{
   const page=await browser.newPage({viewport:{width,height:850},deviceScaleFactor:1,hasTouch:width<500});
   page.setDefaultTimeout(90000);
   // Forward the actual HTTP responses through the executor's network proxy.
   // No fixture responses are substituted for login, document reads or writes.
   await page.route('https://zgwxzfvvpqgdedyobwmg.supabase.co/functions/v1/**',async route=>{
    const res=await remote.fetch(route.request(),{maxRetries:1});await route.fulfill({response:res});await res.dispose();
   });
   await page.goto(href||origin);await page.getByLabel('성명',{exact:true}).first().fill(users[actor].name);
   await page.getByRole('button',{name:'소속 확인'}).click();await page.getByLabel('비밀번호',{exact:true}).fill(users[actor].password);
   await page.getByRole('button',{name:'로그인',exact:true}).click();return page;
  };
  const draw=async(page,offset)=>{
   await page.locator('#pad').scrollIntoViewIfNeeded();const box=await page.locator('#pad').boundingBox();assert.ok(box);
   const x=box.x+24+offset,y=box.y+65;
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+20,y-21,{steps:6});
   await page.mouse.move(x+46,y+18,{steps:7});await page.mouse.move(x+79,y-12,{steps:6});await page.mouse.up();
  };
  const sign=async(page,n)=>{
   await draw(page,n);await page.locator('[name=agree]').check();await page.getByRole('button',{name:'서명 제출',exact:true}).click();
   await page.waitForFunction(()=>!document.querySelector('#detail').hidden || document.querySelector('#message').textContent.length>0);
   assert.ok(await page.locator('#detail').isVisible(),await page.locator('#message').innerText());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  const author=await login('author',390);await author.locator('#draft:visible').waitFor();
  await author.locator('#draft [name=date]').fill('2026-12-07');await author.locator('#draft textarea').fill('모바일 서명 화면 검증용 가상 사고');
  await author.getByRole('button',{name:'기안 내용 확인 및 서명'}).click();
  await author.locator('#decision:visible').waitFor();
  const link=author.url();assert.ok(link.startsWith(origin+'/#'));
  const fresh=await login('author',390,link);await fresh.locator('#decision:visible').waitFor();
  assert.match(await fresh.locator('#document').innerText(),/모바일 서명 화면 검증용/);
  await sign(fresh,Math.random()*15);
  await fresh.locator('#history summary').first().click();await fresh.locator('.evidence canvas').waitFor();
  const wrong=await login('safety',1100,link);await wrong.getByRole('status').filter({hasText:'지정된 본인 계정'}).waitFor();
  console.log('PASS mobile personal URL, real staging account login, document review, drawn signature, saved signature receipt, wrong account and mobile width');
 }finally{await remote.dispose();await browser.close();server.close();}
})().catch(e=>{console.error(e.message.replace(/#[a-z0-9.-]{35,}/gi,'#[redacted]'));process.exitCode=1});
