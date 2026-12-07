// Signed sessions for the existing E&L identity system. No credentials enter the token.
const encoder=new TextEncoder();
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const decode=text=>Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const roles=new Set(['worker','field','safety','manager','executive']);
export function createSessions({secret,findIdentity,now=()=>Date.now(),isRevoked=async()=>false,revoke=async()=>{}}){
  if(!secret||secret.length<32)throw new Error('session_secret_unavailable');
  const key=crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const sign=async text=>encode(new Uint8Array(await crypto.subtle.sign('HMAC',await key,encoder.encode(text))));
  async function fingerprint(identity){return sign('enl-credential-v1:'+identity.id+':'+String(identity.credential||''));}
  async function issue(identity){
    if(!identity?.active||!identity.id||!roles.has(identity.role))throw new Error('invalid_identity');
    const claims={v:2,sub:identity.id,role:identity.role,siteId:identity.siteId||'',exp:Math.floor(now()/1000)+43200,nonce:crypto.randomUUID(),credential:await fingerprint(identity)};
    const payload=encode(encoder.encode(JSON.stringify(claims)));
    return payload+'.'+await sign('enl-session-v2:'+payload);
  }
  async function verify(token){
    try{
      if(typeof token!=='string'||token.length>4096)return null;
      const parts=token.split('.');if(parts.length!==2)return null;
      if(!await crypto.subtle.verify('HMAC',await key,decode(parts[1]),encoder.encode('enl-session-v2:'+parts[0])))return null;
      const c=JSON.parse(new TextDecoder().decode(decode(parts[0])));
      if(c.v!==2||!roles.has(c.role)||typeof c.sub!=='string'||!Number.isInteger(c.exp)||c.exp<=Math.floor(now()/1000)||c.exp>Math.floor(now()/1000)+43200)return null;
      if(await isRevoked(c.nonce))return null;
      const i=await findIdentity(c.sub,c.role);
      if(!i?.active||i.id!==c.sub||i.role!==c.role||String(i.siteId||'')!==String(c.siteId||'')||await fingerprint(i)!==c.credential)return null;
      const {credential,...actor}=i;return actor;
    }catch{return null}
  }
  async function logout(token){if(!await verify(token))return;const c=JSON.parse(new TextDecoder().decode(decode(token.split('.')[0])));await revoke(c.nonce,new Date(c.exp*1000).toISOString());}
  return {issue,verify,logout};
}
