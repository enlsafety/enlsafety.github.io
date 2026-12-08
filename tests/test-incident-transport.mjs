import assert from 'node:assert/strict';
import {destinations, sendTestMessage} from '../pilots/incident-approval/signing/test-delivery.mjs';
assert.deepEqual(destinations('',''),{email:null,phone:null});
assert.throws(()=>destinations('someone@example.invalid,else@example.invalid'));
assert.throws(()=>destinations('', '01012341234,01033334444'));
const link='https://example.invalid/stable412.html#test-sign=sample';
const settings={ENL_TEST_EMAIL_ENABLED:'true',ENL_TEST_PAID_KAKAO_APPROVED:'true',ENL_TEST_BREVO_SENDER:'sender@example.invalid'};
const env=k=>settings[k]||'mock-provider-value', row={created_at:'2026-12-08T01:00:00Z',email:'selected@example.invalid',phone:'01000000000',task:'사고 검토',id:crypto.randomUUID()};
let n=0;
const mock=async(url,options)=>{
 n++;const payload=JSON.parse(options.body);
 if(url.includes('brevo')){
  assert.deepEqual(payload.to,[{email:row.email}]);assert.ok(!payload.cc&&!payload.bcc);
  assert.ok(payload.textContent.includes(link));return Response.json({messageId:'mock'});
 }
 assert.equal(payload.messages.length,1);
 const [m]=payload.messages;assert.equal(m.to,row.phone);assert.equal(m.type,'ATA');assert.equal(m.kakaoOptions.disableSms,true);assert.ok(!m.from);
 if(m.kakaoOptions.variables['#{서명대상}'])assert.equal(m.kakaoOptions.variables['#{서명토큰}'],'sample');
 return Response.json({groupInfo:{groupId:'mock'},failedMessageList:[]});
};
for(const kind of ['sign','notice','result'])for(const channel of ['email','kakao']){
 await sendTestMessage({...row,kind,channel},link,env,mock);
 await assert.rejects(sendTestMessage({...row,kind,channel},link,()=>'',mock),/channel_disabled/);
}
assert.equal(n,6);console.log('PASS only designated test destinations across six provider payloads, SMS disabled, no requests with disabled channels');
