// Local preview only. No Telegram backend, relay or public bind.
import {createServer} from "node:http";
import {readFile,lstat} from "node:fs/promises";
import {resolve,extname,sep,dirname} from "node:path";
import {fileURLToPath} from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../web/browser-dist");
const MIME={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",
".mjs":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",
".wasm":"application/wasm",".json":"application/json; charset=utf-8",
".webmanifest":"application/manifest+json",".png":"image/png",".ico":"image/x-icon"};
export function createBrowserPreview({directory=root,apiHandler=null}={}){
  const base=resolve(directory);
  return createServer(async(req,res)=>{
    if(apiHandler && new URL(req.url,"http://localhost").pathname==="/api/web3")
      return apiHandler(req,res);
    const send=(code,message)=>{res.writeHead(code,{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"});res.end(message);};
    if(req.method!=="GET"&&req.method!=="HEAD")return send(405,"Method not allowed");
    let path;
    try{
      const u=new URL(req.url,"http://localhost");
      if(u.search||/%2f|%5c|%00/i.test(u.pathname))return send(400,"Invalid URL");
      path=resolve(base,"."+decodeURIComponent(u.pathname==="/"?"/index.html":u.pathname));
    }catch{return send(400,"Invalid path");}
    if(path!==base && !path.startsWith(base+sep))return send(403,"Forbidden");
    try{
      const info=await lstat(path);
      if(!info.isFile() || info.isSymbolicLink())return send(403,"Forbidden");
      const content=await readFile(path);
      res.writeHead(200,{
        "Content-Type":MIME[extname(path)]||"application/octet-stream",
        "Cache-Control":"no-store",
        "X-Content-Type-Options":"nosniff",
        "Referrer-Policy":"no-referrer",
        "X-Frame-Options":"DENY",
        "Cross-Origin-Resource-Policy":"same-origin"
      });
      res.end(req.method==="HEAD"?undefined:content);
    }catch{return send(404,"Not found");}
  });
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.DYRAK_WEB_PORT||8080);
  if(!Number.isSafeInteger(port)||port<1024||port>65535)throw Error("Invalid local preview port");
  createBrowserPreview().listen(port,"127.0.0.1",()=>{
    console.log("dyrakDGram Web local preview: http://127.0.0.1:"+port);
  });
}
