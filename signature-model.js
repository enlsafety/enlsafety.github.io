// Deterministic pen strokes, shared by the browser and the signing endpoints.
// Coordinates are in the same 1000 x 460 space as a handwritten signature.
(function(root){
 'use strict';
 const initial='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
 const vowels='ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
 const final=' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
 const pairs={ㄲ:'ㄱㄱ',ㄸ:'ㄷㄷ',ㅃ:'ㅂㅂ',ㅆ:'ㅅㅅ',ㅉ:'ㅈㅈ',ㄳ:'ㄱㅅ',ㄵ:'ㄴㅈ',ㄶ:'ㄴㅎ',ㄺ:'ㄹㄱ',ㄻ:'ㄹㅁ',ㄼ:'ㄹㅂ',ㄽ:'ㄹㅅ',ㄾ:'ㄹㅌ',ㄿ:'ㄹㅍ',ㅀ:'ㄹㅎ',ㅄ:'ㅂㅅ'};
 const mixed={ㅘ:'ㅗㅏ',ㅙ:'ㅗㅐ',ㅚ:'ㅗㅣ',ㅝ:'ㅜㅓ',ㅞ:'ㅜㅔ',ㅟ:'ㅜㅣ',ㅢ:'ㅡㅣ'};
 // Digit pairs give pen positions on an 8-unit square. Spaces lift the pen.
 const paths={
  ㄱ:'008088',ㄴ:'000888',ㄷ:'80000888',ㄹ:'008084040888',ㅁ:'0080880800',ㅂ:'00088880 0484',ㅅ:'503408 3488',
  ㅈ:'0080 503408 3488',ㅊ:'3050 0282 523508 3588',ㅋ:'008088 0484',ㅌ:'80000888 0484',ㅍ:'0080 2028 6068 0888',
  ㅏ:'0008 0484',ㅑ:'0008 0282 0686',ㅓ:'0484 8088',ㅕ:'0282 0686 8088',ㅐ:'0008 0484 8088',ㅒ:'0008 0282 0686 8088',ㅔ:'0444 4048 8088',ㅖ:'0242 0646 4048 8088',
  ㅗ:'4048 0888',ㅛ:'2028 6068 0888',ㅜ:'0080 4048',ㅠ:'0080 2028 6068',ㅡ:'0484',ㅣ:'4048',
  A:'084088 2575',B:'0800607182640464868708',C:'81200106086887',D:'08005081875808',E:'80000888 0464',F:'080080 0464',G:'8120010608888444',H:'0008 0484 8088',I:'2060 4048 2868',J:'0080 6067481806',K:'0008 800488',L:'000888',M:'0800448088',N:'08008880',P:'08006071836404',Q:'206081876828070120 4588',R:'08006071836404 4488',S:'8120010324648587681807',T:'0080 4048',U:'000728688780',V:'004880',W:'0028446880',X:'0088 8008',Y:'004480 4448',Z:'00800888',
  0:'206081876828070120 0871',1:'224048 2868',2:'02206081820888',3:'00804485866808',4:'6068 600585',5:'8000036385876808',6:'702006286887856404',7:'008028',8:'246484826020021324061868878464',9:'84642403012060816828','-':'0484','.':'3748','(':'6022242668',')':'2062646628'
 };
 function generate(name,style){
  const chars=Array.from(String(name||'').normalize('NFC').trim().replace(/\s+/g,' ').toUpperCase());
  if(!chars.length||chars.length>16||!Number.isInteger(style)||style<1||style>4)return [];
  const ink=[],step=Math.min(300,824/chars.length),height=Math.min(290,step*1.4);
  const width=chars.length*step,slant=[0,.04,.32,.21,-.08][style];
  for(const [index,ch] of chars.entries()){
   if(ch===' ')continue;
   function project(u,v){
    const px=(index+.5+u*.84-.42)*step-width/2;
    const py=(v-.5)*height*(style===3&&index ? .79 : 1);
    const a=500+px-slant*py+(style===3?48*v*(1-v):0);
    const b=[0,230,228,193,198][style]+py-px*[0,0,.105,.07,0][style]+(style===3?index%2*14:0);
    return [Math.round(a),Math.round(b)];
   }
   function glyph(key,x,y,w,h){
    if(key==='ㅇ'||key==='ㅎ'||key==='O'){
     const circle=[],cy=key==='ㅎ' ? .71 : .5,ry=key==='ㅎ' ? .29 : .5;
     if(key==='ㅎ'){
      glyph('ㅡ',x+w*.3,y,w*.4,0);glyph('ㅡ',x,y+h*.24,w,0);
     }
     for(let j=0;j<=32;j++){
      const t=j*Math.PI/16,a=.5-.49*Math.sin(t),b=cy-ry*Math.cos(t);
      circle.push(...project(x+a*w,y+b*h));
     }
     ink.push(circle);return;
    }
    if(pairs[key]){
     glyph(pairs[key][0],x,y,w*.44,h);glyph(pairs[key][1],x+w*.56,y,w*.44,h);return;
    }
    for(const stroke of paths[key].split(' ')){
     const line=[];
     for(let j=0;j<stroke.length;j+=2){
      const u=x+w*Number(stroke[j])/8,v=y+h*Number(stroke[j+1])/8;
      const [a,b]=project(u,v);
      if(line.length){
       const x0=line.at(-2),y0=line.at(-1);
       for(let k=1;k<4;k++)line.push(Math.round(x0+(a-x0)*k/4),Math.round(y0+(b-y0)*k/4));
      }
      line.push(a,b);
     }
     ink.push(line);
    }
   }
   const n=ch.charCodeAt(0)-44032;
   if(n<0||n>=11172){
    if(ch!=='O'&&ch!=='ㅇ'&&ch!=='ㅎ'&&!Object.hasOwn(paths,ch))return [];
    glyph(ch,.09,.06,.82,.88);continue;
   }
   const first=initial[Math.floor(n/588)],v=vowels[Math.floor(n%588/28)],last=final[n%28],h=n%28 ? .61 : 1;
   const under=mixed[v]?.[0]||('ㅗㅛㅜㅠㅡ'.includes(v)?v:null),right=mixed[v]?.[1]||(!under&&v);
   const w=right?(right==='ㅣ' ? .71 : 'ㅐㅒㅔㅖ'.includes(right) ? .47 : .56):1;
   glyph(first,.02+(right?0:.14),h*.06,w-(right ? .04 : .32),h*(under ? .50 : .82));
   if(under)glyph(under,0,h*.67,w,h*.31);
   if(right)glyph(right,w+.075,0,1-w-.075,h);
   if(n%28)glyph(last,.11,.70,.73,.30);
  }
  if(style===3)ink.push([65,415,205,395,490,372,780,357,941,358,886,374,782,392]);
  if(style===4)ink.push([81,373,120,382,492,382,902,380,930,374],[299,411,702,411]);
  return validInk(ink)?ink:[];
 }
function validInk(ink){
 if(!Array.isArray(ink)||!ink.length||ink.length>64)return false;
 let points=0,length=0,left=1000,right=0,top=460,bottom=0;
 for(const line of ink){
  if(!Array.isArray(line)||line.length<2||line.length%2||(points+=line.length/2)>3500)return false;
  for(let i=0;i<line.length;i+=2){
   const x=line[i],y=line[i+1];
   if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>1000||y<0||y>460)return false;
   if(i)length+=Math.hypot(x-line[i-2],y-line[i-1]);
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
 }
 return length>=60&&Math.max(right-left,bottom-top)>=32;
}

 function matches(name,style=0,ink){
  return validInk(ink)&&(style===0||JSON.stringify(generate(name,style))===JSON.stringify(ink));
 }
 const consent='문서 내용을 확인했으며 직접 그리거나 본인 이름으로 선택한 서명과 서명 시각을 이 문서에 전자서명 기록으로 보관하는 데 동의합니다.';
 root.ENLSignature=Object.freeze({generate,validInk,matches,consent});
})(globalThis);
