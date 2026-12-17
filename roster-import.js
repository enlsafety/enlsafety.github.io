/* Safety-only staff roster import. Read XLSX values locally, never upload the workbook. */
(()=>{
  'use strict';
  const trim=v=>String(v??'').trim();
  function requireValue(ok,message='사원명부 형식의 올바른 .xlsx 파일을 선택해 주세요.'){
    if(!ok)throw new Error(message);
  }

  // Read only workbook metadata, shared strings and the selected worksheet. Never resolve external links.
  async function workbook(file){
    requireValue(/\.xlsx$/i.test(file.name)&&file.size>21&&file.size<=5*1024*1024,'5MB 이하의 .xlsx 파일을 선택해 주세요.');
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
    const sheet=sheets.find(s=>trim(s.getAttribute('name'))==='사원명부')||(sheets.length===1?sheets[0]:null);
    requireValue(sheet,'사원명부 시트를 찾지 못했습니다.');
    const rid=sheet.getAttribute('r:id');
    const rel=all(rels,'Relationship').find(r=>r.getAttribute('Id')===rid);
    const target=rel?.getAttribute('Target')?.replace(/^\/?xl\//,'');
    requireValue(/^worksheets\/sheet\d+\.xml$/.test(target)&&!rel.hasAttribute('TargetMode'));
    const rich=el=>all(el,'t').filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('');
    const strings=entries.has('xl/sharedStrings.xml')?all(await xml('xl/sharedStrings.xml'),'si').map(rich):[];
    const doc=await xml('xl/'+target),rows=[],excluded=[];
    let header;
    for(const line of all(doc,'row')){
      const row=Number(line.getAttribute('r')),values={},computed=new Set();
      for(const cell of all(line,'c')){
        const col=cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
        if(!col)continue;
        if(header&&!Object.values(header).includes(col))continue;
        const type=cell.getAttribute('t'),v=all(cell,'v')[0]?.textContent;
        if(all(cell,'f').length||type==='e')computed.add(col);
        values[col]=trim(type==='inlineStr'?rich(cell):type==='s'?strings[Number(v)]:v);
      }
      if(!header){
        const fields=['이름','법인명','부서명','직급/직책','이메일','전화번호'];
        const names=Object.entries(values).map(([c,v])=>[c,v.replace(/\s/g,'')]);
        if(fields.every(f=>names.filter(([,v])=>v===f).length===1))
          header=Object.fromEntries(fields.map(f=>[f,names.find(([,v])=>v===f)[0]]));
        continue;
      }
      const [name,company,department,title,email,phone]=Object.values(header).map(c=>values[c]||'');
      if(!Object.values(values).some(Boolean)&&!computed.size)continue;
      requireValue(rows.length+excluded.length<1500,'한 번에 최대 1,500행까지 확인할 수 있습니다.');
      const reason=computed.size?'수식·오류 셀 확인':!(/^(01_)?이앤엘$/).test(company)?'다른 법인':
        !/^B\d+_/i.test(department)?'본사·현장 외 부서':
        !/^(?:매니저(?:\(계\)(?:\d{1,2}\/\d{1,2})?)?|일반근로자|과장|소장|현장소장|파트장|서무)$/.test(title)?'직책 확인':'';
      if(reason)excluded.push({row,state:'excluded',name,department,reason});
      else rows.push({row,name,department,company,title,email,phone});
    }
    requireValue(header&&rows.length+excluded.length,'이름·법인명·부서명·직급/직책·이메일·전화번호가 있는 사원명부를 확인해 주세요.');
    return {rows,excluded};
  }
  window.enlRosterImport=(page,u,sites,live,refresh)=>{
    if(u?.role!=='safety'||!live())return;
    const root=document.createElement('section');
    root.className='panel staff-import';
    root.innerHTML=`<h3>사원명부로 일괄 갱신</h3>
      <p>B03_파인힐스는 파인힐스에 배정합니다. 기존 사업장이 없으면 반영할 때 사업장부터 생성합니다.</p>
      <button type="button" data-drop data-attachment-input="staffWorkbook">사원명부(.xlsx)를 여기에 놓거나 눌러서 선택</button>
      <input type="file" id="staffWorkbook" hidden accept=".xlsx">
      <p>용평·버치힐은 공동 명단에 등록한 뒤 해당 현장의 정보 수정에서 소속을 확정합니다. 알펜시아는 한 명단으로 관리합니다.</p>
      <p>소장·파트장·서무는 현장관리자, 매니저·과장은 일반근로자로 등록하고 소속·휴대폰을 갱신합니다. 기존 관리자 직책은 유지합니다. 새 계정의 초기 비밀번호는 휴대폰 끝 4자리입니다. 기존 비밀번호와 고용형태는 유지하며, 명부에 없는 사람은 퇴사 처리하지 않습니다.</p>
      <div role="status" data-status></div>
      <div data-preview hidden>
        <div class="staff-bar"><strong data-summary></strong><select aria-label="반영 구분" data-filter></select></div>
        <p data-sites hidden></p><div data-lines></div>
        <p data-note></p>
        <div class="staff-bar"><button type="button" data-clear>닫기</button><button type="button" data-apply></button></div>
      </div>`;
    page.firstElementChild.after(root);
    const q=s=>root.querySelector(s),drop=q('[data-drop]'),input=q('input'),status=q('[data-status]'),
      preview=q('[data-preview]'),apply=q('[data-apply]'),filter=q('[data-filter]'),lines=q('[data-lines]');
    const labels={check:'확인 필요',update:'수정',create:'신규',same:'동일',excluded:'대상 외'};
    const siteNames=new Map(sites.map(s=>[s.site_id,s.site_name]));
    siteNames.set('shared','용평·버치힐 (소속 미정)');
    siteNames.set('s15','알펜시아');siteNames.set('s16','알펜시아');
    let newSites=[],fileName='',data=null,token='',items=[],busy=false,done=false;
    function lock(value){
      busy=value;
      root.setAttribute('aria-busy',String(value));
      for(const el of root.querySelectorAll('button,select,input'))el.disabled=value;
    }
    const request=(mode,rows,token)=>window.enlAuthApi({action:'personnel_import',actor:window.enlCurrentActor(),rows,mode,token},45000);
    function reset(){
      data=null;items=[];done=false;token=fileName='';
      lines.replaceChildren();preview.hidden=true;status.textContent='';
    }
    function draw(){
      lines.replaceChildren();
      const fragment=document.createDocumentFragment();
      for(const item of items){
        if(filter.value&&filter.value!==item.state)continue;
        const el=document.createElement('div');
        el.className='staff-line';el.dataset.state=item.state;
        function cell(str){const c=document.createElement('span');c.textContent=str;el.append(c);return c}
        cell(item.row+'행 · '+(item.name||'이름 없음'));
        cell((item.newSite?'[신규 사업장] ':'')+(item.siteName||siteNames.get(item.site)||item.department.replace(/^B\d+_/i,''))+(item.jobTitle?' · '+item.jobTitle:''));
        cell(item.phone?window.enlPersonnelUI.formatPhone(item.phone):'—');
        cell((done&&item.state==='create'?'신규 등록 완료':done&&item.state==='update'?item.reason+' 반영 완료':item.reason)+(item.warning?' · '+item.warning:''));
        fragment.append(el);
      }
      lines.append(fragment);lines.scrollTop=0;
    }
    function summary(){
      filter.replaceChildren(new Option('전체 '+items.length+'명',''));
      const n={};
      for(const key of Object.keys(labels)){
        n[key]=items.filter(i=>i.state===key).length;
        if(n[key])filter.add(new Option(labels[key]+' '+n[key]+'명',key));
      }
      q('[data-summary]').textContent='신규 '+n.create+'명 · 수정 '+n.update+'명 · 동일 '+n.same+'명 · 보류 '+n.check+'명 · 대상 외 '+n.excluded+'명';
      const count=n.create+n.update;
      apply.textContent=count+'명 반영';apply.disabled=!count;apply.hidden=done;
      const siteInfo=q('[data-sites]');
      siteInfo.hidden=!newSites.length;
      siteInfo.textContent=(done?'생성 완료 ':'신규 사업장 ')+newSites.length+'곳 · '+newSites.map(s=>s.site_name).join(', ')+(done?'':' · 사업장명과 소속을 확인해 주세요.');
      const duplicates=items.filter(i=>i.warning?.includes('별도 계정')).length;
      const warnings=items.filter(i=>i.warning==='회사 이메일 미반영'&&['create','update'].includes(i.state)).length;
      q('[data-note]').textContent=done?'갱신이 끝났습니다. 보류·대상 외 행은 변경하지 않았습니다.':
        '신규·수정만 반영합니다. 사업장 이동 시 이전 사업장 접근이 종료되고 대표 연락처는 안전관리카드에도 반영됩니다. 필터로 숨긴 행도 포함됩니다.'+
        (duplicates?' 같은 번호를 사용하는 '+duplicates+'명은 별도 계정으로 등록합니다.':'')+
        (warnings?' 회사 이메일 형식이 맞지 않는 '+warnings+'명은 이메일을 제외합니다.':'')+
        (items.some(i=>i.site==='shared')?' 용평·버치힐 공동 명단은 소속 확정 후 로그인이 가능합니다.':'');
      preview.hidden=false;
      draw();
    }
    async function inspect(){
      token='';status.textContent='기존 근무자와 대조 중입니다.';
      const res=data.rows.length?await request('preview',data.rows):{result:[]};
      if(!live())return;
      const byRow=new Map(data.rows.map(r=>[r.row,r]));
      const order=Object.keys(labels);
      items=res.result.map(info=>{
        const source=byRow.get(info.row);
        return {...source,...info};
      }).concat(data.excluded).sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state)||a.row-b.row);
      token=res.token;newSites=res.newSites||[];
      lock(false);status.textContent=fileName+' · 반영 전 미리보기';
      summary();
    }
    async function load(files){
      if(busy||!live()||!files?.length)return;
      reset();lock(true);
      try{
        requireValue(files.length===1,'한 번에 한 파일만 올려 주세요.');
        fileName=files[0].name;status.textContent='파일을 확인하고 있습니다.';
        data=await workbook(files[0]);
        if(live())await inspect();
      }catch(e){
        lock(false);status.textContent=/[가-힣]/.test(e.message)?e.message:'명부를 확인하지 못했습니다. 파일 형식과 연결 상태를 확인해 주세요.';
      }
    }
    drop.onclick=()=>input.click();
    input.onchange=()=>{load(Array.from(input.files));input.value=''};
    filter.onchange=draw;
    q('[data-clear]').onclick=reset;
    apply.onclick=async()=>{
      if(busy||done||!live()||!data)return;
      lock(true);
      try{
        if(!token){await inspect();return}
        status.textContent='근무자 명단을 반영하고 있습니다.';
        const end=window.ENLProcessing?.begin();
        let res;
        try{res=await request('apply',data.rows,token)}
        finally{end?.()}
        done=true;token='';
        if(!live())return;
        lock(false);summary();
        status.textContent='반영 완료 · 신규 '+res.created+'명 · 수정 '+res.updated+'명'+(res.shared?' · 공동 명단 '+res.shared+'명 포함':'');
        refresh(res.newSites||[]);
      }catch(e){
        if(done||!live())return;
        token='';lock(false);apply.textContent='명단 다시 확인';
        status.textContent=e.message==='roster_changed'?'명단이 변경되어 반영을 중단했습니다. 다시 확인해 주세요.':'반영 결과를 확인하지 못했습니다. 다시 확인한 뒤 진행해 주세요.';
      }
    };
  };
})();
