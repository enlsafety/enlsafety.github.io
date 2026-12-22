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
 // Retain the r270 verifier for already-open clients and archived ink.
 function legacyGenerate(name,style){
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
 // Hand-drawn centre lines. Each path is a sequence of pen knots in a 100-unit
 // jamo box. Curves, pen pressure and final strokes are frozen into ordinary ink.
 const upright={
  ㄱ:[[0,14,39,5,88,2,96,10,95,50,89,100]],
  ㄴ:[[4,3,5,41,8,91,22,97,69,91,100,86]],
  ㄷ:[[98,6,46,7,7,12,4,24,5,80,13,96,56,92,100,85]],
  ㄹ:[[0,11,46,5,92,5,94,20,90,45,51,49,9,54,6,66,10,95,45,95,100,87]],
  ㅁ:[[3,8,6,43,9,98],[4,12,58,5,94,4,96,20,92,91,54,92,8,97]],
  ㅂ:[[5,8,4,37,6,89,10,98,45,94,91,88,94,82,94,34,91,0],[6,54,47,49,93,41]],
  ㅅ:[[56,1,52,25,39,54,20,79,1,95],[46,46,67,67,99,92]],
  ㅇ:[[60,6,38,5,15,19,4,45,7,74,27,93,56,95,83,79,96,51,92,24,78,11,58,6]],
  ㅈ:[[1,10,50,6,99,3],[57,7,51,27,35,62,1,96],[44,46,65,67,97,90]],
  ㅊ:[[32,0,55,3,67,6],[0,28,52,23,98,19],[55,25,47,47,27,75,0,98],[38,58,65,73,96,91]],
  ㅋ:[[1,11,48,5,95,4,96,35,87,100],[7,58,47,52,91,48]],
  ㅌ:[[0,13,48,7,92,3],[15,12,11,51,11,90,21,97,59,92,100,83],[14,52,49,48,86,43]],
  ㅍ:[[2,9,52,5,97,4],[24,9,27,53,31,91],[76,6,75,43,69,87],[0,96,45,91,99,86]],
  ㅎ:[[32,1,48,3,66,6],[0,28,51,22,100,18],[55,42,30,45,14,64,17,85,33,96,61,94,83,79,86,61,76,46,56,42]],
  ㅏ:[[5,0,12,24,14,64,12,100],[15,51,55,46,96,45]],
  ㅓ:[[0,51,39,49,90,46],[87,0,91,21,90,66,87,100]],
  ㅐ:[[8,5,9,44,10,92],[10,52,47,47,87,42],[87,0,92,31,92,69,90,100]],
  ㅔ:[[0,49,21,47,47,45],[45,8,47,37,45,91],[94,0,96,41,93,100]],
  ㅣ:[[42,0,52,22,55,63,52,100]],
  ㅗ:[[45,0,48,38,49,85],[0,95,42,88,80,82,100,83]],
  ㅜ:[[0,17,36,10,95,4],[50,10,52,49,51,99]],
  ㅡ:[[0,58,32,54,73,48,100,49]]
 };
 // Running hand, tapered brush, and an open, looped signing hand.
 const running={
  ㄱ:[[0,28,39,9,77,0,96,6,100,23,94,68,80,104]],
  ㄴ:[[10,0,7,39,3,85,10,96,38,91,100,73]],
  ㄷ:[[98,1,46,13,4,19,22,18,9,54,4,89,18,96,62,83,101,68]],
  ㄹ:[[0,19,53,5,92,2,95,15,81,39,12,60,7,89,15,98,64,84,104,67]],
  ㅁ:[[3,13,4,50,8,99],[2,24,53,6,93,4,96,21,85,84,37,91,8,97]],
  ㅂ:[[7,8,3,50,0,93,8,89,47,62,94,36],[89,0,96,16,91,51,69,79,33,98,29,91,57,74,98,57]],
  ㅅ:[[56,2,55,24,42,50,19,79,-3,99],[49,40,68,64,101,84]],
  ㅇ:[[68,4,40,10,9,39,1,72,11,92,38,95,70,82,94,53,94,23,82,10,56,7]],
  ㅈ:[[1,20,45,11,99,1],[57,12,47,38,26,72,-4,101],[43,48,71,67,103,78]],
  ㅊ:[[30,1,50,4,67,8],[0,34,42,27,101,14],[58,24,49,48,29,72,-2,99],[46,53,65,69,101,84]],
  ㅋ:[[0,21,52,7,95,4,96,27,83,99],[6,62,40,55,92,41]],
  ㅌ:[[1,19,45,10,93,1],[36,14,8,53,49,42,82,33,36,62,7,89,12,96,54,82,104,60]],
  ㅍ:[[0,19,48,11,97,3],[27,15,27,50,31,89],[79,6,77,40,63,84],[0,99,56,88,100,77]],
  ㅎ:[[25,4,52,6,66,11],[1,34,54,24,100,18],[65,38,34,48,15,71,18,92,43,96,70,85,85,61,77,44,51,42]],
  ㅏ:[[10,0,12,16,5,61,-4,100],[6,65,34,53,82,40,100,41]],
  ㅓ:[[0,61,39,52,90,39],[88,0,92,19,87,60,77,103]],
  ㅐ:[[14,14,10,42,0,86,22,65,64,43,91,31],[90,0,93,19,87,65,86,102]],
  ㅔ:[[0,63,24,53,51,43],[52,13,46,55,36,93],[98,1,97,32,85,102]],
  ㅣ:[[59,0,61,17,50,60,34,103]],
  ㅗ:[[51,0,53,30,46,82],[-2,97,44,85,77,74,103,70]],
  ㅜ:[[-2,30,49,14,100,4],[54,13,51,43,38,103]],
  ㅡ:[[-2,68,31,58,78,41,102,39]]
 };
 const brush={
  ...running,
  ㄱ:[[0,29,46,8,84,2,96,14,86,50,68,103]],
  ㅂ:[[1,4,6,20,9,80,16,97,50,84,84,65],[8,57,50,40,91,20],[83,0,95,10,92,38,82,81]],
  ㅌ:[[0,20,42,11,96,1],[25,16,14,53,48,45,84,37],[16,55,10,88,19,96,55,84,102,65]],
  ㅁ:[[1,9,10,53,12,101],[3,25,55,7,94,6,96,24,80,83],[15,94,48,90,95,80]],
  ㅅ:[[56,0,57,17,45,49,18,79,-4,99],[44,44,60,64,102,92]],
  ㅇ:[[55,10,27,21,6,47,7,83,31,98,66,86,92,59,96,27,78,9,56,7,38,11]],
  ㅏ:[[6,1,19,10,16,42,-4,104],[11,58,44,45,100,32]],
  ㅐ:[[10,14,17,25,7,84],[15,55,54,47,89,31],[86,0,98,11,89,56,83,108]],
  ㅣ:[[48,1,64,11,61,34,38,104]]
 };
 const script={
  ...running,
  ㅂ:[[15,26,2,59,4,89,20,97,53,85,83,59,96,26,85,4,70,1],[10,86,31,62,66,46,111,43]],
  ㄱ:[[-3,34,39,10,81,0,99,15,93,49,72,105]],
  ㅁ:[[9,9,5,52,10,98],[1,30,48,8,89,2,99,23,85,73,53,88,6,97,57,88,105,70]],
  ㅅ:[[50,1,57,16,41,55,13,89,-1,97,19,77,44,50,60,60,78,76,103,80]],
  ㅇ:[[64,3,27,20,3,56,5,84,23,96,57,86,86,65,98,32,86,10,61,6,36,18]],
  ㅈ:[[-2,25,43,12,99,0],[61,9,48,41,11,90,2,96,41,54,55,53,78,71,104,75]],
  ㅌ:[[2,23,57,6,90,3],[4,63,49,42,75,35,36,59,11,87,16,97,59,84,107,58]],
  ㅏ:[[10,0,18,9,12,36,-3,100],[6,70,38,48,83,34,101,35]],
  ㅐ:[[15,13,12,39,-1,90,25,62,63,42,100,17],[100,2,89,41,87,76,93,101]]
 };
 function vowelDetails(set,fast){
  const arm=(y,end=89)=>fast?[0,y+13,36,y+5,end,y-8]:[0,y+5,44,y,end,y-4];
  set.ㅑ=[set.ㅏ[0],arm(31,99).map((v,i)=>i%2?v:10+v*.9),arm(64,99).map((v,i)=>i%2?v:9+v*.9)];
  set.ㅕ=[arm(30),arm(63),set.ㅓ[1]];
  set.ㅒ=[set.ㅐ[0].slice(0,6),arm(31),arm(64),set.ㅐ[1]];
  set.ㅖ=[arm(31,46),arm(64,46),...set.ㅔ.slice(1)];
  set.ㅛ=[[30,6,31,45,31,88],[72,0,72,41,67,83],set.ㅗ[1]];
  set.ㅠ=[set.ㅜ[0],[30,19,31,52,27,97],[74,10,74,46,69,100]];
 }
 for(const set of [upright,running,brush,script])vowelDetails(set,set!==upright);
 // Uniformly sampled splines keep the same outline in the preview and PDF.
 function curve(line){
  const a=[];
  for(let j=0;j<line.length-2;j+=2){
   const prev=Math.max(0,j-2),next=Math.min(line.length-2,j+4);
   const steps=4;
   for(let k=0;k<steps;k++){
    const t=k/steps;
    for(let axis=0;axis<2;axis++){
     const p=line[prev+axis],q=line[j+axis],r=line[j+2+axis],s=line[next+axis];
     a.push(q+.5*t*((r-p)+t*((2*p-5*q+4*r-s)+t*(3*(q-r)+s-p))));
    }
   }
  }
  a.push(...line.slice(-2));return a;
 }
 function r273Generate(name,style){
  const chars=Array.from(String(name||'').normalize('NFC').trim().replace(/\s+/g,' ').toUpperCase());
  if(!chars.length||chars.length>16||!Number.isInteger(style)||style<1||style>4)return [];
  const set=[null,upright,running,brush,script][style],lines=[];
  const slant=[0,-.022,.34,.20,.42][style],step=[0,208,202,207,192][style];
  let cursor=0;
  for(let index=0;index<chars.length;index++){
   const ch=chars[index],last=index===chars.length-1;
   const zoom=(index?[0,1,.94,.96,.82]:[0,1,1.08,1.05,1.12])[style];
   const lift=style===1?[0,-3,2][index%3]:style===4?(index?14-index*9:0):-index*7+(index%2)*10;
   const start=cursor;
   cursor+=step*zoom;
   if(ch===' '){cursor-=step*.52;continue}
   function add(stroke,x,y,w,h){
    const pts=curve(stroke);
    for(let i=0;i<pts.length;i+=2){
     const u=x+w*pts[i]/100,v=y+h*pts[i+1]/100;
     pts[i]=start+(u+slant*(115-v))*zoom;
     pts[i+1]=115+(v-115)*zoom+lift;
    }
    lines.push(pts);
   }
   function glyph(key,x,y,w,h){
    if(pairs[key]){
     glyph(pairs[key][0],x,y,w*.45,h);glyph(pairs[key][1],x+w*.55,y,w*.45,h);return;
    }
    if(key==='ㅎ'&&h<90){
     add([31,1,47,2,61,3],x,y-10,w,h);
     add([1,28,48,23,99,16],x,y,w,h);
     add(set.ㅇ[0],x+w*.145,y+h*.42,w*.71,h*.66);
     return;
    }
    for(const stroke of set[key])add(stroke,x,y,w,h);
   }
   const n=ch.charCodeAt(0)-44032;
   if(n<0||n>=11172){
    if(set[ch])glyph(ch,12,31,148,165);
    else if(ch==='O')glyph('ㅇ',15,23,146,179);
    else if(Object.hasOwn(paths,ch)){
     for(const path of paths[ch].split(' '))add(Array.from(path,d=>Number(d)*12.5),11,28,141,170);
    }else return [];
    continue;
   }
   const first=initial[Math.floor(n/588)],v=vowels[Math.floor(n%588/28)],end=final[n%28];
   const under=mixed[v]?.[0]||('ㅗㅛㅜㅠㅡ'.includes(v)?v:null),right=mixed[v]?.[1]||(!under&&v);
   const base=end!==' ',h=base?126:192;
   if(under){
    const w=right?106:178;
    glyph(first,w*.18,base?0:16,w*.64,h*.50);
    glyph(under,0,base?76:126,w,h*.39);
    if(right)glyph(right,119,base?0:16,65,h);
   }else{
    const complex='ㅐㅔㅒㅖ'.includes(right),vowelWidth=complex?77:59;
    const height=base?98:style===1?125:116;
    glyph(first,4,base?20:53,complex?76:95,height);
    glyph(right,complex?104:122,base?0:27,vowelWidth,base?h:173);
   }
   if(base){
    if(end==='ㅇ'&&style!==1){
     const oval=[109,145,128,133,145,141,143,166,117,199,85,216,65,212,61,193,81,168,112,150,149,144];
     if(style===3||!last)glyph('ㅇ',48,141,92,82);
     else add(oval,0,0,100,100);
    }else if(end==='ㅇ')glyph(end,44,145,90,82);
    else glyph(end,style===1?29:21,146,style===1?119:130,82);
   }
   if(last&&style===2&&end==='ㅇ')add([149,144,182,138,224,137,249,142,254,153],0,0,100,100);
  }
  if(style===4&&lines.length){
   const end=cursor;
   lines.push(curve([end-267,245,end-191,211,end-88,179,end+13,158,end+85,153,end+127,160,end+133,171]));
  }
  if(!lines.length||lines.length>64)return [];
  let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
  for(const a of lines)for(let i=0;i<a.length;i+=2){
   x1=Math.min(x1,a[i]);x2=Math.max(x2,a[i]);y1=Math.min(y1,a[i+1]);y2=Math.max(y2,a[i+1]);
  }
  const scale=Math.min(906/Math.max(1,x2-x1),388/Math.max(1,y2-y1));
  // Retrace each stroke in one polyline. No renderer-specific pen widths or
  // font downloads are needed, including for the immutable signature receipts.
  const ink=[],budget=3500;
  const passes=style===3?5:style===1?3:style===2?3:1;
  const stride=Math.max(1,Math.ceil(lines.reduce((sum,a)=>sum+a.length/2,0)*passes/(budget-2*lines.length*passes)));
  for(const line of lines){
   const points=[],out=[];
   for(let k=0;k<line.length;k+=2*stride)points.push(k);
   if(points.at(-1)!==line.length-2)points.push(line.length-2);
   for(let m=0;m<passes;m++)for(let k=0;k<points.length;k++){
    const j=points[m%2?points.length-k-1:k],u=j/(line.length-2);
    const a=Math.max(0,j-2),b=Math.min(line.length-2,j+2);
    const dx=line[b]-line[a],dy=line[b+1]-line[a+1],mag=Math.sqrt(dx*dx+dy*dy)||1;
    const tight=style===3&&line.length<13;
    const thickness=style===3?(4+10*Math.min(1,u*8))*(1-u*u*u)*(.65+.48*Math.abs(dy)/mag)*(tight ? .72 : 1):
      style===1?4.25:style===2?2.6*(1-u*u):0;
    const offset=(m-(passes-1)/2)*2/Math.max(1,passes-1)*thickness*Math.min(1,scale/1.35);
    const x=Math.round(500+(line[j]-(x1+x2)/2)*scale-dy/mag*offset);
    const y=Math.round(230+(line[j+1]-(y1+y2)/2)*scale+dx/mag*offset);
    if(out.at(-2)!==x||out.at(-1)!==y)out.push(x,y);
   }
   ink.push(out);
  }
  return validInk(ink)?ink:[];
 }
 // Optical masters from the four approved specimens. Triples are x, y and pen
 // diameter along a stroke. Reuse components independently of name or position.
 const masters=[null,{
  ㅂ:[[109,189,11,107,202,11,108,238,12,110,267,12,114,280,13,129,278,13,164,269,13,178,266,13,178,241,12,178,197,12,175,182,13],[108,240,12,136,234,12,163,227,12,177,224,12]],
  ㅏ:[[225,164,13,228,172,13,229,201,12,228,253,12,227,280,12],[229,234,12,248,227,12,265,224,12,274,225,12]],
  ㄱ:[[139,328,13,173,316,13,205,308,13,223,306,13,233,310,13,236,320,13,232,351,13,227,386,12]],
  ㅌ:[[314,230,12,347,220,12,370,214,13,373,214,12],[325,230,12,321,257,12,316,292,12,318,319,12,327,325,13,352,319,13,390,301,12],[317,274,12,345,267,12,375,261,12]],
  ㅐ:[[420,207,13,421,220,13,419,273,12,418,319,12],[419,272,13,440,264,12,463,257,12],[461,194,13,464,202,13,463,244,12,464,329,12,463,360,12]],
  ㅇ:[[560,206,12,546,207,12,530,219,12,521,238,12,522,257,12,534,269,12,555,269,12,574,259,12,586,241,12,587,224,12,578,213,12,555,206,12]],
  ㅕ:[[597,217,12,620,211,12,652,204,12],[600,252,12,625,244,12,651,236,12],[652,179,13,654,187,13,653,220,12,652,261,12,653,286,12]],
  circle:[[620,306,12,603,308,12,585,321,12,576,341,12,578,361,12,591,372,12,613,375,12,637,368,12,653,353,12,659,332,12,654,317,12,640,308,12,616,305,12]]
 },{
  ㅂ:[[923,165,6,917,178,7,897,213,9,881,245,10,872,271,10,871,282,11,880,273,9,899,254,8,930,231,8,963,210,8,995,195,7],[1011,144,10,1011,154,10,1000,185,10,978,228,9,955,262,9,934,286,8,917,296,8,911,295,6,919,284,5,935,271,4,957,257,3]],
  ㅏ:[[1070,142,11,1069,149,11,1050,196,10,1030,240,10,1013,277,10,1007,291,5,991,303,2],[1012,279,9,1030,249,8,1052,232,7,1080,220,7,1101,214,6,1106,214,3]],
  ㄱ:[[931,337,9,956,321,9,987,307,8,1010,300,8,1022,303,9,1020,319,9,1000,360,9,972,404,8,946,440,2]],
  ㅌ:[[1087,258,8,1117,247,8,1146,234,7,1162,228,6],[1126,245,7,1100,280,8,1083,307,9,1081,317,9,1088,319,9,1113,306,8,1143,289,6,1170,270,4,1196,247,3],[1092,286,8,1120,272,8,1149,258,7]],
  ㅐ:[[1199,238,9,1194,252,9,1182,282,8,1178,296,8,1188,275,8,1205,260,7,1229,243,6,1244,226,6],[1253,211,11,1243,228,10,1227,263,9,1209,314,6,1199,349,2]],
  ㅇ:[[1303,220,7,1291,225,7,1274,241,8,1260,262,8,1258,274,8,1266,278,7,1282,270,7,1300,253,7,1309,236,7,1307,228,7,1294,227,5]],
  ㅕ:[[1312,231,7,1338,219,6,1367,208,5,1394,198,4,1405,189,3],[1325,254,8,1355,240,7,1382,225,6,1395,211,5],[1411,178,10,1395,206,10,1371,252,8,1353,288,7,1341,304,9]],
  circle:[[1342,301,7,1359,292,6,1375,290,6,1380,298,7,1374,318,9,1355,343,9,1329,365,8,1299,382,7,1279,386,6,1270,380,7,1276,366,7,1296,347,6,1325,330,6,1356,316,6,1386,305,6,1425,294,5,1466,286,5,1487,286,5,1498,291,4,1497,301,2]]
 },{
  ㅂ:[[94,688,1,109,696,22,119,708,37,113,749,34,105,783,27,111,807,29,122,812,27,145,796,23,171,777,14,188,764,2],[127,757,8,144,746,18,169,731,17,193,716,5],[182,669,1,195,679,24,196,695,31,187,732,29,170,774,12,161,782,1]],
  ㅏ:[[241,644,1,257,650,23,261,665,32,244,722,32,229,773,24,217,805,2],[233,758,25,251,742,29,277,724,22,307,711,12,335,700,1]],
  ㄱ:[[151,830,6,171,837,29,209,813,24,238,804,23,252,810,35,244,833,37,224,876,32,204,919,16,191,945,1]],
  ㅌ:[[304,766,1,321,770,25,353,753,27,383,736,15,405,727,1],[344,764,27,330,795,22,318,833,18,325,850,23,346,840,24,382,815,15,416,791,1],[326,808,19,348,794,23,381,778,14,398,772,3]],
  ㅐ:[[426,736,1,439,736,18,434,758,23,424,798,23,425,822,6],[425,804,18,448,781,17,472,756,13,486,737,2],[480,694,1,492,703,21,489,726,28,476,772,24,465,830,17,460,877,9,460,904,1]],
  ㅇ:[[571,725,2,554,726,21,536,742,23,523,767,21,523,783,18,534,788,18,551,778,17,567,760,19,567,746,20,548,739,15]],
  ㅕ:[[574,734,1,592,741,16,613,727,15,645,713,9],[565,765,9,581,777,19,609,761,16,642,740,9],[650,665,1,666,679,28,657,708,29,642,744,27,626,787,19,611,818,1]],
  circle:[[619,803,2,602,819,18,583,842,23,569,872,24,572,889,23,592,885,24,619,865,25,641,842,27,649,826,23,626,817,12,602,828,4]]
 },{
  ㅂ:[[872,708,4,856,727,5,837,759,6,821,794,6,816,819,6,820,837,5,832,842,5,853,837,5,881,817,5,915,782,6,942,743,7,959,705,7,964,675,7,958,662,5,945,660,1],[828,820,4,844,800,5,870,779,5,907,756,5,946,737,5,985,726,4,1007,725,2]],
  ㅏ:[[1054,636,1,1059,637,6,1054,650,6,1030,699,5,1008,747,5,981,794,7],[981,794,7,992,774,6,1014,750,5,1053,723,5,1092,706,5,1113,701,6,1117,702,5]],
  ㄱ:[[923,841,7,945,825,6,976,809,5,1000,803,5,1017,808,6,1015,829,7,996,868,6,974,906,5,965,928,3]],
  ㅌ:[[1055,789,6,1081,775,5,1108,764,5],[1049,812,5,1072,800,5,1090,791,5,1070,813,5,1055,835,6,1060,839,6,1083,827,5,1115,805,4,1138,781,3]],
  ㅐ:[[1143,775,7,1131,796,7,1119,828,6,1129,811,6,1153,792,5,1171,776,4,1188,754,5],[1189,755,7,1174,780,7,1158,818,5,1151,848,2]],
  ㅇ:[[1223,764,6,1211,772,6,1195,792,6,1190,806,5,1196,811,5,1210,803,5,1226,785,5,1230,771,5,1224,767,5,1218,769,4]],
  ㅕ:[[1231,772,5,1258,758,5,1296,744,4,1318,732,2],[1247,787,6,1275,773,5,1299,759,4,1314,745,4],[1334,710,7,1315,737,7,1295,776,6,1274,824,4]],
  circle:[[1273,824,5,1286,820,5,1292,826,5,1285,846,6,1267,867,5,1245,882,5,1233,881,5,1232,869,5,1245,848,5,1262,831,5,1275,821,4]],
  flourish:[[1154,916,2,1146,919,5,1176,901,5,1234,873,5,1300,847,4,1365,825,4,1436,808,4,1480,806,4,1504,812,4,1511,820,4,1501,832,2]]
 }];
 // Unslanted design space. The three grids describe a leading syllable with
 // batchim, an open syllable, and a compact syllable with a round final.
 const grids=[null,
  {s:0,y:160,x:[107,314,521], lead:[[0,22,71,120],[118,4,167,120],[32,146,129,226]],open:[[0,54,76,165],[104,34,150,200]],tail:[[0,46,66,109],[76,19,133,126],[55,145,138,215]],width:207,pen:12},
  {s:.43,y:140,x:[926,1138,1312],lead:[[0,4,93,156],[135,2,212,163],[90,160,171,300]],open:[[0,88,104,179],[103,71,151,209]],tail:[[0,80,38,138],[39,38,115,164],[61,146,254,246]],width:174,pen:8},
  {s:.27,y:650,x:[104,335,555],lead:[[0,19,115,162],[135,-6,245,155],[96,154,191,295]],open:[[0,77,119,200],[114,44,194,254]],tail:[[0,75,42,138],[41,15,119,168],[74,153,142,239]],width:220,pen:25},
  {s:.5,y:635,x:[899,1132,1274],lead:[[0,25,153,207],[156,1,252,159],[127,168,214,293]],open:[[0,129,79,204],[80,119,126,213]],tail:[[0,129,27,176],[26,75,98,189],[75,185,117,247]],width:142,pen:5.6}
 ];
 // Each path is fitted only once. Retain the characteristic entry, exit
 // and pressure of the reference independently of surrounding syllables.
 function normalizeMaster(paths,g){
  const points=paths.map(p=>{
   const line=[];
   for(let j=0;j<p.length;j+=3){
    const y=p[j+1]-g.y;
    line.push([p[j]+g.s*y,y,p[j+2]]);
   }
   return line;
  });
  const all=points.flat(),xs=all.map(p=>p[0]),ys=all.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  return points.map(l=>l.map(([a,b,r])=>[(a-x)/w,(b-y)/h,r]));
 }
 const letters=grids.map((g,i)=>g&&Object.fromEntries(Object.entries(masters[i]).map(([key,a])=>[key,normalizeMaster(a,g)])));
 const scripts=[null,upright,running,brush,script];
 // Alternate strokes for open counters, vertical vowels and folded finals.
 const handforms=[null,{
  ㄱ:[[2,15,35,6,72,1,94,5,98,18,94,48,88,101]],
  ㄴ:[[3,2,5,15,7,63,9,90,22,96,69,91,101,86]],
  ㄹ:[[1,12,45,5,85,2,94,7,94,25,90,43,72,48,12,54,7,64,9,88,20,97,53,95,100,85]],
  ㅁ:[[1,7,5,27,7,72,8,96],[6,14,51,6,88,3,96,9,95,47,91,87,81,90,45,93,9,98]],
  ㅣ:[[42,1,50,9,51,32,49,79,47,100]]
 },{
  ㄱ:[[1,21,28,11,68,2,91,3,98,11,98,29,88,66,68,101]],
  ㄴ:[[8,1,9,16,4,53,3,87,11,95,41,90,87,72,105,69]],
  ㄹ:[[3,19,37,8,77,2,94,5,93,19,75,37,17,57,9,63,6,88,13,96,40,91,86,71,104,67]],
  ㅁ:[[5,7,7,22,4,73,7,98],[7,25,39,13,78,4,95,6,97,21,87,59,78,79,29,94,7,96,26,89,57,85,93,85]],
  ㅅ:[[51,0,56,13,49,35,31,64,12,87,0,96],[44,44,54,56,78,73,103,84]],
  ㅣ:[[52,0,57,7,55,24,48,55,30,104]]
 },{
  ㄴ:[[2,0,10,12,9,36,2,77,7,94,27,92,63,79,102,61]],
  ㄹ:[[2,20,33,13,82,3,95,9,84,28,47,50,11,63,12,89,28,96,74,78,103,63]],
  ㅁ:[[2,4,10,16,5,51,4,81,11,98],[6,25,43,14,88,3,97,12,90,39,76,85],[9,95,43,87,93,76]],
  ㅈ:[[0,21,26,17,79,7,101,3],[52,11,48,33,28,66,-4,99],[42,49,60,66,104,82]]
 },{
  ㄱ:[[1,31,31,15,69,3,93,4,99,16,96,40,75,79,67,103]],
  ㄴ:[[10,1,12,11,4,57,2,85,9,96,37,93,88,71,106,69]],
  ㄹ:[[1,24,38,9,79,0,94,5,86,25,54,43,9,56,2,54,18,46,49,42,44,48,13,77,11,93,31,97,76,82,103,67]],
  ㅁ:[[6,7,3,43,5,91,12,99,59,88,87,64,99,21,91,5,65,6,22,22,0,43],[8,100,37,91,75,86,104,86]],
  ㅣ:[[49,0,57,5,55,19,38,63,31,89,33,103]],
  ㅗ:[[45,0,54,6,53,27,40,79],[-4,98,31,84,72,73,102,75]],
  ㅜ:[[-3,31,36,14,84,4,100,7],[56,12,58,29,47,63,30,103]]
 }];
 function authored(style,key,terminal){
  if(key==='circle'&&!terminal&&style===2)key='ㅇ';
  if(key==='ㅒ'){
   const arms=scripts[style].ㅑ.slice(1).map(a=>a.reduce((out,x,j)=>{
    if(j%2)out.push([a[j-1]/100,x/100,grids[style].pen*.85]);
    return out;
   },[]));
   return [[[.1,.07,grids[style].pen],[.08,.4,grids[style].pen],[.04,.95,grids[style].pen*.81]],...arms,letters[style].ㅐ.at(-1)];
  }
  const m=letters[style][key];
  if(m)return m;
  const src=key==='ㅎ'||key==='ㅊ'?[ [27,-2,45,0,64,4],[1,30,50,25,100,20],
   ...(key==='ㅎ'?[[60,48,34,50,14,68,16,88,34,98,61,94,83,79,86,60,76,49,56,48]]:scripts[style][key].slice(2)) ]:
   handforms[style][key]||scripts[style][key];
  const pen=grids[style].pen;
  return src.map(p=>{
   const result=[];
   for(let j=0;j<p.length;j+=2){
    const t=j/(p.length-2);
    const width=style===1?1:style===3?(t===0?.43:t===1?.11:1.09):t===0?1.03:t===1?.42:1;
    result.push([p[j]/100,p[j+1]/100,width*pen]);
   }
   if(result.length===2){
    const [a,b]=result;
    result.splice(1,0,[(a[0]+b[0])/2,(a[1]+b[1])/2,pen]);
   }
   return result;
  });
 }
 // Compact consonants have their own counters and turns. In particular,
 // the three rails of ㄹ must remain separate at phone thumbnail size.
 const compact={
  ㅂ:[[2,3,5,18,5,60,5,90,10,97,50,93,88,88,95,83,96,42,97,0],[5,51,36,47,72,43,95,41]],
  ㅁ:[[2,5,6,20,7,65,8,98],[6,13,41,7,86,3,95,9,94,38,91,86,77,90,41,95,7,97]],
  ㅌ:[[0,13,30,9,68,4,97,1],[11,12,9,41,8,79,11,94,27,96,69,89,100,82],[8,54,48,48,91,44]],
  ㅎ:[[28,-4,45,-2,62,0],[0,30,38,26,71,23,100,22],[53,47,31,48,16,57,11,73,19,90,38,98,62,97,82,88,88,70,82,54,65,47,48,47]],
  ㅊ:[[31,1,49,2,66,5],[1,33,34,29,78,25,99,24],[54,27,51,45,39,65,20,84,0,98],[46,57,58,68,78,82,99,92]],
  ㅅ:[[53,1,53,16,47,39,34,62,14,86,0,97],[46,44,56,58,75,76,100,91]],
  ㄹ:[[1,12,33,7,74,2,91,2,96,10,95,31,90,42,76,45,37,50,12,54,6,65,7,88,13,97,36,96,70,91,100,86]],
  ㄴ:[[4,1,7,14,6,54,7,85,12,96,34,96,70,89,101,82]],
  ㅜ:[[0,13,38,8,75,4,100,4],[51,8,52,28,51,67,48,100]],
  ㅗ:[[48,0,51,17,51,58,50,90],[0,97,38,93,73,88,100,87]],
  ㅠ:[[0,13,37,8,75,4,100,4],[29,13,29,55,27,99],[73,7,74,52,71,95]],
  ㅛ:[[28,5,29,46,29,92],[71,0,72,44,72,88],[0,97,38,93,73,88,100,87]],
  ㅡ:[[0,62,34,55,74,47,100,45]],
  ㅕ:[[0,39,37,33,87,26],[1,69,47,62,87,56],[86,1,90,12,90,48,89,83,89,100]],
  ㅓ:[[0,55,41,49,89,42],[86,1,90,12,90,48,89,83,89,100]],
  ㅣ:[[44,0,51,10,52,40,50,82,48,100]],
  ㅇ:[[55,1,32,5,12,21,2,44,3,70,16,90,39,99,67,94,89,77,99,51,96,26,80,8,59,1,47,2]]
 };
 function smallForms(key,style){
  const paths=compact[key];
  if(!paths)return null;
  const brush=style===3,pen=grids[style].pen,flow=style===2||style===4;
  return paths.map((a,k)=>{
   const line=[],loop=key==='ㅇ'||(key==='ㅎ'&&k===2);
   for(let j=0;j<a.length;j+=2){
    const t=j/(a.length-2),x=a[j],y=a[j+1];
    const rise=flow?(key==='ㄹ'?7:('ㅅㅊ'.includes(key)?3:10)):0;
    const d=loop?(brush?(j===0?.55:j===a.length-2?.4:1):1):style===1?1:
     brush?(t===0?.29:t===1?.13:1.08):t===0?.91:t===1?.56:1.07;
    const curve=flow&&key==='ㅣ'?(t-.5)*(t-.5)*-17+4:0;
    const weight=flow?(style===4?1.21:1.11):1;
    line.push([(x+curve)/100,(y+rise*(.5-x/100))/100,pen*d*weight]);
   }
   return line;
  });
 }
 function compactWeight(key,w,h,style){
  const pen=grids[style].pen;
  const divisions=key==='ㅎ'?5.9:key==='ㅊ'?5.1:key==='ㄹ'?4.2:
   'ㅁㅂㅌㅍ'.includes(key)?3.6:key==='ㅇ'?3.5:1.5;
  const columns='ㅐㅒㅔㅖ'.includes(key)?3.4:'ㅁㅂㅌㅍㅇㅎ'.includes(key)?3.5:1.35;
  const bound=Math.min(h/divisions,w/columns);
  const target=style===3?Math.max(.6,Math.min(1,(w+h)/188)):1;
  return Math.min(target,bound/pen);
 }
 function compose(chars,style,previous){
  const g=grids[style],strokes=[],dense=style===3;
  const mixedName=!previous&&chars.some(ch=>/[가-힣]/.test(ch));
  let cursor=0;
  for(const [index,ch] of chars.entries()){
   const leading=index===0,last=index===chars.length-1,origin=cursor;
   if(ch===' '){cursor+=g.width*.46;continue}
   const n=ch.charCodeAt(0)-44032;
   if(n<0||n>=11172){
    // Retain account disambiguators and parenthesized names. A suffix
    // must neither disappear nor send the entire name to the old renderer.
    const mark=ch.toUpperCase();
    if(!mixedName||!/[A-Za-z0-9().-]/.test(ch)||mark.length!==1||!paths[mark])return null;
    const bracket=mark==='('||mark===')';
    const w=g.width*(bracket?.32:.49),h=bracket?223:140,top=bracket?23:76;
    for(const digits of paths[mark].split(' ')){
     const line=[];
     for(let j=0;j<digits.length;j+=2){
      const y=top+h*Number(digits[j+1])/8;
      line.push([cursor+w*Number(digits[j])/8-g.s*y,y,g.pen*(style===3?.64:.9)]);
     }
     strokes.push(line);
    }
    if(last&&style===4)put('flourish',[-68,235,w+158,318]);
    cursor+=w+g.width*.14;
    continue;
   }
   const first=initial[Math.floor(n/588)],v=vowels[Math.floor(n%588/28)],end=final[n%28],closed=end!==' ';
   const under=mixed[v]?.[0]||('ㅗㅛㅜㅠㅡ'.includes(v)?v:null),right=mixed[v]?.[1]||(!under&&v);
   const big=style!==1&&leading;
   const advance=leading?g.x[1]-g.x[0]:g.width;
   const footprint=advance+(dense&&leading&&first==='ㅂ'&&v==='ㅏ'&&closed?12:0);
   function put(key,box,pressure=1,modern=false){
    const [x,y,X,Y]=box,w=X-x,h=Y-y;
    if(pairs[key]){
     put(pairs[key][0],[x,y,x+w*.43,Y],pressure*.71,modern);
     put(pairs[key][1],[x+w*.56,y,X,Y],pressure*.71,modern);return;
    }
    const crowded=key==='ㅎ'||key==='ㅊ';
    const thin=crowded?Math.min(1,h/(g.pen*(dense?5.4:5.6))):1;
    const factor=modern?pressure*compactWeight(key,w,h,style):pressure*thin*(dense?Math.min(1.05,Math.max(.51,(w+h)/165)):1);
    const forms=(modern&&smallForms(key,style))||authored(style,key,last);
    for(const path of forms){
     strokes.push(path.map(([u,v,r])=>{
      const a=x+u*w,b=y+v*h;
      return [origin+a-g.s*b,b,r*factor];
     }));
    }
   }

   // Keep the r274 geometry solely for validating signatures already in flight.
   if(previous){
    const rhythm=index>0&&!last?[-2,5,-4,6][index%4]:0;
    const two='ㅐㅒㅔㅖ'.includes(v),round=first==='ㅇ';
    let top=leading?g.lead[1][1]:g.tail[1][1],bottom=leading?g.lead[2][3]:g.tail[2][3];
    if(style===1){top=8;bottom=224}
    const w=advance*(style===1?.8:style===3?.83:.85);
    if(under){
     const mix=!!right;
     const bodyW=w*(mix?.64:1),height=bottom-top,base=closed?.57:.9;
     const y=top+(closed?.025:.06)*height+rhythm;
     const headH=base*height*(first==='ㅎ'?.57:.50);
     const midW=round?.46:first==='ㅎ'?.65:.71;
     const gap=first==='ㅎ'?height*.058:height*.065;
     const midY=y+headH+gap;
     put(first,[bodyW*(1-midW)/2,y,bodyW*(1+midW)/2,y+headH],(mix||first==='ㅎ')?.78:.95);
     put(under,[0,midY,bodyW,midY+height*base*.32],dense&&closed?.73:.86);
     if(mix)put(right,[bodyW+w*.095,top,w*1.06,top+height*(closed?.56:.94)],.83);
    }else if(!closed){
     const [a,b]=g.open;
     const topY=big?top+9:b[1],botY=big?bottom-18:b[3],h=botY-topY;
     const openScale=big?(advance/g.width):1;
     const leftArms=v==='ㅔ'||v==='ㅖ';
     const ax=two?a[2]*openScale*(leftArms?(style===1?1:.8):first==='ㅌ'?1:.82):w*(v==='ㅣ'?.66:.54);
     const vx=two?b[0]*openScale*(leftArms?(style===1?.91:.96):first==='ㅌ'?1:1.04):w*(v==='ㅣ'?.77:.69);
     const ay=topY+(a[1]-b[1])/(b[3]-b[1])*h;
     const by=topY+(a[3]-b[1])/(b[3]-b[1])*h;
     const tail=two?b[2]*openScale*(leftArms?1.09:1):w;
     if(round)put('ㅇ',[3,ay+h*.08,ax,by-h*.05],.97);
     else put(first,[0,ay,ax,by],two&&first!=='ㅌ'?.9:1);
     put(v,[vx,topY,tail,botY],1);
    }else{
     const unit=leading?g.lead:g.tail,hh=bottom-top;
     const isBack='ㅓㅕㅔㅖ'.includes(v),front='ㅏㅑ'.includes(v);
     const rw=two?.48:v==='ㅣ'?.18:isBack?.43:.32;
     const baseW=w*(1-rw-.105);
     let cbox=[0,top+hh*.09,baseW,top+hh*.50];
     let vbox=[w*(1-rw),top,w,top+hh*.55];
     if(first==='ㅂ'&&front){
      cbox=unit[0];vbox=unit[1];
      if(!leading){cbox=[0,top+hh*.09,w*.56,top+hh*.51];vbox=[w*.68,top,w,top+hh*.55]}
     }else if(round&&isBack&&!two&&!leading){
      cbox=unit[0];vbox=unit[1];
     }else if(round){
      cbox=[baseW*.08,top+hh*.115,baseW*.95,top+hh*.46];
     }
     if(first==='ㅎ')cbox[1]-=7;
     put(first,cbox,two?.85:1);put(v,vbox,two?.87:1);
    }
    if(closed){
     const height=bottom-top;
     if(end==='ㅇ'){
      let box=leading?[w*.29,top+height*.64,w*.82,bottom]:g.tail[2];
      if(style===2&&last)box=under?[46,top+height*.63,247,bottom]:g.tail[2];
      else if(style===2&&!last&&!leading)box=[w*.28,top+height*.65,w*.78,bottom];
      if(style===4&&!leading&&under)box=[w*.40,top+height*.66,w*.81,bottom];
      put('circle',box);
     }else if(end==='ㄱ'&&leading&&!under)put('ㄱ',g.lead[2]);
     else{
      const folded=end==='ㄹ'||end==='ㅎ';
      const left=style===1?.16:style===4?.33:.26;
      put(end,[w*left,top+height*(folded?.63:.68),w*(style===1?.88:.98),bottom],folded?.76:.94);
     }
    }
    // Carry the last stroke out along the writing direction in the running hand.
    if(last&&style===2&&end!=='ㅇ'){
     const stroke=strokes.at(-1),[x,y,d]=stroke.at(-1);
     if('ㄴㄹㅁㄷ'.includes(end)||(!closed&&'ㅏㅑㅗㅛㅡ'.includes(v))){
      stroke.at(-1)[2]=Math.max(5,d);
      stroke.push([x+33,y-14,5],[x+76,y-25,4.4],[x+103,y-26,3.6],[x+111,y-21,1.3]);
     }else if(!closed||end==='ㄱ'){
      stroke.push([x-10,y+17,4.4],[x-6,y+22,4.6],[x+20,y+12,4.2],[x+63,y-10,3.9],[x+111,y-24,3.2],[x+135,y-23,1]);
     }
    }
    if(last&&style===4)put('flourish',[14,171,330,284]);
    cursor+=footprint;
    continue;
   }
   // Start with a natural height for the whole syllable. Allocate the lower
   // band to the final, then split the remaining space between the initial
   // and vowel. Keep room for a full downward stroke in ㅜ and ㅠ.
   const round=first==='ㅇ',stacked=first==='ㅎ'||first==='ㅊ';
   const twin='ㅐㅒㅔㅖ'.includes(v),back='ㅓㅕㅔㅖ'.includes(v);
   const folded=end==='ㄹ'||end==='ㅎ'||!!pairs[end];
   const flowing=style===2||style===4;
   const w=advance*(style===1?.79:dense?.82:.84);
   let top=big?5:[0,9,33,13,57][style],bottom=big?288:[0,223,247,245,250][style];
   if(!closed&&!leading){top+=style===1?16:19;bottom-=style===1?15:16}
   if(!closed&&big)bottom-=19;
   const H=bottom-top,base=closed?(folded?.602:.665):1;
   const low=top+H*base;
   const penGap=Math.max(H*.093,g.pen*(dense?1.03:1.33));
   const cap=closed?low-penGap:bottom;
   const h=cap-top;
   const wideTop=leading&&first==='ㅂ'&&v==='ㅏ'&&end==='ㄱ';
   const tallOpen=!leading&&!closed&&first==='ㅌ'&&v==='ㅐ';
   const roundEnd=!leading&&round&&v==='ㅕ'&&end==='ㅇ';
   if(wideTop){
    put(first,g.lead[0]);put(v,g.lead[1]);
   }else if(tallOpen){
    put(first,g.open[0]);put(v,g.open[1]);
   }else if(roundEnd){
    put(first,g.tail[0]);put(v,g.tail[1]);
   }else if(under){
    const mix=!!right,bodyW=w*(mix?.637:1);
    const up='ㅗㅛ'.includes(under),bar=under==='ㅡ';
    const head=bar?.68:stacked?.54:.465;
    const headWidth=Math.min(bodyW*(round?.55:stacked?.66:.73),h*head*(round?1.35:2));
    const x=(bodyW-headWidth)/2;
    put(first,[x,top,x+headWidth,top+h*head],.97,true);
    const mid=top+h*(bar?.75:head+(dense&&closed?.135:.111));
    const stem=closed&&end==='ㄴ'&&!up&&!bar?penGap*.58:0;
    put(under,[0,mid,bodyW,cap+stem],dense&&closed?.82:.96,true);
    if(mix)put(right,[bodyW+w*.105,top,w*1.06,cap],.86,true);
   }else{
    const split=twin?.55:v==='ㅣ'?.83:back?.605:.68;
    const gap=dense?.146:flowing?.112:.123;
    const headW=w*(split-gap),offset=round?headW*.025:0;
    const headH=Math.min(h*(stacked?.95:round?.76:.8),round?headW*1.06:stacked?headW*1.75:h);
    const y=top+(h-headH)*.43;
    put(first,[offset,y,headW,y+headH],twin?.91:1,true);
    put(v,[w*split,top,w,cap],twin?.9:1,true);
   }
   if(closed){
    if(end==='ㅇ'){
     if(roundEnd)put('circle',g.tail[2]);
     else if(style===2&&last)put('circle',[w*.28,low,w*1.66,bottom]);
     else put('ㅇ',[w*.263,low,w*.795,bottom],.98,true);
    }else if(wideTop)put('ㄱ',g.lead[2]);
    else{
     const start=style===1?.145:under?.159:.218;
     const width=style===1?.885:flowing?.956:.934;
     put(end,[w*start,low,w*width,bottom],folded?.86:.97,true);
    }
   }
   if(last&&style===2&&end!=='ㅇ'){
    const stroke=strokes.at(-1),[x,y,d]=stroke.at(-1);
    if('ㄴㄹㅁㄷ'.includes(end)||(!closed&&'ㅏㅑㅗㅛㅡ'.includes(v))){
     stroke.at(-1)[2]=Math.max(5,d);
     stroke.push([x+32,y-9,5],[x+65,y-17,4.4],[x+91,y-19,3.6],[x+102,y-15,1.3]);
    }else if(!closed||end==='ㄱ'){
     stroke.push([x-9,y+19,4.4],[x-3,y+25,4.6],[x+24,y+15,4.2],[x+67,y-5,3.9],[x+104,y-16,3.2],[x+124,y-15,1]);
    }
   }
   if(last&&style===4)put('flourish',roundEnd?[14,171,330,284]:[15,205,292,308]);
   cursor+=footprint;
  }
  return strokes;
 }
 // Preserve pen pressure in the signed coordinates themselves. Three copies
 // of the first point and a closed contour distinguish these from polylines.
 function isOutline(ink){
  return !!ink.length&&ink.every(p=>p.length>=16&&p[0]===p[2]&&p[1]===p[3]&&p[0]===p[4]&&p[1]===p[5]&&p[0]===p.at(-2)&&p[1]===p.at(-1));
 }
 function paintOutlines(ctx,ink){
  if(!isOutline(ink))return false;
  ctx.save();ctx.fillStyle='#0c1136';
  for(const p of ink){
   ctx.beginPath();ctx.moveTo(p[0],p[1]);
   for(let i=6;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);
   ctx.closePath();ctx.fill();
  }
  ctx.restore();return true;
 }
 function contour(line,steps,dry){
  const samples=[];
  for(let i=0;i<line.length-1;i++){
   const prev=line[i-1]||line[i],next=line[i+2]||line[i+1];
   for(let k=0;k<steps;k++){
    const t=k/steps;
    samples.push(line[i].map((q,j)=>{
     const p=prev[j],r=line[i+1][j],s=next[j];
     return q+.5*t*((r-p)+t*((2*p-5*q+4*r-s)+t*(3*(q-r)+s-p)));
    }));
   }
  }
  samples.push(line.at(-1));
  const left=[],right=[],start=[],end=[];
  for(let i=0;i<samples.length;i++){
   const [x,y,d]=samples[i],a=samples[i-1]||samples[i],b=samples[i+1]||samples[i];
   const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.sqrt(dx*dx+dy*dy)||1;
   const r=Math.max(.32,d/2),ux=dx/len,uy=dy/len;
   const point=(v,t=0)=>[x-uy*v+ux*t,y+ux*v+uy*t];
   const grain=dry?Math.min(.88,r*.18):0;
   left.push(point(r+grain*((i*13)%17-8)/8));
   right.push(point(-r+grain*((i*7)%13-6)/6));
   if(i===0||i===samples.length-1){
    const arc=i?end:start,sign=i?1:-1;
    for(const [v,t] of [[.866,.5],[.5,.866],[0,1],[-.5,.866],[-.866,.5]])arc.push(point(sign*v*r,sign*t*r));
   }
  }
  return [...left,...end,...right.reverse(),...start];
 }
 function generate(name,style){return inkFor(name,style,false)}
 function inkFor(name,style,previous){
  const chars=Array.from(String(name||'').normalize('NFC').trim().replace(/\s+/g,' '));
  if(!chars.length||chars.length>16||!Number.isInteger(style)||style<1||style>4)return [];
  const lines=compose(chars,style,previous);
  if(!lines||lines.length>64)return r273Generate(name,style);
  const segments=lines.reduce((sum,p)=>sum+p.length-1,0);
  const steps=Math.min(7,Math.floor((3500-15*lines.length)/(2*segments)));
  if(steps<1)return r273Generate(name,style);
  const paths=lines.map(l=>contour(l,steps,style===3));
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const path of paths)for(const [x,y] of path){
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  const scale=Math.min(936/(right-left),408/(bottom-top));
  return paths.map(path=>{
   const p=[];
   for(const [x,y] of path)p.push(Math.round(500+(x-(left+right)/2)*scale),Math.round(230+(y-(top+bottom)/2)*scale));
   return [p[0],p[1],p[0],p[1],...p,p[0],p[1]];
  });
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
  if(!validInk(ink))return false;
  if(style===0)return true;
  const recorded=JSON.stringify(ink);
  return recorded===JSON.stringify(generate(name,style))||recorded===JSON.stringify(inkFor(name,style,true))||recorded===JSON.stringify(r273Generate(name,style))||recorded===JSON.stringify(legacyGenerate(name,style));
 }
 const consent='문서 내용을 확인했으며 직접 그리거나 본인 이름으로 선택한 서명과 서명 시각을 이 문서에 전자서명 기록으로 보관하는 데 동의합니다.';
 root.ENLSignature=Object.freeze({generate,validInk,matches,consent,isOutline,paintOutlines});
})(globalThis);
