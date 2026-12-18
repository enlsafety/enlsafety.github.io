// Run in the PDF worker's own realm, including older mobile WebViews.
if(!Uint8Array.prototype.toHex)Object.defineProperty(Uint8Array.prototype,'toHex',{
 configurable:true,writable:true,value(){return Array.from(this,b=>b.toString(16).padStart(2,'0')).join('')}
});
if(!Map.prototype.getOrInsertComputed)Object.defineProperty(Map.prototype,'getOrInsertComputed',{
 configurable:true,writable:true,value(key,create){if(!this.has(key))this.set(key,create(key));return this.get(key)}
});
export {WorkerMessageHandler} from './assets/vendor/pdfjs-5.6.205/pdf.worker.mjs';
