// Static, first-party module Worker. Only pure in-place WASM text transformations.
// No Telegram handles, DOM, file/network APIs or JS callbacks are supplied to the plugin.
import {validateWasmBinary} from './signed_wasm_extensions.js';
const utf8=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true});
self.onmessage=async({data})=>{
  try{
    if(!data||!(data.wasm instanceof ArrayBuffer)||typeof data.text!=='string')
      throw Error('Невалидна задача.');
    const bytes=new Uint8Array(data.wasm);
    if(utf8.encode(data.text).length>1024)throw Error('Твърде дълъг вход.');
    validateWasmBinary(bytes);
    const module=await WebAssembly.compile(bytes);
    if(WebAssembly.Module.imports(module).length!==0)
      throw Error('Импортите са забранени.');
    const exports=WebAssembly.Module.exports(module);
    if(exports.length!==2||!exports.some(x=>x.name==='memory'&&x.kind==='memory')||
        !exports.some(x=>x.name==='transform'&&x.kind==='function'))
      throw Error('Изискват се само memory и transform.');
    const instance=await WebAssembly.instantiate(module,{});
    const memory=instance.exports.memory, transform=instance.exports.transform;
    if(!(memory instanceof WebAssembly.Memory)||typeof transform!=='function'||
        memory.buffer.byteLength>16*65536||memory.buffer.byteLength<8192)
      throw Error('Непозволена WASM памет.');
    const input=utf8.encode(data.text);
    const offset=4096, capacity=4096;
    new Uint8Array(memory.buffer,offset,capacity).fill(0);
    new Uint8Array(memory.buffer,offset,input.byteLength).set(input);
    const length=transform(offset,input.byteLength);
    if(!Number.isInteger(length)||length<0||length>capacity||
        memory.buffer.byteLength>16*65536)
      throw Error('Невалиден резултат или памет.');
    const result=decoder.decode(new Uint8Array(memory.buffer,offset,length));
    self.postMessage({ok:true,text:result});
  }catch(err){
    self.postMessage({ok:false,error:String(err?.message||'Изпълнението е отказано.').slice(0,180)});
  }
};
