// Test routes are set by the case owner. No directory lookup, CC, BCC or fallback.
export function destinations(email='', phone='') {
  if(typeof email!=='string'||typeof phone!=='string') throw Error('invalid_destination');
  email=email.trim(); phone=phone.trim().replace(/[ -]/g,'');
  if(email && (email.length>254 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))) throw Error('invalid_destination');
  if(phone && !/^010\d{8}$/.test(phone)) throw Error('invalid_destination');
  return {email:email||null,phone:phone||null};
}
export function enabled(channel,env) {
  return env(channel==='email'?'ENL_TEST_EMAIL_ENABLED':'ENL_TEST_PAID_KAKAO_APPROVED')==='true';
}
export function messageFor(row,link,date) {
  const label='[테스트] '+row.task;
  const variables={'#{성명}':'테스트 수신자','#{사업장명}':'이앤엘 검수'};
  if(row.kind==='sign') Object.assign(variables,{'#{서명대상}':label,'#{실시일}':date,'#{요청자}':'안전관리자','#{서명토큰}':link.split('#test-sign=')[1]});
  else if(row.kind==='notice') Object.assign(variables,{'#{업무구분}':'테스트 사고보고','#{요청사항}':label,'#{요청일자}':date});
  else Object.assign(variables,{'#{업무구분}':'테스트 사고보고','#{처리결과}':label,'#{처리일자}':date,'#{처리자}':'테스트 결재자'});
  if(row.kind!=='sign'){const target=new URL(link);variables['#{업무경로}']=target.pathname.slice(1)+target.search+target.hash;}
  return {subject:label,body:'이앤엘 사고보고 기능 검수 요청입니다.\n'+label+'\n'+link,variables};
}
export async function sendTestMessage(row,link,env,send=fetch) {
  const {email,phone}=destinations(row.email||'',row.phone||'');
  if(!enabled(row.channel,env)) throw Error('channel_disabled');
  const required=name=>{const value=env(name);if(!value)throw Error('channel_not_configured');return value;};
  const json=async(url,headers,body)=>{
    const r=await send(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!r.ok)throw Error('provider_unconfirmed');
    return r.json();
  };
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date(row.created_at));
  const msg=messageFor(row,link,date);
  if(row.channel==='email'&&email){
    const result=await json('https://api.brevo.com/v3/smtp/email',{'api-key':required('BREVO_API_KEY')},{
      sender:{email:required('ENL_TEST_BREVO_SENDER'),name:'이앤엘 안전관리'},to:[{email}],subject:msg.subject,textContent:msg.body,headers:{idempotencyKey:row.id}
    });
    if(!result.messageId)throw Error('provider_unconfirmed');
  }else if(row.channel==='kakao'&&phone){
    const now=new Date().toISOString(),salt=crypto.randomUUID().replaceAll('-',''),encoder=new TextEncoder();
    const key=await crypto.subtle.importKey('raw',encoder.encode(required('SOLAPI_API_SECRET')),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(now+salt))),b=>b.toString(16).padStart(2,'0')).join('');
    const auth='HMAC-SHA256 apiKey='+required('SOLAPI_API_KEY')+', date='+now+', salt='+salt+', signature='+signature;
    const result=await json('https://api.solapi.com/messages/v4/send-many/detail',{Authorization:auth},{
      messages:[{to:phone,type:'ATA',kakaoOptions:{disableSms:true,pfId:required('SOLAPI_PFID'),templateId:required('SOLAPI_TEMPLATE_'+row.kind.toUpperCase()),variables:msg.variables}}]
    });
    if(!result.groupInfo?.groupId || result.failedMessageList?.length)throw Error('provider_unconfirmed');
  }else throw Error('invalid_destination');
}
