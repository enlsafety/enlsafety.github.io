'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const {signingFixture}=require('./policy-signing.cjs');
async function until(fn){
 for(let n=0;n<300;n++){if(fn())return;await new Promise(resolve=>setImmediate(resolve))}
 assert.fail('Policy workflow did not reach expected state');
}
(async()=>{
 const f=await signingFixture();
 const dom=new JSDOM('<main id="app"></main>',{runScripts:'outside-only',url:'https://isolated.test/'});
 try{
  await f.ceo();
  const w=dom.window,d=w.document,host=d.querySelector('main'),find=q=>host.querySelector(q);
  w.eval(fs.readFileSync('document-photo-viewer.js','utf8'));
  w.eval(fs.readFileSync('policy-management.js','utf8'));
  w.enlLoadDocumentPdf=async()=>({getDocument:()=>({promise:Promise.resolve({getPage:async()=>({
   getViewport:()=>({width:595,height:842}),render:()=>({promise:Promise.resolve()})})}),destroy:async()=>{}})});
  w.HTMLCanvasElement.prototype.getContext=()=>({});
  const calls=[];
  const open=async role=>{
    host.replaceChildren();
    const ui=w.enlPolicyManagement(host,{role},async body=>{
      calls.push(body.action);
      const {status,body:data}=await f.call(role,body);
      assert.equal(status,200);return data;
    },()=>true);
    await ui.open();
  };
  await open('field');assert.ok(!find('.policy-common'));
  await open('safety');
  assert.ok(find('.org-main').firstChild.matches('.policy-common'));
  find('.policy-common').click();await until(()=>find('.pe-paper canvas'));
  assert.ok(find('.org-main .policy-edition'));assert.ok(!find('dialog'));
  assert.ok(!host.textContent.includes('템플릿 승인 확인'));
  find('.pe-tabs button:last-child').click();await until(()=>find('[data-kind=objectives] .pe-paper canvas'));
  assert.ok(find('[data-list-workspace]').backOne());
  assert.ok(find('.policy-common')&&find('.policy-panel-head h2')&&find('.org-site-grid'));
  find('.policy-common').click();await until(()=>find('.pe-paper canvas'));
  const send=()=>find('[data-policy-request=president]').click();
  assert.equal(find('[data-policy-request=president]').disabled,false);
  assert.equal(find('[data-policy-request=ceo]').disabled,true);
  w.confirm=()=>false;send();await until(()=>!find('.pe-grid').inert);
  assert.ok(!calls.includes('platform_policy_ceo_check'));
  w.confirm=()=>true;f.template.status='INSPECTING';send();
  await until(()=>find('.pe-note').textContent.includes('발송하지 않았습니다')&&!find('.pe-grid').inert);
  assert.equal(f.sent.length,0);
  f.template.status='APPROVED';send();
  await until(()=>find('.pe-note').textContent.includes('발송 접수')&&!find('.pe-grid').inert);
  assert.equal(f.sent.length,1);assert.ok(find('[data-policy-request=president]').disabled);assert.ok(find('[data-policy-request=ceo]').disabled);
  assert.ok(!find('dialog'));assert.ok(find('.pe-progress li:nth-child(1)[aria-current=step]'));
  console.log('PASS inline policy edition, scope, back, cancellation, template gating and one notice');
 }finally{dom.window.close();await f.db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
