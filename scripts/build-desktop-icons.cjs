// Package the supplied transparent artwork for browser and OS launchers.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const sharp=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'sharp'):'sharp');
const {execFileSync}=require('node:child_process');
(async()=>{
 const original='assets/brand/enl-official.png', iconDir='assets/app-icons/enl-r252';
 const {width,height,hasAlpha}=await sharp(original).metadata();
 if(width!==834||height!==415||!hasAlpha)throw Error('Expected the original Eighteen & Life artwork');
 fs.mkdirSync(iconDir,{recursive:true});
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'enl-icons-'));
 const targets=new Map();
 async function packageIcon(size,scale,mode,file){
  const width=Math.floor(size*scale);
  const {data,info}=await sharp(original).resize({width}).png().toBuffer({resolveWithObject:true});
  const left=Math.floor((size-info.width)/2),top=Math.floor((size-info.height)/2);
  if(mode==='maskable'&&Math.hypot(size/2-left,size/2-top)>size*.4)throw Error('Unsafe adaptive icon');
  const opaque=mode==='ios'||mode==='maskable';
  const bg=mode==='tile'?Buffer.from('<svg width="'+size+'" height="'+size+'" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" rx="'+size*.2+'" fill="white"/></svg>'):
   {create:{width:size,height:size,channels:4,background:opaque?'#ffffff':'#00000000'}};
  await sharp(bg).composite([{input:data,left,top}]).png().toFile(file);
  const im=await sharp(file).stats();
  if(im.isOpaque!==opaque)throw Error('Unexpected background for '+file);
  console.log(file,info.width,info.height);
 }
 try{
  for(const n of [16,20,24,32,40,48,64,128,192,256,512]){
   const f=path.join(tmp,n+'.png');
   await packageIcon(n,n<=64?1:.86,n<=64?'clear':'tile',f);
   targets.set(n,f);
   if(n===16||n===32)fs.copyFileSync(f,'favicon-'+n+'.png');
   if(n===192||n===512)fs.copyFileSync(f,'pwa-icon-'+n+'.png');
  }
  await packageIcon(180,.84,'ios','pwa-icon-180.png');
  fs.copyFileSync('pwa-icon-180.png','apple-touch-icon.png');
  await packageIcon(512,.70,'maskable','pwa-icon-maskable-512.png');
  await packageIcon(96,.94,'clear',iconDir+'/badge.png');
  execFileSync('convert',[...targets].filter(([n])=>n<=256).map(([,f])=>f).concat('favicon.ico'));
  for(const file of ['favicon.ico','favicon-16.png','favicon-32.png','pwa-icon-180.png','pwa-icon-192.png','pwa-icon-512.png','pwa-icon-maskable-512.png']){
   fs.copyFileSync(file,path.join(iconDir,file));
  }
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
})();
