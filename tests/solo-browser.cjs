// Offline smoke test. Mock shell and fixture-only case. No live account, signature or delivery.
const fs=require('fs'),assert=require('assert/strict'),{chromium}=require('playwright');
const origin='https://safety.enlife.co.kr',path='pilots/incident-approval/signing/web/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXE||undefined,args:['--no-sandbox']});
 try{
 for(const width of [390,1440]){
 const p=await browser.newPage({viewport:{width,height:830},serviceWorkers:'block'});
 p.setDefaultTimeout(4500);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{
  const u=new URL(r.request().url()),f=u.pathname.slice(1);
  if(u.origin!==origin||r.request().method()!=='GET')return r.abort();
  if(!f)return r.fulfill({path:'index.html'});
  if(f==='stable412.html')return r.fulfill({contentType:'text/html',body:'<body><script>window.enlCurrentActor=()=>({role:"safety",id:"qa",name:"박태영"})</script><script src="test-incident-entry.js"></script></body>'});
  if(f==='test-incident-entry.js')return r.fulfill({path:f});
  if(!f.startsWith(path))return r.abort();
  return r.fulfill({path:f===path?path+'index.html':f});
 });
 await p.addInitScript(()=>{
  if(window!==top)return;
  window.log=[];window.enlIncidentTestEndpoint='https://wjelumpbjklfrdjxbesj.supabase.co/functions/v1/enl-solo-sign';
  window.fetch=async(_,init)=>{
   const b=JSON.parse(init.body);window.log.push(b.action);
   const data={solo_info:{accounts:[{id:'solo-clerk',name:'QA 서무',state:'ready',site:'QA'}],templates:{SIGN:{state:'APPROVED',usable:true}},caseId:'qa'},
    solo_login:{user:{id:'solo-clerk',name:'QA',role:'field'},roleSession:'qa',caseId:'qa'},
    links:{links:[{token:'qa',name:'QA 서무'}]},status:{document:{incident:'가상 사례'},state:'draft',receipts:[],phase:'author'},
    open:log.includes('submit_initial')?{name:'QA',phase:'작성',choices:['approve'],document:{id:'qa',phase:'corrective',closingStage:'author',photos:[]},docHash:'qa',consent:{approve:'작성합니다.'}}:{name:'QA',unsigned:true,phase:'기안 제출',choices:['submit'],document:{id:'qa',phase:'author',incident:'가상 사례',photos:[]},docHash:'qa',consent:{submit:'검수에 동의합니다.'}},
    submit_initial:{completed:true,unsigned:true,decision:'submit'},sign:{completed:true,decision:'approve'}};
   if(!data[b.action])throw Error('Unexpected action');
   return Response.json(data[b.action]);
  };
 });
 await p.goto(origin+'/?sign=solo_00000000-0000-0000-0000-000000000000');
 const f=p.frameLocator('iframe');
 await f.locator('#roles input').fill('fixture');await f.locator('#roles button').click();
 await f.locator('#links a').click();await f.locator('#confirm').waitFor();
 assert.equal(await f.locator('#pad').isVisible(),false);await f.locator('#confirm').click();
 await f.locator('#message').filter({hasText:'저장'}).waitFor();
 assert.equal((await p.evaluate(()=>log)).includes('submit_initial'),true);
 await f.locator('#links a').click();await f.locator('#decision input[name=agree]').check();await f.locator('#confirm').click();
 await f.locator('#message').filter({hasText:'직접 서명'}).waitFor();
 assert.equal((await p.evaluate(()=>log)).includes('sign'),false);
 const pad=f.locator('#pad');await pad.scrollIntoViewIfNeeded();const z=await pad.boundingBox();
 await p.mouse.move(z.x+15,z.y+25);await p.mouse.down();await p.mouse.move(z.x+z.width-20,z.y+60,{steps:24});await p.mouse.up();
 await f.locator('#confirm').click();await f.locator('#message').filter({hasText:'저장'}).waitFor();
 const calls=await p.evaluate(()=>log);
 assert.equal(calls.filter(n=>n==='sign').length,1);assert.ok(!calls.includes('solo_send'));assert.deepEqual(errors,[]);
 console.log('PASS approved URL, pilot routing, simulated document, empty ink rejection, mock submit, no delivery',width);
 await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
