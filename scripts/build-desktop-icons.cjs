// Package approved square artwork without changing CI proportions.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const sharp=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'sharp'):'sharp');
const {execFileSync}=require('node:child_process');
(async()=>{
 const dir='assets/app-icons/enl-r254',standard=dir+'/master.png',round=dir+'/round.png';
 for(const source of [standard,round]){
  const {width,height,hasAlpha}=await sharp(source).metadata();
  if(width!==1024||height!==1024||hasAlpha)throw Error('Expected an opaque 1024px launcher master: '+source);
 }
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'enl-icons-'));
 try{
  const layers=[];
  for(const n of [16,20,24,32,40,48,64,128,180,192,256,512]){
   const out=path.join(tmp,n+'.png');
   await sharp(standard).resize(n,n).png().toFile(out);
   if(n<=256&&n!==180)layers.push(out);
   if(n===16||n===32)fs.copyFileSync(out,'favicon-'+n+'.png');
   if([180,192,512].includes(n))fs.copyFileSync(out,'pwa-icon-'+n+'.png');
  }
  execFileSync('convert',layers.concat('favicon.ico'));
  fs.copyFileSync('pwa-icon-180.png','apple-touch-icon.png');

  // Extend only the outer background for adaptive masks. Keep the lockup
  // inside the central circle whose radius is 40% of the launcher canvas.
  const adaptive='pwa-icon-maskable-512.png';
  await sharp(round).resize(426,426).extend({top:43,bottom:43,left:43,right:43,extendWith:'copy'}).png().toFile(adaptive);
  const {data,info}=await sharp(adaptive).removeAlpha().raw().toBuffer({resolveWithObject:true});
  let maxRadius=0;
  for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++){
   if(data[(y*info.width+x)*3+1]>110)maxRadius=Math.max(maxRadius,Math.hypot(x-255.5,y-255.5));
  }
  if(maxRadius<190||maxRadius>204.8)throw Error('Adaptive artwork outside target range');
  // OS notification badges use an alpha-only silhouette.
  await sharp('assets/brand/enl-official.png').resize(90,90,{fit:'contain',background:'#00000000'}).extend({top:3,bottom:3,left:3,right:3,background:'#00000000'}).png().toFile(dir+'/badge.png');
  for(const file of ['favicon.ico','favicon-16.png','favicon-32.png','pwa-icon-180.png','pwa-icon-192.png','pwa-icon-512.png',adaptive]){
   fs.copyFileSync(file,path.join(dir,file));
  }
  console.log('Adaptive radius',maxRadius.toFixed(2),'of 204.8 pixels');
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
})();
