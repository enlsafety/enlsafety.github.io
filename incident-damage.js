// The form type stays person/property. Only reporting buckets are mutually exclusive.
(()=>{
  'use strict';
  const customer=/고객(?!사(?!고)|센터|지원|응대|관리|서비스)|내장객|이용객|방문객/;
  function bucket(i){
    const d=i?.reportDetails||{},type=i?.category;
    if(type==='customer')return 'customer';
    if(type!=='person'&&type!=='property')return 'other';
    if(d.damageParty==='general')return type;
    if(d.damageParty==='customer')return 'customer';
    // Older reports have no selection. Never classify on the accident narrative.
    const values=type==='person'?[d.injuredName||i.injuredName,d.job||i.job]:[d.damagedItem||i.damagedItem];
    return values.some(v=>customer.test(v||''))?'customer':type;
  }
  function impact(i){
    if(bucket(i)!=='customer')return '';
    const d=i.reportDetails||{},count=d.customerCount;
    if(i.category==='person')return count?'고객 '+count+'명':'고객';
    return [d.damagedItem,count?count+'개':''].filter(Boolean).join(' ');
  }
  globalThis.ENLDamage={bucket,impact};
})();
