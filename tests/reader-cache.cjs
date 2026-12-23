'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
for(const file of ['pwa-push-v418.js','approval-sheet-v486.js','management-approval-v448.js']){
 const src=fs.readFileSync(file,'utf8');
 assert.doesNotMatch(src,/enlIncidentReaderList|enlPeekIncidentReaders|view_list|data-hq-readers|data-reader-person|includeHqReaders/,file);
}
console.log('PASS no HQ reader lookup, prefetch, cache or reader table in incident reports');
