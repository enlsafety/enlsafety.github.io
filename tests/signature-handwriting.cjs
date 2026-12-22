'use strict';
const assert=require('node:assert/strict');
require('../signature-model.js');
const {generate,matches,validInk}=ENLSignature;
const people=['박태영','홍길동','이서윤','박하늘','류','김민수','황혜원','최연우','가나다라','홍 길동','Kim Park','ALEX-10','김예진','오세훈','선우준혁','김정희','강하영','김해린','깊이','양진욱','윤상혁','주혜경','곽성환','이서연','장인호','최지아','김준기','박승훈','정수빈','문채원','윤지우','이하나','김현','이영준','박지혜','민지호','성지후'];
for(const person of people){
 const variants=new Set();
 for(let s=1;s<=4;s++){
  const a=generate(person,s);
  if(/^[가-힣 ]+$/.test(person))assert.ok(ENLSignature.isOutline(a),person+' pressure');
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
for(let n=0;n<11172;n++){
 const ch=String.fromCharCode(44032+n);
 for(let s=1;s<=4;s++){
  const ink=generate('김'+ch+'영',s);
  assert.ok(validInk(ink)&&ENLSignature.isOutline(ink),ch+' '+s);
 }
}
console.log('PASS four variants, name/ink binding, direct input, all 11172 Hangul syllables');
