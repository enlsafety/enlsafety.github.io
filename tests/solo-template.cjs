// Offline. Never submit a message.
const fs=require('node:fs'),assert=require('node:assert/strict'),{stripTypeScriptTypes}=require('node:module');
const root='pilots/incident-approval/signing/';
const code=stripTypeScriptTypes(fs.readFileSync(root+'solo-kakao.ts','utf8').replaceAll('export ',''));
const link='https://safety.enlife.co.kr/?sign=#{서명토큰}';
let url=link;
const lookup=async (path,req)=>{
 assert.equal(req.method,'GET');assert.ok(path.startsWith('https://api.solapi.com/kakao/v2/templates/'));
 return Response.json({status:'APPROVED',templateId:'SOLAPI_TEMPLATE_SIGN',channelId:'SOLAPI_PFID',buttons:[{linkMo:url}],content:'#{성명} #{사업장명} #{실시일} #{요청자}'});
};
const template=new Function('Deno','fetch',code+';return template')({env:{get:key=>key}},lookup);
(async()=>{
 assert.equal((await template('SIGN')).usable,true);
 for(url of [link.replace('safety.enlife.co.kr','example.test'),link.split('?')[0],link+'#{unknown}'])assert.equal((await template('SIGN')).usable,false);
 const api=fs.readFileSync(root+'index.ts','utf8');
 assert.equal(api.split('await flush(pool)').length,2);assert.ok(api.includes("actor.role==='safety'&&b.confirmPaid===true"));
 console.log('PASS pilot approved button, invalid variables and no automatic paid send');
})().catch(e=>{console.error(e);process.exitCode=1});
