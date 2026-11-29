// GitHub Pages project URL: /dyrakDGram/ is the origin-relative ROOT of this bundle.
// Never copy the repository, Tauri binaries, credentials, custom domains, or plugins.
import {createHash} from "node:crypto";
import {cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync,
        rmSync, statSync, writeFileSync} from "node:fs";
import {dirname, join, relative, resolve, sep} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const REPOSITORY=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const REQUIRED=[
  "index.html","browser_bootstrap.js","browser_runtime.js","app.js",
  "tdweb.js","i18n_packs.js","qr_generator.js","qr_login.js",
  "manifest.webmanifest","icon.png",
];
const CONTROLLED_CSP=[
  "default-src 'none'","base-uri 'none'","object-src 'none'",
  "form-action 'self'","script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "connect-src 'self' https://*.telegram.org wss://*.telegram.org",
  "style-src 'self'","img-src 'self' data: blob:",
  "font-src 'self' data:","manifest-src 'self'","media-src 'self' blob:",
].join("; ");
const PRIVATE_PATH=/(^|\/)(?:CNAME|\.env(?:\..*)?|\.git|node_modules|src-tauri|session(?:s)?|tdlib(?:-database)?\.db|.*\.(?:sqlite|sqlite3|db|pem|key|p12|pfx|py))$/i;

function filesUnder(dir){
  const items=[];
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const full=join(dir,entry.name);
    if(entry.isSymbolicLink() || (!entry.isDirectory() && !entry.isFile())){
      throw Error("Untrusted link or special file in browser bundle: "+entry.name);
    }
    if(entry.isDirectory())items.push(...filesUnder(full));
    else items.push(full);
  }
  return items;
}

export function stageGithubPages({source=join(REPOSITORY,"web/browser-dist"),
    output=join(REPOSITORY,"web/pages-dist")}={}){
  source=resolve(source);output=resolve(output);
  if(output===source || output.startsWith(source+sep) ||
     source.startsWith(output+sep) ||
     output===REPOSITORY || output===join(REPOSITORY,"web")){
    throw Error("Refusing unsafe GitHub Pages output path");
  }
  if(!existsSync(source) || !lstatSync(source).isDirectory()){
    throw Error("TDWeb browser-dist does not exist; build the real WASM client first");
  }
  const files=filesUnder(source);
  const paths=files.map(path=>relative(source,path).split(sep).join("/"));
  for(const path of REQUIRED)if(!paths.includes(path)){
    throw Error("Missing required TDWeb browser file: "+path);
  }
  if(!paths.some(path=>path.endsWith(".wasm") && statSync(join(source,path)).size>0) ||
     !paths.some(path=>/\.worker\.js$/i.test(path) && statSync(join(source,path)).size>0)){
    throw Error("Missing real TDWeb WebAssembly or worker: refusing HTML-only publication");
  }
  for(const path of paths)if(PRIVATE_PATH.test(path) ||
     path.startsWith("/") || path.includes("..")){
    throw Error("Private file would enter public GitHub Pages artifact: "+path);
  }
  const sourceHTML=readFileSync(join(source,"index.html"),"utf8");
  if(!sourceHTML.includes('src="tdweb.js"') ||
     !sourceHTML.includes('src="browser_bootstrap.js"') ||
     !sourceHTML.includes("</head>") ||
     /<base\b|http-equiv=["']Content-Security-Policy/i.test(sourceHTML)){
    throw Error("Browser HTML is not the vetted relative-path TDWeb entry point");
  }
  const manifest=JSON.parse(readFileSync(join(source,"manifest.webmanifest"),"utf8"));
  if(manifest.start_url!=="./" || manifest.scope!=="./" || manifest.id!=="./"){
    throw Error("PWA scope must stay within /dyrakDGram/ on GitHub Pages");
  }
  rmSync(output,{recursive:true,force:true});
  mkdirSync(output,{recursive:true});
  cpSync(source,output,{recursive:true,force:true});
  // GitHub Pages has no configurable CSP response headers. Meta CSP enforces
  // script/worker/network restrictions, but cannot enforce frame-ancestors.
  const additions=[
    '<meta http-equiv="Content-Security-Policy" content="'+CONTROLLED_CSP+'">',
    '<meta name="referrer" content="no-referrer">',
    '<meta name="robots" content="noindex,nofollow">',
  ].join("\n");
  // Meta CSP must be parsed BEFORE any executable script tags.
  writeFileSync(join(output,"index.html"),
    sourceHTML.replace(/<head(?:\s[^>]*)?>/i,match=>match+"\n"+additions),"utf8");
  writeFileSync(join(output,".nojekyll"),"");
  if(existsSync(join(output,"CNAME")))throw Error("Unexpected custom domain in GitHub Pages output");
  const critical=paths.filter(path=>[
    "index.html","tdweb.js","browser_bootstrap.js","browser_runtime.js",
    "i18n_packs.js","qr_generator.js","qr_login.js","manifest.webmanifest",
  ].includes(path) || /\.worker\.js$|\.wasm$/i.test(path));
  const listing={
    schema_version:1,
    target:"https://biramentv-ux.github.io/dyrakDGram/",
    source_commit:process.env.GITHUB_SHA||null,
    assets:critical.sort().map(path=>{
      const bytes=readFileSync(join(output,path));
      return {path,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")};
    }),
  };
  writeFileSync(join(output,"browser-assets.json"),JSON.stringify(listing,null,2)+"\n");
  return {target:listing.target,files:paths.length,
    wasm_files:paths.filter(path=>path.endsWith(".wasm")).length,
    workers:paths.filter(path=>/\.worker\.js$/i.test(path)).length};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try {console.log(JSON.stringify(stageGithubPages()));}
  catch(error){console.error("GitHub Pages staging blocked:",error.message);process.exitCode=1;}
}
