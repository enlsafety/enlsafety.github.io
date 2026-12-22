'use strict';
const assert=require('node:assert/strict');
require('../signature-model.js');
const {generate,matches,validInk}=ENLSignature;
const people=['박태영','홍길동','이서윤','박하늘','류','김민수','황혜원','최연우','가나다라','홍 길동','Kim Park','ALEX-10','김예진','오세훈','선우준혁','김정희','강하영','김해린','깊이','양진욱','윤상혁','주혜경','곽성환','이서연','장인호','최지아','김준기','박승훈','정수빈','문채원','윤지우','이하나','김현','이영준','박지혜','민지호','성지후','한실연','조상훈','김승훈A','김승훈B','이서윤12','김민수 (이하나)'];
for(const person of people){
 const variants=new Set();
 for(let s=1;s<=4;s++){
  const a=generate(person,s);
  if(/[가-힣]/.test(person))assert.ok(ENLSignature.isOutline(a),person+' pressure');
  assert.ok(validInk(a),person+' '+s);
  assert.ok(matches(person,s,a));
  assert.ok(matches(person.normalize('NFD'),s,a));
  assert.ok(!matches(person+'가',s,a));
  assert.ok(!matches(person,1+s%4,a));
  variants.add(JSON.stringify(a));a[0][0]++;
  assert.ok(!matches(person,s,a));
 }
 assert.equal(variants.size,4);
}
assert.ok(!matches('a',5,generate('a',1)));
assert.ok(matches('자필',0,[[100,110,220,120]]));
// Style 1 retains independent strokes. Styles 2–4
// use a single closed outline per letter, including its inner counters.
const bounds=p=>{
 const ys=p.filter((_,i)=>i%2===1);
 return {top:Math.min(...ys),bottom:Math.max(...ys)};
};

for(let s=1;s<=4;s++){
 if(s>=2){
  for(const name of ['박승훈','박상훈','이실연','박태영','황'.repeat(16),'뛟'.repeat(16),'황혜원','곽성환','이서윤12','홍 길동','김민수 (이하나)','똠뷁힣']){
   const glyphs=generate(name,s);
   assert.equal(glyphs.length,name.replaceAll(' ','').length);
   assert.ok(ENLSignature.isOutline(glyphs));
   const xs=glyphs.map(p=>p.filter((_,i)=>i%2===0));
   for(let i=1;i<xs.length;i++)assert.ok(Math.max(...xs[i-1])<Math.min(...xs[i]),name+' separate letters '+s);
  }
  assert.ok(!matches('김승훈B',s,generate('김승훈A',s)));
  continue;
 }
 const [tick,rail,oval,cross,stem,base]=generate('박승훈',s).slice(-6).map(bounds);
 assert.ok(tick.bottom<rail.top&&oval.bottom<cross.top,'훈 stacked ㅎ and ㅜ '+s);
 assert.ok(stem.bottom-cross.bottom>=40&&stem.bottom<base.bottom-45,'훈 visible ㅜ stem and ㄴ '+s);
 const [, ,vertical,turns,ring,arm1,arm2,upright,foot]=generate('이실연',s).slice(-9).map(bounds);
 assert.ok(vertical.bottom<turns.top&&turns.bottom-turns.top>92,'실 ㄹ spacing '+s);
 assert.ok(arm1.bottom<arm2.top&&ring.bottom<foot.top&&upright.bottom<foot.top,'연 vowel and final '+s);
 assert.ok(!matches('김승훈B',s,generate('김승훈A',s)));
}
for(let n=0;n<11172;n++){
 const ch=String.fromCharCode(44032+n);
 for(let s=1;s<=4;s++){
  for(const name of [ch+'지수','김'+ch+'영','한지'+ch]){
   const ink=generate(name,s);
   assert.ok(validInk(ink)&&ENLSignature.isOutline(ink),name+' '+s);
  }
 }
}
console.log('PASS four variants, name/ink binding, direct input, component spacing and all 11172 Hangul syllables in three positions');
