// Assemble only the existing signed-in incident transitions needed by the staging pilot.
const fs = require('node:fs'), path = require('node:path');
const folder = __dirname, root = path.resolve(folder, '../../..');
const edge = path.join(root, 'edge-functions/enl-incident-sync-v411');
const dest = path.join(root,'qa-output/sign-stage');
fs.mkdirSync(dest,{recursive:true});
const read = (dir,file) => fs.readFileSync(path.join(dir,file),'utf8');
const source = read(edge,'index.ts');
function part(start,end) {
  const a=source.indexOf(start), b=source.indexOf(end,a+start.length);
  if(a<0||b<0)throw Error('Incident handler layout changed: '+start);
  return source.slice(a,b);
}
const helpers=part('const ORIGIN=', 'Deno.serve(async(req:Request)=>{');
const executive=part('        if(actor.role!=="executive")return json','\n      });\n    }\n\n    if(action==="acknowledge"');
// The same set_config also occurs in earlier handlers. Pin the extraction to push.
const pushStart=source.indexOf('    if(action==="push"){');
const pushBody=source.slice(source.indexOf("      await sql`select set_config('enl.actor',",pushStart),source.indexOf('\n      });\n    }\n    return json({ok:false,message:"invalid_action"}',pushStart));
if(!pushBody.endsWith('});')||!pushBody.includes('pushed,ignored')||!executive.includes('final_approval'))throw Error('Unrecognized transition');
const bridge=`
import {validateLifecycle,isHistoricalEditable} from './lifecycle-policy.ts';
import {consumeFormDraft} from './form-drafts.ts';
import './site-contract-v451.js';
import './executive-approval-v482.js';
${helpers}
export async function decide(sql:any,actor:any,body:any,prev:any,siteId:string,now:string){
 const incidentId=prev.id,row={site_id:siteId};
 await sql\`select set_config('enl.actor',\${JSON.stringify({id:actor.id,role:actor.role})},true)\`;
 ${executive}
}
export async function pushOne(sql:any,actor:any,input:any,now:string){
 const incoming=[input];
 ${pushBody}
}`;
for(const [name,content] of Object.entries({'bridge.ts':bridge,'lifecycle-policy.ts':read(edge,'lifecycle-policy.ts'),'form-drafts.ts':read(edge,'form-drafts.ts'),'site-contract-v451.js':read(edge,'site-contract-v451.js'),'executive-approval-v482.js':read(edge,'executive-approval-v482.js')})){
 fs.writeFileSync(path.join(dest,name),content.replaceAll('public.','enl_signature_pilot.').replaceAll('private.','enl_signature_pilot.'));
}
for(const file of ['index.ts','session.mjs','test-delivery.mjs'])fs.copyFileSync(path.join(folder,file),path.join(dest,file));

fs.copyFileSync(path.join(root,'edge-functions/_shared/device-runtime.ts'),path.join(dest,'device-runtime.ts'));
