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
 function generate(name,style){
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
  return recorded===JSON.stringify(generate(name,style))||recorded===JSON.stringify(legacyGenerate(name,style));
 }
 const consent='문서 내용을 확인했으며 직접 그리거나 본인 이름으로 선택한 서명과 서명 시각을 이 문서에 전자서명 기록으로 보관하는 데 동의합니다.';
 root.ENLSignature=Object.freeze({generate,validInk,matches,consent});
})(globalThis);
