// Build the real static browser client from the desktop UI. Self-host TDWeb.
import {cpSync,existsSync,readFileSync,writeFileSync,mkdirSync,rmSync,readdirSync} from "node:fs";
import {resolve,dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const repo=resolve(dirname(fileURLToPath(import.meta.url)),"..");
function collect(dir){
  const found=[];
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const path=join(dir,entry.name);
    if(entry.isDirectory())found.push(...collect(path));
    else if(entry.isFile())found.push(path);
  }
  return found;
}
export function buildBrowser({vendor=join(repo,"web/browser/node_modules/tdweb/dist"),
  qrGenerator=join(repo,"web/browser/node_modules/qrcode-generator/qrcode.js"),
  output=join(repo,"web/browser-dist")}={}){
  const source=join(repo,"web/app"),runtime=join(vendor,"tdweb.js");
  if(!existsSync(runtime))throw Error("Install browser dependencies: npm install --prefix web/browser --ignore-scripts");
  if(!existsSync(qrGenerator))throw Error("Local QR generator missing; cannot expose a fake QR login");
  const files=collect(vendor);
  if(!files.some(path=>/\.wasm$/i.test(path)))throw Error("TDWeb WASM missing; cannot pretend this is a functional browser client");
  rmSync(output,{recursive:true,force:true});
  mkdirSync(output,{recursive:true});
  cpSync(source,output,{recursive:true});
  // TDWeb 1.8.0's webpack publicPath is empty, so new Worker("hash.worker.js")
  // resolves against the DOCUMENT URL, not the tdweb.js URL.
  // Keep ALL worker and WASM assets beside the generated index.html.
  cpSync(vendor,output,{recursive:true,force:true});
  // QR login tokens are drawn offline. Never send them to third-party QR services.
  cpSync(qrGenerator,join(output,"qr_generator.js"));
  cpSync(join(repo,"src-tauri/icons/icon.png"),join(output,"icon.png"));
  const sourceHtml=readFileSync(join(source,"index.html"),"utf8");
  const anchor='<script type="module" src="app.js"></script>';
  const qrAnchor='<script defer src="qr_login.js"></script>';
  if(!sourceHtml.includes(anchor) || !sourceHtml.includes(qrAnchor))
    throw Error("Desktop auth entry point changed; update browser build explicitly");
  const html=sourceHtml
    .replace(qrAnchor,'<script defer src="qr_generator.js"></script>\n'+qrAnchor)
    .replace(anchor,'<script defer src="tdweb.js"></script>\n<script type="module" src="browser_bootstrap.js"></script>')
    .replace('<title>dyrakDGram | Telegram</title>','<title>dyrakDGram Web | Telegram</title>\n<link rel="manifest" href="manifest.webmanifest">')
    .replace('<header><strong>✦ dyrakDGram</strong>','<p id="browser-notice" class="browser-notice" role="status">🌐 Браузърна версия: зареждане на TDWeb…</p>\n<header><strong>✦ dyrakDGram Web</strong>')
    .replace('TDLib • експериментална версия','TDWeb • браузърна alpha версия')
    .replace('<p class="hint">Нужна е при всяко стартиране.','<p class="hint" id="desktop-db-hint">Нужна е при всяко стартиране.')
    .replace('</head>','<link rel="icon" type="image/png" href="icon.png">\n<meta name="theme-color" content="#101f32">\n</head>');
  writeFileSync(join(output,"index.html"),html,"utf8");
  const manifest={
    id:"./",start_url:"./",scope:"./",display:"standalone",
    name:"dyrakDGram Web",short_name:"dyrakDGram",
    description:"Telegram клиент чрез TDLib WebAssembly, без собствен backend",
    lang:"bg",background_color:"#0c1523",theme_color:"#101f32",
    icons:[{src:"icon.png",sizes:"256x256",type:"image/png",purpose:"any"}]
  };
  writeFileSync(join(output,"manifest.webmanifest"),JSON.stringify(manifest,null,2)+"\n");
  return {output,asset_count:files.length,wasm_assets:files.filter(p=>/\.wasm$/i.test(p)).length};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{console.log(JSON.stringify(buildBrowser()));}
  catch(error){console.error("Browser build blocked:",error.message);process.exitCode=1;}
}
