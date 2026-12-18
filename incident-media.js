// Render attachments locally. Signed links are never handed to an external viewer.
const assets=new URL('./assets/vendor/pdfjs-5.6.205/',import.meta.url).href;
async function readFile(url,signal){
 const r=await fetch(url,{signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
 if(!r.ok)throw Error('attachment');
 return r.blob();
}
async function pdf(url,signal){
 if(!Map.prototype.getOrInsertComputed)Object.defineProperty(Map.prototype,'getOrInsertComputed',{
  configurable:true,writable:true,value(key,create){if(!this.has(key))this.set(key,create(key));return this.get(key)}
 });
 const [lib,file]=await Promise.all([import(assets+'pdf.mjs'),readFile(url,signal)]);
 lib.GlobalWorkerOptions.workerSrc=new URL('./incident-pdf-worker.js?v=4813-r258',import.meta.url).href;
 const data=new Uint8Array(await file.arrayBuffer());
 signal?.throwIfAborted();
 const task=lib.getDocument({data,isEvalSupported:false,cMapUrl:assets+'cmaps/',cMapPacked:true,
  standardFontDataUrl:assets+'standard_fonts/',wasmUrl:assets+'wasm/'});
 const close=()=>task.destroy().catch(()=>{});
 signal?.addEventListener('abort',close,{once:true});
 try{return {doc:await task.promise,close}}catch(e){close();throw e}
}
async function page(doc,n,width){
 const p=await doc.getPage(n),v=p.getViewport({scale:1});
 const scale=Math.min(width/v.width,3200/v.height,Math.sqrt(5000000/(v.width*v.height)));
 const viewport=p.getViewport({scale}),canvas=document.createElement('canvas');
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
 p.cleanup();return canvas;
}
let queue=Promise.resolve();
export function thumbnail(host,url){
 queue=queue.then(async()=>{
  if(!host.isConnected)return;
  const {doc,close}=await pdf(url);
  try{if(host.isConnected)host.replaceChildren(await page(doc,1,252))}finally{await close()}
 }).catch(()=>{}); // Keep the file type on unsupported or protected PDFs.
 return queue;
}
export async function preview(host,bar,url,kind,signal){
 if(kind==='Excel'){
  const file=await readFile(url,signal);
  const {sheets,rows}=await workbook(file);
  const menu=document.createElement('select'),list=document.createElement('div'),hint=document.createElement('small');
  menu.setAttribute('aria-label','시트 선택');
  sheets.forEach((sheet,i)=>menu.add(new Option(sheet.getAttribute('name'),String(i))));
  hint.textContent='셀 값만 표시합니다. 서식과 사진은 엑셀 원본에서 확인하세요.';
  host.replaceChildren(menu,hint,list);
  menu.onchange=async()=>{
   menu.disabled=true;list.textContent='시트를 불러오는 중입니다.';
   try{
    const values=await rows(sheets[menu.selectedIndex]);
    list.replaceChildren(...values.map(s=>{const p=document.createElement('p');p.textContent=s;return p}));
    if(!values.length)list.textContent='표시할 값이 없습니다.';
   }catch{list.textContent='이 시트는 원본에서 확인하세요.'}
   finally{menu.disabled=false}
  };
  await menu.onchange();return;
 }
 const {doc}=await pdf(url,signal);
 const prev=document.createElement('button'),next=document.createElement('button'),counter=document.createElement('span');
 prev.type=next.type='button';prev.textContent='이전';next.textContent='다음';
 let n=1;
 async function show(number){
  prev.disabled=next.disabled=true;
  try{
   const canvas=await page(doc,number,Math.min(1900,Math.max(1000,host.clientWidth*2)));
   if(signal.aborted)return;
   n=number;counter.textContent=n+' / '+doc.numPages;
   host.replaceChildren(canvas);host.scrollTop=0;
  }catch{host.textContent='페이지를 표시할 수 없습니다. 원본 파일을 확인해 주세요.'}
  finally{prev.disabled=n===1;next.disabled=n===doc.numPages}
 }
 if(doc.numPages>1){bar.prepend(prev,counter,next);prev.onclick=()=>show(n-1);next.onclick=()=>show(n+1)}
 await show(1);
}

// Bounded ZIP and XML reader shared in structure with roster-import.js.
  const trim=v=>String(v??'').trim();
  function requireValue(ok,message='xlsx'){
    if(!ok)throw new Error(message);
  }

  // Read only workbook metadata, shared strings and the selected worksheet. Never resolve external links.
  async function workbook(file){
    requireValue(file.size>21&&file.size<=20*1024*1024,'20MB 이하의 .xlsx 파일을 선택해 주세요.');
    const bytes=new Uint8Array(await file.arrayBuffer()),view=new DataView(bytes.buffer);
    const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true),decoder=new TextDecoder('utf-8',{fatal:true});
    let end=bytes.length-22;
    while(end>=0&&end>=bytes.length-65557&&u32(end)!==0x06054b50)end--;
    requireValue(end>=0&&u32(end)===0x06054b50&&u16(end+10)<=1000);
    const entries=new Map();
    let start=u32(end+16);
    for(let i=0;i<u16(end+10);i++){
      requireValue(start+46<=end&&u32(start)===0x02014b50);
      const n=u16(start+28),name=decoder.decode(bytes.subarray(start+46,start+46+n));
      requireValue(!entries.has(name));
      entries.set(name,start);
      start+=46+n+u16(start+30)+u16(start+32);
    }
    let budget=12*1024*1024;
    async function xml(name){
      const i=entries.get(name);
      requireValue(i!==undefined);
      const offset=u32(i+42),method=u16(i+10),length=u32(i+20),size=u32(i+24);
      requireValue(!(u16(i+8)&1)&&offset+30<=end&&u32(offset)===0x04034b50&&[0,8].includes(method)&&size<=budget);
      const from=offset+30+u16(offset+26)+u16(offset+28);
      requireValue(from+length<=end);
      budget-=size;
      let stream=new Blob([bytes.subarray(from,from+length)]).stream();
      if(method===8){
        try{stream=stream.pipeThrough(new DecompressionStream('deflate-raw'))}
        catch{throw Error('엑셀 읽기를 지원하는 최신 Chrome 또는 Safari에서 열어 주세요.')}
      }
      const reader=stream.getReader(),out=new Uint8Array(size);
      let used=0;
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        if(used+value.length>size){await reader.cancel();throw Error('압축 크기가 잘못된 파일입니다.')}
        out.set(value,used);used+=value.length;
      }
      requireValue(used===size);
      let checksum=-1;
      for(const byte of out){
        checksum^=byte;
        for(let bit=0;bit<8;bit++)checksum=(checksum>>>1)^((checksum&1)?0xedb88320:0);
      }
      requireValue(((~checksum)>>>0)===u32(i+16),'파일이 손상되었습니다. 엑셀에서 다시 저장해 주세요.');
      const source=decoder.decode(out);
      requireValue(!/<!DOCTYPE|<!ENTITY/i.test(source));
      const doc=new DOMParser().parseFromString(source,'application/xml');
      requireValue(!doc.querySelector('parsererror'));
      return doc;
    }
    const all=(el,tag)=>Array.from(el.getElementsByTagNameNS('*',tag));
    const book=await xml('xl/workbook.xml'),rels=await xml('xl/_rels/workbook.xml.rels');
    const sheets=all(book,'sheet').filter(s=>!['hidden','veryHidden'].includes(s.getAttribute('state')));
    requireValue(sheets.length);
    const rich=node=>all(node,'t').map(t=>t.textContent).join('');
    const strings=entries.has('xl/sharedStrings.xml')?all(await xml('xl/sharedStrings.xml'),'si').map(rich):[];
    const cache=new Map();
    async function rows(sheet){
      if(cache.has(sheet))return cache.get(sheet);
      const target=all(rels,'Relationship').find(r=>r.getAttribute('Id')===sheet.getAttribute('r:id')&&!r.hasAttribute('TargetMode'))?.getAttribute('Target');
      requireValue(/^(?:\/xl\/)?worksheets\/sheet\d+\.xml$/.test(target));
      const data=await xml('xl/'+target.replace(/^\/xl\//,''));
      const lines=[];
      let length=0;
      for(const row of all(data,'row')){
        if(['1','true'].includes(row.getAttribute('hidden')))continue;
        const cells=[];
        for(const cell of all(row,'c')){
          const type=cell.getAttribute('t'),v=all(cell,'v')[0]?.textContent;
          const text=trim(type==='s'?strings[v]:type==='inlineStr'?rich(cell):v);
          if(!text)continue;
          length+=text.length;
          if(length>120000||lines.length>=300){lines.push('이후 내용은 엑셀 원본에서 확인하세요.');return lines}
          cells.push(text);
        }
        if(cells.length)lines.push(cells.join(' · '));
      }
      cache.set(sheet,lines);return lines;
    }
    return {sheets,rows};
  }
