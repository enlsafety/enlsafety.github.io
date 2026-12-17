// Assemble only the existing signed-in incident transitions needed by the staging pilot.
const fs = require('node:fs'), path = require('node:path');
const folder = __dirname, root = path.resolve(folder, '../../..');
const edge = path.join(root, 'edge-functions/enl-incident-sync-v411');
const dest = path.join(root,'qa-output/sign-stage');
fs.mkdirSync(dest,{recursive:true});
const read = (dir,file) => fs.readFileSync(path.join(dir,file),'utf8');
// This isolated rehearsal uses test-only ink receipts. Never copy a live
// passkey verifier or production table references into the rehearsal.
const bridge=read(folder,'bridge.ts');
if(!bridge.includes('enl_solo_test.enl_incident_shared')||/\b(?:private|public)\.enl_/.test(bridge))throw Error('Unisolated test bridge');
for(const [name,content] of Object.entries({'bridge.ts':bridge,'lifecycle-policy.ts':read(edge,'lifecycle-policy.ts'),'form-drafts.ts':read(edge,'form-drafts.ts'),'site-contract-v451.js':read(edge,'site-contract-v451.js'),'executive-approval-v482.js':read(edge,'executive-approval-v482.js')})){
 fs.writeFileSync(path.join(dest,name),content.replaceAll('public.','enl_solo_test.').replaceAll('private.','enl_solo_test.'));
}
for(const file of ['index.ts','solo-kakao.ts'])fs.copyFileSync(path.join(folder,file),path.join(dest,file));
