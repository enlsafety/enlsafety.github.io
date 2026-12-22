(() => {
  'use strict';
  // Site-scoped risk assessment workspaces.
  const roles=['field','safety','manager','executive'];
  const sortKo=new Intl.Collator('ko-KR',{numeric:true,sensitivity:'base'});
  const $=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text!==undefined&&text!==null)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const button=(text,run,cls)=>{
    const node=$('button',text,cls);node.type='button';node.onclick=run;return node;
  };
  // Keep the six existing API fields and the original eight printed sections.
  const regulation=[
    ["purpose","1. 목적·적용",[
      "목적 | 이앤엘 본사와 전 사업장의 모든 작업에서 유해·위험요인을 찾아 개선하고 사망·부상·질병을 예방한다.",
      "개별 평가 | 각각 평가하는 경우 도급인은 도급 작업에 대한 수급인의 평가 결과를 검토하고 소관 사항을 개선한다.",
      "공동 평가 | 도급인과 수급인, 양측의 해당 작업 근로자가 모두 참여한다. 개별·공동 평가 모두 혼재 작업의 위험과 조치 주체를 서로 확인한다."
    ].join("\n")],
    ["roles","2. 역할과 책임",[
      "대표이사 | 전사 평가를 총괄하고 인력과 예산을 지원하며 공통규정의 제정·개정을 승인한다.",
      "사업장 총괄 | 사업주는 사업장별로 실질적인 총괄관리자를 지정한다. 총괄관리자는 해당 사업장의 위험성평가 실시와 개선대책 이행을 총괄한다.",
      "안전관리자 | 본사 공통규정을 관리하고 평가 수행자를 교육한다. 기술적 사항은 사업장 총괄자를 보좌하고 관리감독자에게 지도·조언하며 개선 이행을 점검한다.",
      "현장소장 | 공통규정의 현장 적용을 확인하고 개선 진행 상황을 점검한다.",
      "관리감독자 | 작업자와 위험요인을 찾고 개선대책을 이행한다. 기계·기구·설비 평가에는 해당 분야의 전문 지식을 갖춘 사람을 참여시킨다.",
      "현장 담당자 | 사전 공지, 자료 수집, 결과 공유 및 기록을 맡는다.",
      "작업자 | 작업 중 확인한 위험요인과 개선 의견을 제시하고 개선 효과를 확인한다."
    ].join("\n")],
    ["scope","3. 평가대상",[
      "전체 작업 | 일상·비정기·비상 작업에서 노출되거나 노출이 합리적으로 예상되는 모든 위험요인과 아차사고·재해 원인을 평가한다.",
      "코스·조경 | 타구, 예초기 비산물, 전기톱 베임, 경사면 장비 전도, 폭염과 농약 노출을 살핀다.",
      "기타 작업 | 관수·정비 시 잔압과 불시 가동, 물류 현장의 지게차 충돌과 랙 붕괴, 연구실의 화학물질 노출과 사무실의 반복동작 등을 확인한다."
    ].join("\n")],
    ["when","4. 실시시기",[
      "최초평가 | 사업장별 첫 작업을 시작하기 전에 전체 작업을 대상으로 실시한다.",
      "정기평가 | 최초평가를 실시한 다음 연도부터 매년 1회 이상 실시한다. 이앤엘은 11~12월에 전체 작업을 재검토하고 설비 성능 저하, 안전보건 지식·경험의 변화와 기존 대책의 효과를 확인한다.",
      "수시평가 | 시설·장비·약제·작업방법 변경이나 정비 등으로 미처 파악하지 못한 위험이 생길 우려가 있거나 산업재해·중대산업사고가 발생하면 관련 작업 시작·재개 전에 추가 위험과 사고 원인에 대해 실시한다.",
      "중대재해 | 재해 원인에 대해 수시평가를 하고 근로자와 함께 해당 사업장 전체 위험요인에 대한 기존 평가 결과가 여전히 유효한지 다시 확인한다."
    ].join("\n")],
    ["process","5. 실시절차",[
      "① 사전 준비 | 작업 순서와 장비 설명서, 물질안전보건자료 등을 확인하고 평가 기준을 정한다.",
      "② 위험 파악 | 해당 작업자와 현장을 돌며 작업별 유해·위험요인과 현재 안전조치를 확인한다.",
      "③ 위험 결정 | 각 위험요인에 대해 제6항의 기준으로 위험 수준과 허용 여부를 결정한다.",
      "④ 대책 이행 | 제거·대체, 방호장치 등 공학적 조치, 작업절차 변경 등 관리적 조치, 보호구 사용 순으로 검토하고 대책별 담당자와 기한을 정해 실행한다.",
      "⑤ 효과 확인 | 작업자와 개선 후 위험 수준을 다시 평가하고 결과를 근로자에게 공유한다."
    ].join("\n")],
    ["level","6. 평가방법",[
      "판단 기준 | 현재의 안전보건조치, 사고 발생 가능성과 피해 정도를 고려해 3단계로 판단한다. 법정 조치를 갖추고 ‘하’에 해당하는 경우에만 위험을 허용한다.",
      "상 · 불허 | 사망·중대재해 우려가 있거나 안전조치가 미흡하면 즉시 개선한다.",
      "중 · 불허 | 휴업재해 우려가 있거나 일부 개선이 필요하면 대책을 수립하고 이행한다.",
      "하 · 허용 | 안전보건조치가 적정하고 경미한 피해만 예상되면 현재 조치를 유지·점검한다.",
      "급박한 위험 | 즉시 작업을 중지하고 근로자를 대피시킨 후 안전을 확보한다."
    ].join("\n")],
    ["people","7. 근로자 참여·결과 공유",[
      "사전 공지 | 평가 전에 해당 사업장 근로자에게 일정과 방법을 게시하거나 통합앱으로 알린다.",
      "근로자 참여 | 해당 작업에 실제 종사하는 근로자를 현장 순회점검에 참여시킨다. 위험요인 파악, 위험성 결정, 대책 수립 및 이행 후 허용 수준 확인까지 함께한다.",
      "참여 예외 | 사업장 특성이나 근로 형태 등 특별한 사정으로 해당 작업자를 단 한 명도 순회점검에 직접 참여시킬 수 없는 경우에만 면담·설문 등으로 참여시키고 사유와 방법을 기록한다.",
      "근로자대표 | 참여를 요구하면 일정·범위·방법을 협의하여 참여시킨다. 제시된 의견과 반영 결과를 기록한다."
    ].join("\n")],
    ["share","결과 공유",[
      "결과 공유 | 평가 후 해당 사업장 전 근로자에게 위험요인, 위험성 수준, 개선대책과 이행 결과를 게시·교육 등으로 알린다.",
      "작업 전 확인 | 신규 채용이나 작업 변경 등으로 결과를 전달받지 못한 근로자에게는 작업 전에 알린다. 중대재해 위험은 작업 전 안전점검회의(TBM)에서 반복 안내한다."
    ].join("\n")],
    ["archive","8. 점검·기록 보존",[
      "추가 개선 | 현장소장은 개선이 지연되면 임시조치를 하고 잔여 위험과 새 위험을 확인해 ‘하’가 될 때까지 추가 대책을 수립·이행한다.",
      "통합앱 기록 | 평가일, 대책 수립일, 담당자, 참여 근로자와 근로자대표, 위험요인, 등급, 대책, 이행 결과와 공유 증빙을 기록한다.",
      "보존·관리 | 평가별 개선대책 수립을 마친 다음 날부터 3년 이상 보존한다. 법령이나 작업이 변경되면 규정을 재검토한다."
    ].join("\n")]
  ];
  const methodKeys=['purpose','scope','process','level'];
  const labelFor=k=>regulation.find(row=>row[0]===k)[1];
  // Keep the document dates inside the signed body. Approval and signature
  // timestamps are separate audit events. Older six-field records have no header.
  const launchDate='2027-01-01';
  const launchHeader='제정일 '+launchDate+' · 개정일 '+launchDate+'\n\n';
  function encodeRules(values,initial){
    const {roles,when,people,share,archive}=values;
    const method=methodKeys.map(k=>labelFor(k)+'\n'+values[k]).join('\n\n');
    return {method:initial?launchHeader+method:method,roles,when,people,share,archive};
  }
  function decodeRules(body){
    let rest=body?.method||'';
    if(rest.startsWith(launchHeader))rest=rest.slice(launchHeader.length);
    const values={...body};
    for(const [i,key] of methodKeys.entries()){
      const start=labelFor(key)+'\n';
      if(!rest.startsWith(start))return null;
      const next=methodKeys[i+1];
      const end=next?rest.indexOf('\n\n'+labelFor(next)+'\n'):rest.length;
      if(end<start.length)return null;
      values[key]=rest.slice(start.length,end);
      rest=rest.slice(end+2);
    }
    return values;
  }
  // Reuse the original A4 title and legal footer on both sheets.
  // Only the first sheet has approval cells. Body rows expand with the text.
  const pageWidth=595.304,pageHeight=841.89;
  const sheetKeys=[['purpose','roles','scope','when'],['process','level','people','share','archive']];
  const slots={author:[99.64,157.63,206.93],chief:[251.11,316.49,365.78],approval:[415.07,489.23,537.6]};
  const slotNames={author:'작성자',chief:'현장소장 확인',approval:'사장 승인'};
  const shortDay=d=>d?new Date(d).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}):'';
  const ruleDefaults=()=>Object.fromEntries(regulation.map(([k,,v])=>[k,v]));
  function layer(tag,attrs){
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    return n;
  }
  function position(node,x,y,w,h){
    Object.assign(node.style,{left:x/pageWidth*100+'%',top:y/pageHeight*100+'%',width:w/pageWidth*100+'%',height:h/pageHeight*100+'%'});
  }
  function makeRulePages(values,meta,onChange){
    const inputs=new Map(),overflow=new Map(),images=[];
    const measure=document.createElement('canvas').getContext('2d');
    const family='"Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR",sans-serif';
    const width=(text,size)=>{measure.font=(size*10)+'px '+family;return measure.measureText(text).width/10};
    // The preview, the document and its print copy use the same SVG geometry.
    function drawMark(g,role,mark){
      const [left,mid,right]=slots[role];
      const label=(text,x,y,max,size)=>{
        const t=layer('text',{x,y,'text-anchor':'middle','font-size':Math.min(size,size*max/Math.max(1,width(text,size)))});
        t.textContent=text;g.append(t);
      };
      g.replaceChildren();
      if(mark){
        label(mark.role,(left+mid)/2,112.7,mid-left-4,6.8);
        label(mark.name,(left+mid)/2,129,mid-left-4,8.3);
      }
      const lines=mark?.ink;
      if(!lines?.length){
        label(mark?.kind||'(서명 / 인)',(mid+right)/2,124.2,right-mid-4,mark?.kind?7.4:9.1);
        return;
      }
      let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
      for(const line of lines)for(let i=0;i<line.length;i+=2){
        x=Math.min(x,line[i]);r=Math.max(r,line[i]);y=Math.min(y,line[i+1]);b=Math.max(b,line[i+1]);
      }
      if(!Number.isFinite(x+y+r+b))return;
      const scale=Math.min((right-mid-6)/(r-x+10),26/(b-y+10));
      const art=layer('g',{transform:'translate('+((mid+right)/2)+' 120.34) scale('+scale+') translate('+(-(x+r)/2)+' '+(-(y+b)/2)+')'});
      // Font contours are solid shapes. Freehand input is a series of strokes.
      const paint=window.ENLSignature?.isOutline?.(lines)?{fill:'#0c1136',stroke:'none'}:
        {fill:'none',stroke:'#122e53','stroke-width':Math.max(4,0.85/scale),'stroke-linejoin':'round','stroke-linecap':'round'};
      for(const line of lines)art.append(layer('polyline',{points:line.join(' '),...paint}));
      g.append(art);
    }
    const pages=sheetKeys.map((keys,index)=>{
      const page=$('div',null,'org-paper rf-rule-page'),img=$('img'),svg=layer('svg',{viewBox:'0 0 '+pageWidth+' '+pageHeight,'font-family':family});
      page.setAttribute('role','group');page.setAttribute('aria-label','위험성평가 실시규정 '+(index+1)+'쪽');
      img.alt='위험성평가 실시규정 원본 서식';img.src='risk-rule-2027.svg';
      page.append(img,svg);images.push(img);
      const top=index?101:159,end=763.96;
      function write(parent,text,x,y,size,attrs={}){
        const t=layer('text',{x,y,'font-size':size,...attrs});t.textContent=text;parent.append(t);return t;
      }
      function label(text,x,y,max,size=8,parent=svg){
        return write(parent,text,x,y,Math.min(size,size*max/Math.max(1,width(text,size))),{'text-anchor':'middle'});
      }
      // Keep the supplied artwork intact and replace only its variable area.
      const cover=index?79.16:137.28;
      svg.append(layer('rect',{x:49,y:cover,width:490,height:end-cover,fill:'white'}));
      label((index?(meta.site||'이앤엘 전 사업장')+'    |    ':'')+meta.stamp,294,top-8,480,8.5).setAttribute('class','rf-stamp');
      label((index+1)+'  /  '+sheetKeys.length,294,802,100,9).setAttribute('class','rf-stamp');
      if(!index){
        label(meta.site||'이앤엘 전 사업장',153.28,94.9,102,9.1);
        label(meta.first||'',308.45,94.9,108);label(meta.updated||'',476.33,94.9,115);
        for(const role of Object.keys(slots)){
          const g=layer('g',{'data-mark':role});svg.append(g);drawMark(g,role,meta[role]);
        }
      }
      const body=layer('g',{});svg.append(body);
      // A short label before " | " occupies the left column. Free text still
      // works, including previously submitted versions without labels.
      function wrap(raw,size){
        const split=raw.indexOf(' | '),tag=split>0&&split<=12?raw.slice(0,split):'';
        const x=tag?136:60,lines=[];
        let rest=tag?raw.slice(split+3):raw;
        while(width(rest,size)>526-x){
          let low=1,high=rest.length;
          while(high-low>1){
            const mid=Math.floor((low+high)/2);
            if(width(rest.slice(0,mid),size)<=526-x)low=mid;else high=mid;
          }
          const space=rest.lastIndexOf(' ',low);
          const cut=space>low*.68?space:low;
          lines.push(rest.slice(0,cut));rest=rest.slice(cut).trimStart();
        }
        lines.push(rest);return {tag,x,lines};
      }
      function render(changed){
        const heading=23,available=end-top-4*heading;
        let size=10.75,blocks,count,rows,leading,gap;
        for(;;){
          blocks=keys.map(key=>({key,items:(values[key]||'').split('\n').map(raw=>wrap(raw,size))}));
          count=blocks.reduce((n,b)=>n+b.items.length,0);
          rows=blocks.reduce((n,b)=>n+b.items.reduce((t,item)=>t+item.lines.length,0),0);
          leading=Math.min(size*1.55,(available-4*(count+4))/rows);
          if(leading>=size*1.36||size<=(changed?9.5:7))break;
          size-=.25;
        }
        if(leading<size*1.36&&changed){
          overflow.set(index,changed);
          page.classList.add('rf-overflow');
          return;
        }
        page.classList.remove('rf-overflow');overflow.delete(index);
        gap=(available-leading*rows)/(count+4);
        body.replaceChildren();let y=top;

        for(const {key,items} of blocks){
          if(key!=='share'){
            body.append(layer('rect',{x:50.35,y,width:487.25,height:heading,fill:'#d9eaf7',stroke:'#181818','stroke-width':.62}));
            write(body,labelFor(key),58,y+15.7,12,{'font-weight':700,fill:'#1f4e78'});
            y+=heading;
          }
          const start=y,g=layer('g',{'data-rule-text':key,'aria-label':labelFor(key)});body.append(g);
          y+=key==='share'?gap/2:gap;
          for(const {tag,x,lines} of items){
            const baseline=y+leading/2+size*.35;
            if(tag)write(g,tag,60,baseline,Math.min(size,size*65/width(tag,size)),{fill:'#1f4e78','font-weight':700});
            lines.forEach((line,i)=>write(g,line,x,baseline+i*leading,size,{fill:'#1f1f1f','xml:space':'preserve'}));
            y+=leading*lines.length+gap;
          }
          if(key==='people')y-=gap/2;
          if(onChange)position(inputs.get(key),51,start+.45,486,y-start-.9);
        }
        body.append(layer('rect',{x:50.35,y:top,width:487.25,height:end-top,fill:'none',stroke:'#181818','stroke-width':.62}));
      }
      if(onChange)for(const key of keys){
        const area=$('textarea',null,'rf-rule-input');area.setAttribute('aria-label',labelFor(key));area.dataset.ruleField=key;area.value=values[key];
        area.spellcheck=false;area.maxLength=4000;
        area.oninput=()=>{values[key]=area.value;render(key);onChange()};
        page.append(area);inputs.set(key,area);
      }
      render();
      return page;
    });
    return {pages,images,inputs,overflow,drawMark};
  }
  const ruleTitles={author:'안전관리자',chief:'현장확인',approval:'사장'};
  function ruleSignature(parent,sheet,toolbar,meta,role,consent){
    const page=sheet.pages[0],original=page.querySelector('svg'),cell=original.querySelector('[data-mark="'+role+'"]');
    const [,mid,right]=slots[role],left={author:50.35,chief:206.93,approval:365.78}[role];
    const caption=slotNames[role],name=meta.signer;
    const mark=ink=>({name,role:ruleTitles[role],ink});
    let applied=null,dialog=null;
    const open=button('서명',edit,'rf-sign-cell');
    position(open,mid+.65,104.4,right-mid-1.3,31.9);page.append(open);
    const top=button('',edit,'rf-sign-open'),bottom=button('',edit,'rf-sign-open');
    const line=$('div',null,'rf-sign-actions'),state=$('span');
    state.setAttribute('role','status');
    const remove=button('서명 삭제',()=>{set(null);meta.dirty?.()});
    for(const btn of [open,top,bottom])btn.setAttribute('aria-haspopup','dialog');
    toolbar.insertBefore(top,toolbar.querySelector('button'));
    line.append(bottom,remove,state);parent.append(line);
    function set(value){
      applied=value;
      sheet.drawMark(cell,role,value?mark(value.ink):meta[role]);
      open.classList.toggle('has-ink',!!value);
      open.textContent=value?'':'서명';
      open.setAttribute('aria-label',caption+(value?' 서명 수정':' 서명란'));
      top.textContent=bottom.textContent=caption+(value?' 서명 수정':' 전자서명');
      remove.hidden=!value;
      state.textContent=value?'서명 적용됨 · 아직 제출되지 않았습니다.':'';
    }
    set(role==='author'&&meta.savedProof?.ink?meta.savedProof:null);
    function edit(){
      if(dialog?.open)return;
      // Stage a private copy. Only Apply can replace the signed payload.
      const ink=applied?applied.ink.map(points=>points.slice()):[];
      const d=dialog=$('dialog',null,'rf-sign-entry'),head=$('div',null,'rf-sign-head');
      d.setAttribute('aria-label',caption+' 전자서명');
      const close=()=>{d.close();d.remove();dialog=null};
      const cancel=button('취소',close),apply=button('서명 적용',commit,'org-primary');
      const title=$('h3',caption+' 전자서명');
      head.append(title,$('span',name));
      const preview=$('div',null,'rf-sign-preview'),hint=$('div',null,'rf-sign-caption');
      hint.append($('strong','결재란 미리보기'),$('span','1쪽 · '+meta.site));
      // Reuse the exact title and cell positions of the original A4 artwork.
      const svg=layer('svg',{'font-family':original.getAttribute('font-family'),role:'img','aria-label':caption+' 결재란 미리보기'});
      svg.append(layer('image',{href:sheet.images[0].getAttribute('src'),width:pageWidth,height:pageHeight}));
      for(const item of original.querySelectorAll(':scope > text:not(.rf-stamp), :scope > [data-mark]'))svg.append(item.cloneNode(true));
      const target=svg.querySelector('[data-mark="'+role+'"]');
      const shade=layer('g',{fill:'#22272f','fill-opacity':.48});
      if(left>51)shade.append(layer('rect',{x:50.35,y:103.6,width:left-50.35,height:33.5}));
      if(right<537)shade.append(layer('rect',{x:right,y:103.6,width:537.6-right,height:33.5}));
      svg.append(shade,layer('rect',{x:mid+.55,y:104.25,width:right-mid-1.1,height:32.2,fill:'none',stroke:'#0874c5','stroke-width':1.15}));
      const fit=()=>{
        const compact=preview.clientWidth<535;
        svg.setAttribute('viewBox',compact?[left-.5,102.9,right-left+1,34.9].join(' '):'49.6 53 488.8 84.8');
      };
      preview.append(hint,svg);
      const note=$('p',null,'rf-sign-error'),terms=$('label',null,'rf-rule-consent'),agree=$('input');
      note.setAttribute('role','alert');
      agree.type='checkbox';agree.checked=!!applied;
      terms.append(agree,$('span',consent));agree.onchange=()=>{note.textContent=''};
      const paint=()=>sheet.drawMark(target,role,mark(ink));
      const pad=rulePad(ink,()=>{note.textContent='';paint()},caption,name);
      // The shared pen mutates the current stroke in place between pointer events.
      const canvas=pad.querySelector('canvas.enl-pen-canvas');
      let frame=0;
      canvas.addEventListener('pointermove',e=>{
        if(!canvas.hasPointerCapture(e.pointerId)||frame)return;
        frame=requestAnimationFrame(()=>{frame=0;paint()});
      });
      canvas.addEventListener('pointerup',paint);
      const actions=$('div',null,'rf-sign-buttons');
      actions.append(cancel,apply);
      d.append(head,preview,pad,terms,note,actions);parent.append(d);
      if(!applied||applied.signatureStyle){
        pad.querySelector('.enl-pen-tabs button:last-child').click();
        if(applied)pad.choice.selectStyle(applied.signatureStyle);
        if(!pad.querySelector('[data-style]'))pad.querySelector('.enl-pen-tabs button').click();
      }
      pad.querySelector('.enl-pen-tabs [aria-pressed=true]').autofocus=true;
      const observer=new ResizeObserver(fit);
      d.oncancel=e=>{e.preventDefault();close()};
      d.onclose=()=>{observer.disconnect();cancelAnimationFrame(frame)};
      d.showModal();fit();observer.observe(preview);paint();
      function commit(){
        if(!window.ENLSignature.validInk(ink)){note.textContent='이름 서명을 선택하거나 직접 서명해 주세요.';return}
        if(!agree.checked){note.textContent='전자서명 동의 내용을 확인해 주세요.';agree.focus();return}
        set({consent,ink,signatureStyle:pad.choice.style});meta.dirty?.();close();
      }
    }
    return {
      signed(){
        if(!applied&&role!=='author'){edit();return null}
        return applied||{};
      },
      forPrint(){return applied?{...meta,[role]:mark(applied.ink),stamp:meta.stamp+' · 서명 미제출'}:meta},
      reset(){
        if(dialog?.open)dialog.close();
        dialog?.remove();dialog=null;
        if(!applied)return false;
        set(null);return true;
      }
    };
  }
  function ruleSheet(parent,values,meta,onChange,role,consent){
    const toolbar=$('div',null,'rf-page-tools'),preview=$('div',null,'org-preview rf-rule-preview');
    let signature;
    const warning=$('div',null,'rf-page-warning');
    const sheet=makeRulePages(values,meta,onChange?()=>{
      warning.textContent=overflowMessage();
      if(signature?.reset()&&!warning.textContent)warning.textContent='본문이 변경되어 작성자 서명을 지웠습니다. 수정 후 다시 서명해 주세요.';
      onChange();
    }:null);
    function overflowMessage(){
      if(!sheet.overflow.size)return '';
      const [index,key]=sheet.overflow.entries().next().value;
      return (index+1)+'쪽 분량을 초과했습니다. '+labelFor(key)+' 내용을 줄여 주세요.';
    }
    warning.setAttribute('role','alert');
    const zoom=button('확대',()=>{
      const large=preview.classList.toggle('org-zoomed');
      zoom.textContent=large?'너비 맞춤':'확대';zoom.setAttribute('aria-pressed',String(large));
    },'org-zoom');zoom.setAttribute('aria-pressed','false');
    const validate=()=>{
      if(!sheet.overflow.size)return true;
      warning.textContent=overflowMessage();
      sheet.inputs.get(sheet.overflow.values().next().value)?.focus();warning.scrollIntoView({block:'nearest'});return false;
    };
    const print=button(onChange?'개정안 인쇄 / PDF':'실시규정 인쇄 / PDF',async()=>{
      if(!validate())return;
      const root=$('div'),style=$('style','@page {size:A4 portrait;margin:0}');
      root.id='risk-print-page';root.className='rf-regulation';
      const copy=makeRulePages(values,signature?.forPrint()||meta);
      try{await Promise.all(copy.images.map(img=>img.decode()))}catch{warning.textContent='원본 양식을 불러오지 못했습니다. 다시 시도해 주세요.';return}
      if(!parent.isConnected)return;
      root.append(...copy.pages);document.getElementById(root.id)?.remove();document.body.append(root);document.head.append(style);
      const cleanup=()=>{style.remove();root.remove()};
      window.addEventListener('afterprint',cleanup,{once:true});
      try{window.print()}catch(e){cleanup();throw e}
    });
    toolbar.append($('span',onChange?'총 2쪽 · 본문을 눌러 수정하세요. ‘항목명 | 내용’ 형식으로 입력하면 두 칸으로 정렬됩니다.':meta.stamp),zoom,print);
    for(const img of sheet.images)img.onerror=()=>{warning.textContent='양식을 불러오지 못했습니다. 연결을 확인하고 다시 열어 주세요.'};
    preview.append(...sheet.pages);parent.append(toolbar,warning,preview);
    if(role)signature=ruleSignature(parent,sheet,toolbar,meta,role,consent);
    return {validate,inputs:sheet.inputs,signed:signature?.signed,toolbar};
  }
  function ruleEditor(wrap,last,status,dirty,act,consent,documentMeta,draft){
    const editor=$('div',null,'rf-reg-editor');
    wrap.append(editor);
    let token=draft?.token||null;
    function fill(values,restored=null){
      const note=$('div',null,'rf-save-note');
      note.setAttribute('role','status');
      const request=button('사장님께 전자서명 요청',()=>{
        if(!request.disabled&&token)act(['submit','사장님께 저장한 실시규정 전자서명을 요청'],{draftToken:token});
      },'org-primary');
      function saved(at,signed){
        request.disabled=!signed;
        note.textContent=at?koreaTime(at)+' 저장 완료 · '+(signed?'작성자 서명 포함 · 요청 전':'작성자 서명 후 다시 저장하세요.'):'서명을 적용하고 실시규정을 저장하면 사장님께 요청할 수 있습니다.';
      }
      function onChange(){
        dirty();request.disabled=true;
        note.textContent='저장하지 않은 변경사항이 있습니다. 서명과 본문을 확인하고 저장하세요.';
      }
      saved(restored?.saved_at,!!restored?.author_proof?.ink);
      editor.replaceChildren();
      const legacy=!values;
      const v=values||{...(restored||last).body};
      const inputs=new Map();
      let form;
      if(legacy){
        for(const [key,title] of Object.entries(window.enlRiskFlow.rules)){
          const label=$('label',title),area=$('textarea');area.value=v[key];area.maxLength=4000;
          area.oninput=()=>{v[key]=area.value;onChange()};label.append(area);editor.append(label);inputs.set(key,area);
        }
      }else{
        form=ruleSheet(editor,v,{...documentMeta,savedProof:restored?.author_proof,stamp:'2027. 1. 1. 기준 개정안  |  현장 배포 후 적용',dirty:onChange},onChange,'author',consent);
        for(const item of form.inputs)inputs.set(...item);
      }
      const load=button('2027년 개정안 불러오기',()=>{
        if(!confirm('현재 입력 내용이 2027년 공통 개정안으로 바뀝니다. 불러올까요?'))return;
        fill(ruleDefaults());onChange();
      });
      const save=button('실시규정 저장',async()=>{
        if(form&&!form.validate())return;
        const missing=[...inputs.values()].find(x=>!x.value.trim());
        if(missing){status.textContent='비어 있는 항목을 작성해 주세요.';missing.focus();return}
        const values=Object.fromEntries([...inputs].map(([k,v])=>[k,v.value.trim()]));
        const body=legacy?values:encodeRules(values,documentMeta.initial);
        if(Object.values(body).some(v=>v.length>4000)||(!legacy&&methodKeys.some(k=>decodeRules(body)?.[k]!==values[k]))){
          status.textContent='항목 제목이 중복되거나 입력 가능한 분량을 초과했습니다.';status.scrollIntoView({block:'center'});return;
        }
        const proof=form?form.signed():{};
        const result=await act(['save'],{draftToken:token,body,...proof});
        if(result?.token){
          token=result.token;saved(result.saved_at,!!proof.ink);
        }
      },'rf-save-draft');
      const bar=$('div',null,'rf-rule-steps');
      bar.append(note,save,request);editor.append(bar,load);
    }
    fill(draft?decodeRules(draft.body):last?decodeRules(last.body):ruleDefaults(),draft);
  }
  const commonSite={site_name:'본사 공통',site_id:null,common:true};
  const koreaTime=value=>new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
  function rulePad(ink,change,caption='현장소장',name){
    if(!change){
      const canvas=window.enlPen.preview(ink);
      canvas.className='rf-rule-ink readonly';canvas.removeAttribute('aria-hidden');canvas.setAttribute('aria-label',caption+' 전자서명');return canvas;
    }
    const zone=$('div',null,'rf-rule-pad');
    zone.choice=window.enlPen.pad(zone,name,ink,change,caption);
    return zone;
  }
  function collectRuleSignature(box,site,r,consent,change,act,name){
    const ink=[],agree=$('input'),terms=$('label',null,'rf-rule-consent'),help=$('p');
    agree.type='checkbox';agree.onchange=change;terms.append(agree,$('span',consent));
    const detail=$('textarea');detail.placeholder='현장 적용 방법이나 의견이 있다면 입력하세요 (선택)';detail.maxLength=1000;detail.oninput=change;
    box.append($('h4',site.site_name+' · 제'+r.revision+'판 전자서명'),detail,terms,rulePad(ink,change,'현장소장',name),help,
      button('현장소장 전자서명 제출',()=>{
        if(!agree.checked){help.textContent='내용을 읽고 전자서명에 동의해 주세요.';agree.focus();return}
        if(!window.ENLSignature.validInk(ink)){help.textContent='직접 서명하거나 이름 서명 하나를 선택해 주세요.';return}
        act(['ack',site.site_name+' 실시규정 제'+r.revision+'판에 전자서명'],{
          revision:r.revision,documentHash:r.document_hash,consent,ink,signatureStyle:box.querySelector('.rf-rule-pad').choice.style,detail:detail.value.trim()||'실시규정 확인'
        });
      },'org-primary'));
  }
  function showRuleStatus(wrap,rows,active,admin,act,refresh,inspect){
    const box=$('details',null,'rf-box rf-rule-status'),signed=rows.filter(r=>r.confirmed_at).length;
    const names={folder:'평가 폴더 확인',missing:'현장소장 미등록',multiple:'소장 중복 등록',account:'계정 확인',phone:'휴대폰 번호 확인',
      queued:'발송 대기',sending:'발송 중',accepted:'발송 접수',failed:'발송 실패',blocked:'템플릿 확인',cancelled:'발송 취소',changed:'담당자 변경',unknown:'접수 여부 확인 필요'};
    const eligible=rows.filter(s=>s.eligibility==='ready').length;
    box.append($('summary',active?'제'+active.revision+'판 적용 · 서명 '+signed+' / '+rows.length+'곳':'현장 배포 시 발송 가능 '+eligible+' / '+rows.length+'곳'),
      $('p','안전관리자가 현장 배포를 완료한 뒤 적용됩니다. 발송 접수는 카카오톡 수신이나 서명 완료를 뜻하지 않습니다.'),button('현황 새로고침',refresh));
    for(const row of rows){
      const line=$('div',null,'rf-rule-site');
      const done=!!row.confirmed_at,ready=row.eligibility==='ready';
      const state=done?'서명 완료 · '+koreaTime(row.confirmed_at):!ready?names[row.eligibility]:names[row.delivery]||(active?'미발송':'발송 가능');
      line.append($('strong',row.site_name+(row.actor||row.recipient?' · '+(row.actor||row.recipient):'')),$('span',state));
      if(done){line.classList.add('signed');if(admin)line.append(button('서명 보기',()=>inspect(row)))}
      else if(!ready)line.classList.add('missing');
      else if(active&&admin&&(!row.delivery||['changed','failed','blocked','cancelled'].includes(row.delivery))){
        line.append(button('알림톡 발송',()=>act(['retry',row.site_name+' 현장소장에게 유료 알림톡 1건 발송'],{
          target:row.site_id,revision:active.revision,documentHash:active.document_hash,attempt:row.attempt||0,paid:true
        })));
      }
      box.append(line);
    }
    wrap.append(box);
  }
  function mount(host,user,api,sameUser){
    const admin=user.role==='safety';
    let panel,main,view,sites=[],candidates=[],selected=null,docOpen=false;
    let sequence=0,busy=false,enabled=false,listFlight,editor=null,selectedKind=null;
    let lastList=null,listedAt=0;
    function readList(force=false){
      if(!force&&lastList&&Date.now()-listedAt<30000)return Promise.resolve(lastList);
      if(force)listFlight=null;
      if(!listFlight){
        const flight=api({action:'platform_risk_list',manageFolders:admin,includeTasks:true}).then(result=>{
          if(listFlight!==flight)return listFlight||lastList||result;
          if(sameUser()&&enabled){
            lastList=result;listedAt=Date.now();sites=result.sites.sort((a,b)=>sortKo.compare(a.folder_name||a.site_name,b.folder_name||b.site_name));
            host.setRiskPending?.(sites.flatMap(s=>(s.pending||[]).map(r=>({...r,site:s.site_id,name:s.site_name}))));
            const reader=['manager','executive','final'].includes(user.role);
            host.setTaskCount?.('risk',sites.reduce((n,s)=>n+(reader?s.pending?.length||0:s.tasks||0),0));
            const active=sites.filter(s=>s.active!==false),E=window.enlDocumentEvidence;
            host.setDocumentApprovalState?.('risk',active.filter(s=>E.aggregate(Object.values(s.documentStates||{}))!=='approved').length,'위험성평가 작성 상태',active.length,'평가 완료',active.filter(s=>E.aggregate(Object.values(s.documentStates||{}))!=='empty').length);
            if(main?.querySelector('.org-site-grid'))drawSites();
            else if(!docOpen&&selectedSite()&&main?.querySelector('[data-risk-kind]'))drawDocuments(selectedSite());
            if(view)drawSummary();
          }
          return result;
        }).finally(()=>{if(listFlight===flight)listFlight=null;});
        listFlight=flight;
      }
      return listFlight;
    }
    const onScreen=()=>sameUser()&&host.dataset.workspace==='risk';
    const message=text=>{const node=$('p',text,'org-status');node.setAttribute('role','status');return node;};
    const canLeave=()=>!busy&&(!editor||editor.canLeave());
    function closeEditor(){editor?.destroy();editor=null;}
    function closeManager(){view?.closeManager();}
    function leave(){sequence++;closeEditor();closeManager();selected=null;docOpen=false;view=main=null;panel?.replaceChildren();}
    function catalog(item){
      enabled=roles.includes(user.role)&&!!item&&item.enabled!==false&&item.state!=='hidden'&&item.canEnter!==false&&(item.state==='live'||item.preview);
      if(enabled)readList().catch(()=>{});
      if(!enabled){lastList=null;host.setRiskPending?.([]);host.setTaskCount?.('risk',0);if(panel)panel.hidden=true;}
    }
    function selectedSite(){return sites.find(s=>s.site_id===selected);}
    function drawSummary(){view?.paintSummary(sites,selected,docOpen?selectedKind:null)}
    function drawSites(){
      view?.paintSites(sites);
      if(!main)return;
      const local=user.role==='field'?sites.find(s=>s.site_id===user.siteId):null;
      const site=local?{...local,fromSites:true}:user.role==='field'?null:commonSite;
      main.querySelector('.rf-rule-common')?.remove();
      if(!site)return;
      const first=button(local?'01. 실시규정 · '+local.site_name+' 확인':'01. 실시규정 · 본사 공통 결재 및 서명 현황',
        ()=>chooseType(site,'rules'),'org-primary rf-rule-common');
      const active=sites.filter(s=>s.active!==false);
      const needsRules=local?nextTask(local)==='rules':!active.some(s=>s.documentStates?.rules)||active.some(s=>s.pending?.some(r=>r.common));
      if(needsRules)first.setAttribute('aria-current','step');
      main.prepend(first);
    }
    function drawDocuments(site){view?.paintDocuments(site)}
    const F=window.enlRiskFlow;
    const phases={draft:'작성 중',chief:'현장소장 확인 대기',review:'안전관리자 검토 대기',president:'사장 최종결재 대기',final:'평가 완료'};
    const menu=[
      ['rules','실시규정','본사 공통규정과 현장 적용 확인'],
      ['initial','최초 위험성평가','첫 작업 시작 전까지'],
      ['regular','정기 위험성평가','최초평가 다음 연도부터 매년 1회 이상'],
      ['event','수시 위험성평가','사고·변경 등 관련 작업 시작 또는 재개 전'],
      ['fix','개선조치 관리','이행 기한과 잔여 위험 확인'],
      ['status','평가 현황','평가별 진행 단계와 결재 대기'],
      ['archive','평가 이력 및 증빙','확정 결과표·전자서명·인쇄']
    ];
    function nextTask(site){
      const d=site.documentStates||{};
      if(d.rules!=='approved')return 'rules';
      if(site.needsFix)return 'fix';
      if(site.awaitingReview)return 'status';
      if(d.initial!=='approved')return 'initial';
      if(d.event==='progress')return 'event';
      if(d.regular&&d.regular!=='approved')return 'regular';
      return 'archive';
    }
    function describe(site){
     return menu.map(([key,title,schedule],i)=>{
      const state=site.documentStates?.[key],statusLabel=state?({approved:'완료',progress:'진행 중',empty:'미작성'})[state]:'';
      return {key,label:'0'+(i+1)+'. '+title,schedule,state,statusLabel,description:key==='rules'?site.ruleStatus||'규정 이력':statusLabel||({event:'사유별 등록',rules:'규정 이력',fix:'조치 현황',status:'진행 상황',archive:'최종본 조회'})[key]};
     });
    }
    function back(site){
     if(site.common||site.fromSites)return button('← 사업장 목록',()=>choose(null,true),'org-back');
     return button('← 평가구분 선택',()=>{if(!canLeave())return;++sequence;closeEditor();docOpen=false;selectedKind=null;drawSummary();drawDocuments(selectedSite()||site);},'org-back');
    }
    function management(site,kind,data,seq){
     const title=menu.find(m=>m[0]===kind)[1],wrap=$('div',null,'risk-editor rf-board');
     wrap.append($('h3',(kind==='rules'&&user.role!=='field'?'본사 공통':site.site_name)+' / '+title));main.replaceChildren(back(site),wrap);
     if(kind==='rules'){
      let dirty=false;
      const signing=()=>wrap.querySelector('dialog.rf-sign-entry[open]');
      editor={
       canLeave:()=>!dirty||confirm('저장하지 않은 실시규정이 있습니다. 이동할까요?'),
       canSuspend:()=>!busy&&!signing(),destroy:()=>signing()?.close()
      };
      const {rules,acks,chief,president}=data,last=rules[0],active=rules.find(r=>r.decision==='approve');
      const waiting=last?.decision==='awaiting_release';
      const status=message('');wrap.append(status);
      const roster=data.roster||[],ready=roster.filter(s=>s.eligibility==='ready').length;
      const act=async(op,more={})=>{
       if(busy||seq!==sequence||!sameUser())return;
       if(op[0]==='retry'&&dirty&&!canLeave())return;
       const promptText=op[0]==='approve'?'제'+last.revision+'판에 전자서명하고 승인할까요? 승인 후 안전관리자가 배포할 때까지 현장에는 공개되지 않습니다.':
        op[0]==='release'?'제'+last.revision+'판을 전 사업장에 공개하고 현장소장에게 유료 서명 요청 알림톡 '+ready+'건을 발송할까요?'+(ready<roster.length?' 발송 제외 '+(roster.length-ready)+'곳은 정보 보완 후 개별 요청할 수 있습니다.':''):
        '현재 계정으로 '+op[1]+'할까요?';
       if(op[0]!=='save'&&!confirm(promptText))return;
       status.textContent='';
       busy=true;wrap.inert=true;
       try{
        const result=await api({siteId:site.site_id,common:!!site.common,action:'platform_risk_rule_'+op[0],revision:last?.revision||0,...more});
        if(op[0]==='save'){dirty=false;return result}
        dirty=false;listedAt=0;busy=false;
        if(seq===sequence&&sameUser()&&['approve','ack','reject'].includes(op[0])&&host.finishInbox?.('risk')){readList(true).catch(()=>{});return}
        if(seq===sequence&&sameUser()){chooseType(site,kind);readList(true).catch(()=>{})}
       }catch{status.textContent='처리하지 못했습니다. 최신 규정과 권한을 확인해 주세요. 서명은 너무 짧으면 등록되지 않습니다.';status.scrollIntoView({block:'center'})}
       finally{busy=false;wrap.inert=false}
      };
      if(waiting){
       const panel=$('section',null,'rf-rule-steps rf-release');
       const missing=roster.filter(r=>r.eligibility!=='ready');
       panel.append($('strong','제'+last.revision+'판 · 사장 승인 완료 · 현장 배포 대기'),
         $('div','배포 전에는 새 규정이 현장에 공개되지 않으며 서명 요청도 발송되지 않습니다.'));
       if(admin&&last.own){
        panel.append($('div','발송 가능 '+ready+' / '+roster.length+'곳'+(missing.length?' · 발송 제외 '+missing.map(r=>r.site_name).join(', '):'')));
        panel.append(button('현장 배포 및 현장소장 서명 요청',()=>act(['release'],{paid:true,expectedReady:ready,documentHash:last.document_hash}),'org-primary'));
       }
       wrap.append(panel);
      }else if(last&&!last.decision){
       wrap.append(message(president?'전자서명 후 공통규정을 승인해 주세요. 현장 배포는 안전관리자가 진행합니다.':'사장님께 전자서명 요청 완료 · 승인 대기 중'));
      }else if(active&&admin&&active.released_at){
       wrap.append(message('제'+active.revision+'판 현장 배포 완료 · '+koreaTime(active.released_at)+' · '+active.released_by));
      }
      const first=rules.filter(r=>r.decision==='approve').at(-1);
      const siteLabel=site.common?'이앤엘 전 사업장':site.site_name;
      const firstDate=first?.body.method.startsWith(launchHeader)?launchDate:shortDay(first?.reviewed_at);
      const draftMeta={signer:user.name,site:siteLabel,initial:!first,first:firstDate||launchDate,updated:first?'':launchDate};
      const change=()=>{dirty=true};
      if(!last&&!admin){
        wrap.append(message('아직 배포된 공통규정이 없습니다. 안전관리자가 배포하면 본문이 표시됩니다.'));
        const blank=makeRulePages({},{...draftMeta,stamp:'미승인 · 빈 양식'});
        wrap.append(...blank.pages);
      }
      for(const r of rules){
       const box=$('details',null,'rf-box rf-rule-copy'),ack=acks.find(a=>a.revision===r.revision);
       box.open=r===active||r===last;
       const held=r.decision==='awaiting_release',approved=r.decision==='approve',stamp='제'+r.revision+'판 · '+(held?'현장 배포 대기':approved?r===active?'시행 중':'구판':r.decision==='return'?'반려':'사장 승인 대기');
       box.append($('summary',stamp+' · '+r.author));
       const role=!r.decision&&president?'approval':!ack&&r===active&&chief&&site.active!==false?'chief':null;
       const launch=r.body.method.startsWith(launchHeader);
       const meta={signer:user.name,stamp,dirty:change,site:siteLabel,
        first:launch?launchDate:first&&first.revision<=r.revision?firstDate:'',
        updated:launch?launchDate:(approved||held)&&first!==r?shortDay(r.reviewed_at):'',
        author:{name:r.author,role:'안전관리자',kind:'전자상신',ink:r.author_ink},
        approval:approved||held?{name:r.reviewer,role:'사장',kind:'전자결재',ink:r.approval_ink}:null,
        chief:ack?{name:ack.actor,role:'현장확인',kind:'확인 완료',ink:ack.ink}:null};
       const values=decodeRules(r.body);
       let form;
       if(values){
        form=ruleSheet(box,values,meta,null,role,role==='chief'?data.consent:data.inkConsent);
       }else{
        for(const [k,v] of Object.entries(F.rules))box.append($('strong',v),$('p',r.body[k]));
       }
       box.append(message(koreaTime(r.created_at)+(r.reviewer?' / '+r.reviewer+(approved||held?' 전자결재 ':' 반려 ')+koreaTime(r.reviewed_at):'')+(r.note?' / '+r.note:'')));
       if(!r.decision&&president)box.append(message('승인 후 안전관리자의 현장 배포를 기다립니다.'),
        button('공통규정 승인',()=>{
          const proof=form?form.signed():{};if(proof)act(['approve','전 사업장 공통규정 승인'],{documentHash:r.document_hash,...proof});
        },'org-primary'),
        button('반려',()=>{const note=prompt('반려 사유');if(note?.trim())act(['return','반려'],{note})}));
       if(ack){
        box.append(message(site.site_name+' · 현장 확인 · '+ack.actor+' / '+koreaTime(ack.confirmed_at)+' / '+ack.detail));
        if(!form&&ack.ink)box.append(rulePad(ack.ink));
       }else if(role==='chief'){
        if(!form)collectRuleSignature(box,site,r,data.consent,change,act,user.name);
        else{
          const detail=$('textarea');detail.placeholder='현장 적용 방법이나 의견 (선택)';detail.maxLength=1000;detail.oninput=change;
          box.append(detail,button('현장소장 전자서명 제출',()=>{
           const proof=form.signed();if(proof)act(['ack',site.site_name+' 실시규정 제'+r.revision+'판에 전자서명'],{
             revision:r.revision,documentHash:r.document_hash,...proof,detail:detail.value.trim()||'실시규정 확인'
           });
          },'org-primary'));
        }
       }else if(r===active&&!site.common)box.append(message(site.site_name+' · 현장소장 서명 대기'));
       wrap.append(box);
      }
      if(admin&&!waiting&&(!last||last.decision)){
       const target=last?$('details',null,'rf-rule-revise'):wrap;
       if(last){target.open=!!data.draft;target.append($('summary',data.draft?'저장한 개정안 이어서 작성':'공통규정 개정하기'));wrap.append(target)}
       ruleEditor(target,last,status,change,act,data.inkConsent,draftMeta,data.draft);
      }
      if(admin||president){
       showRuleStatus(wrap,roster,active,admin&&!waiting,act,()=>chooseType(site,'rules'),row=>{
        const target=sites.find(s=>s.site_id===row.site_id);if(target)chooseType(target,'rules');
       });
       wrap.append(message('작성자 서명 및 저장 → 사장 전자서명 요청 → 사장 승인 → 안전관리자 현장 배포 → 사업장별 현장소장 서명'));
      }

      return;
     }
     const rows=data.rows.sort((x,y)=>Date.parse(y.saved_at)-Date.parse(x.saved_at));
     const books={course:'코스관리',landscape:'조경',office:'사무실',sprinkler:'스프링클러',pest:'방제'};
     const name=r=>[F.kinds[r.kind],books[r.template_id],r.day||'날짜 미입력',r.target||r.reason||''].filter(Boolean).join(' · ');
     const open=r=>openEditor(site,r.kind,r.period,r.template_id,null,kind);
     if(kind==='event'&&['safety','field'].includes(user.role)){
      wrap.append(button('수시평가 새로 작성',()=>chooseType(site,'event',crypto.randomUUID()),'org-primary'));
      const incidents=$('details',null,'rf-box');
      const pending=data.incidents.filter(i=>!rows.some(r=>r.incident===i.id));
      const live=pending.filter(i=>!i.past&&i.status!=='closed');
      incidents.open=!!live.length;
      incidents.append($('summary','사고보고 연계 검토 · 진행 중 '+live.length+'건'),message('대인·대물 구분만으로 산재 여부를 확정하지 않습니다. 산재 발생 시 관련 작업 재개 전에 실시하세요.'));
      const old=$('details');old.append($('summary','과거·종결 사고 참고'));
      for(const i of pending){
       const item=button([String(i.day||'').slice(0,10),i.category==='person'?'대인':'대물',i.event||'사고','연결하여 작성'].join(' · '),()=>chooseType(site,'event',crypto.randomUUID(),i),'rf-line');
       (live.includes(i)?incidents:old).append(item);
      }
      incidents.append(old);wrap.append(incidents,$('h4','수시평가 기록'));
     }
     const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
     let count=0;
     if(kind==='status')wrap.append(message('전체 '+rows.length+'건 / 완료 '+rows.filter(r=>r.state==='completed').length+'건 / 결재 대기 '+rows.filter(r=>['review','chief','president'].includes(r.phase)).length+'건'));
     for(const r of rows){
      if(kind==='event'&&r.kind!=='event')continue;
      if(kind==='fix'){
       for(const f of r.fixes||[]){
        const approved=f.done&&f.actual&&f.residual==='하'&&r.checked&&r.checkers&&r.checked>=f.done,late=!approved&&f.due&&f.due<today;
        const label=approved?'효과 확인 입력':late?'기한 초과':f.done?'효과 확인 필요':'조치 필요';
        wrap.append(button([label,name(r),f.number+'번 '+f.task,f.owner||'담당 미정',f.due||'기한 미정'].join(' / '),()=>open(r),'rf-line '+(late?'late':approved?'ready':'')));count++;
       }
      }else{
       const state=phases[r.phase]||(r.state==='completed'?'기존 완료본':'작성 중');
       wrap.append(button([state,name(r),'저장 '+r.revision+'차',r.delay?'일정 확인 필요':''].filter(Boolean).join(' / '),()=>open(r),'rf-line '+(r.state==='completed'?'ready':'')));count++;
      }
     }
     if(!count)wrap.append(message('등록된 내역이 없습니다.'));
    }
    function choose(siteId,force=false){
      if(!canLeave())return;
      ++sequence;closeEditor();closeManager();docOpen=false;selectedKind=null;
      selected=!force&&siteId===selected?null:siteId;
      drawSummary();
      const site=selectedSite();
      if(site)drawDocuments(site);else drawSites();
    }
    async function chooseType(site,kind,period,incident,direct=false,link=null){
      if(!canLeave())return;
      closeEditor();closeManager();selected=site.site_id;selectedKind=kind;docOpen=true;drawSummary();
      const year=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}).slice(0,4);
      const board=!F.kinds[kind]||kind==='event'&&!period;
      period=kind==='initial'?'initial':period||year;
      const seq=++sequence;main.replaceChildren(message('평가서 목록을 불러오는 중입니다.'));
      try{
        if(board){
          const data=await api({action:kind==='rules'?'platform_risk_rule_list':'platform_risk_overview',siteId:site.site_id,...(kind==='rules'?{common:!!site.common,link}:{})});
          if(sameUser()&&seq===sequence){
            management(site,kind,data,seq);
            if(direct&&host.returnToOrigin)main.firstChild.replaceWith(button('← 이전 화면',()=>{if(canLeave())host.returnToOrigin()},'org-back'));
          }
          return;
        }
        const result=await api({action:'platform_risk_documents',siteId:site.site_id,kind,period});
        if(!sameUser()||seq!==sequence)return;
        const head=$('div',null,'org-page-title');head.append($('h3',site.site_name+' / '+F.kinds[kind]+' 위험성평가'),message(menu.find(m=>m[0]===kind)[2]));
        main.replaceChildren(button('← 평가구분 선택',()=>{if(canLeave()){closeEditor();docOpen=false;selectedKind=null;drawSummary();drawDocuments(selectedSite()||site);}},'org-back'),head);
        if(kind==='event'){
          const previous=button('← 수시평가 목록',()=>chooseType(site,'event'),'org-back');
          main.firstChild.replaceWith(previous);
          main.append(message(incident?'연결 사고 · '+incident.day+' / '+(incident.event||incident.category):'평가할 업무를 선택하세요.'));
        }
        if(kind==='regular'){
          const label=$('label','평가연도','risk-period'),select=$('select');select.dataset.riskYear='';
          const years=[...new Set([year,String(Number(year)+1),String(Number(year)-1),period,...result.years])].sort().reverse();
          for(const y of years)select.add(new Option(y+'년',y));select.value=period;
          select.onchange=()=>chooseType(site,kind,select.value);label.append(select);main.append(label);
        }
        const grid=$('div',null,'org-document-grid');
        for(const book of result.templates){
          const record=result.records.find(r=>r.template_id===book.id),card=button('',()=>openEditor(site,kind,period,book.id,incident),'org-document-card');card.dataset.riskTemplate=book.id;
          card.append($('strong',book.name),$('span',book.count+'개 기본 항목','org-status'),$('span',record?(phases[record.phase]||(record.state==='completed'?'완료':'작성 중'))+' / '+record.actor_name:'미작성','org-state '+(record?.state==='completed'?'approved':record?'progress':'pending')));grid.append(card);
        }
        main.append(grid,message('업무에 맞는 평가서를 선택해 작성하세요. 단계별로 내용을 입력하면 최종결재 후 기존 양식으로 출력할 수 있습니다.'));
      }catch(err){if(sameUser()&&seq===sequence)main.replaceChildren(message(link?'서명 요청을 열 수 없습니다. 대상 사업장 계정과 최신 규정을 확인하세요.':'목록을 불러오지 못했습니다.'),button('다시 불러오기',()=>chooseType(site,kind,period,incident,direct,link)),back(site));}
    }
    function openEditor(site,kind,period,templateId,incident,from){
      if(!canLeave())return;closeEditor();
      editor=window.enlRiskEditor(main,{site,kind,period,templateId,user,incident,phases,isCurrent:sameUser,onSaved:action=>{listedAt=0;readList(true).catch(()=>{});return from==='pending'&&['return','chief','approve'].includes(action)&&host.finishInbox?.('risk')},onBack:()=>{
        if(from==='pending'&&host.returnToOrigin){host.returnToOrigin();return}
        closeEditor();
        chooseType(site,from||kind,from?undefined:period,incident);
      }},api);
    }
    function manage(action,mobile){
      view.manage(action,mobile,{site:selectedSite(),candidates,canLeave,
        async save(item,name){
          busy=true;
          try{
            await api({action:'platform_risk_folder_'+action,siteId:item.site_id,name,folderRevision:item.folder_revision});
            lastList=null;listFlight=null;
          }finally{busy=false}
          if(onScreen())await open(action==='delete'?null:item.site_id);
        }
      });
    }
    async function open(preferred){
      if(!panel){panel=$('section',null,'hub-tool-panel org-panel risk-panel');panel.dataset.listWorkspace='risk';host.append(panel);}
      panel.hidden=false;closeEditor();closeManager();selected=null;docOpen=false;selectedKind=null;
      const token=++sequence;
      view=window.enlDocumentWorkspace(panel,{title:'위험성평가',admin,onManage:manage,onFolder:choose,onDocument:chooseType,
        describe,state:site=>window.enlDocumentEvidence.aggregate(Object.values(site.documentStates||{})),
        decorate:(b,s,item)=>{
          b.dataset.riskKind=item.key;
          if(item.key===nextTask(s))b.setAttribute('aria-current','step');
          else b.dataset.actionState='not-needed';
        },intro:'사업장을 선택하면 실시규정과 최초·정기·수시평가를 관리할 수 있습니다.'});
      ({main}=view);
      try{
        const result=await readList();
        if(!sameUser()||token!==sequence)return;
        sites=result.sites;
        candidates=Array.isArray(result.candidates)?result.candidates:[];
        selected=sites.find(s=>s.site_id===preferred)?.site_id||null;
        drawSummary();if(selected)drawDocuments(selectedSite());else drawSites();
      }catch(err){
        if(sameUser()&&token===sequence)main.replaceChildren(message('사업장 폴더를 불러오지 못했습니다. 연결을 확인해 주세요.'),button('다시 불러오기',()=>open(preferred)));
      }
    }
    const focus=()=>{
      if(!sameUser()){window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);return;}
      if(enabled&&!document.hidden&&(admin||user.role==='field'||user.role==='executive'))readList().catch(()=>{});
      if(onScreen()&&!busy&&!document.hidden&&!view?.managing&&!docOpen)open(selected).catch(()=>{});
    };
    window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
    return {catalog,canLeave,refresh:()=>enabled?readList(true):null,openPending(r){
      const site=r.common&&user.role!=='field'?commonSite:sites.find(s=>s.site_id===r.site);
      if(!site||!onScreen())return;
      if(r.kind==='rules')return chooseType(site,'rules',undefined,undefined,true,r.link);
      selected=site.site_id;docOpen=true;selectedKind=r.kind;drawSummary();openEditor(site,r.kind,r.period,r.template,null,'pending');
    },canSuspend:()=>!busy&&(!editor||editor.canSuspend()),leave,open};
  }
  window.enlRiskAssessment=mount;
})();
