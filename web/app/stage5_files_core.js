// Stage 5A: user-selected, in-memory local file/media tools.
// Metadata-only registry; File/Blob bytes remain in the private UI map.
// No TDLib API, filesystem traversal, persistence or network capability.
export const STAGE5_IDS=Object.freeze([
  "legacy-028","legacy-051","legacy-052","legacy-059","legacy-060"
]);
export const FILE_LIMIT=12;
export const SINGLE_FILE_LIMIT=24*1024*1024;
export const TOTAL_FILE_LIMIT=96*1024*1024;
const mediaMime=Object.freeze({
  audio:Object.freeze(["audio/mpeg","audio/mp4","audio/wav","audio/ogg","audio/webm"]),
  video:Object.freeze(["video/mp4","video/webm","video/ogg"]),
  image:Object.freeze(["image/jpeg","image/png","image/webp"])
});
export const IMAGE_OUTPUT_TYPES=Object.freeze(["image/png","image/jpeg","image/webp"]);
const TYPES=new Set(Object.values(mediaMime).flat());
export function fileKind(type){
  if(typeof type!=="string")return "other";
  const normalized=type.trim().toLowerCase();
  for(const [kind,mimes] of Object.entries(mediaMime)){
    if(mimes.includes(normalized))return kind;
  }
  return "other";
}
function metadata(file){
  if(!file || typeof file!=="object")throw new Error("Missing file");
  const name=file.name,size=file.size,mime=typeof file.type==="string"?file.type.toLowerCase():"";
  if(typeof name!=="string"||![...name].length||[...name].length>120||
     name==="."||name===".."||/[\/\\\u0000-\u001f\u007f]/u.test(name))
    throw new Error("Unsafe local filename");
  if(!Number.isSafeInteger(size)||size<=0||size>SINGLE_FILE_LIMIT)
    throw new Error("File size limit exceeded");
  if(mime.length>100||/[^a-z0-9+./-]/u.test(mime))throw new Error("Invalid media type");
  return {name,size,mime,kind:fileKind(mime)};
}
export class Stage5FileSession{
  constructor(){this.reset();}
  reset(){this.grants=new Set();this.rows=[];this.sequence=0;}
  enabled(id){return this.grants.has(id);}
  enable(id,value){
    if(!STAGE5_IDS.includes(id)||typeof value!=="boolean")throw new Error("Unknown grant");
    if(value)this.grants.add(id);
    else{
      this.grants.delete(id);
      if(id==="legacy-028")this.rows=[];
    }
  }
  require(id){if(!this.enabled(id))throw new Error("Permission denied");}
  addFiles(files){
    this.require("legacy-028");
    if(!Array.isArray(files)||files.length===0)throw new Error("No selected files");
    if(files.length+this.rows.length>FILE_LIMIT)throw new Error("Too many files");
    const additions=files.map(metadata);
    const total=[...this.rows,...additions].reduce((n,r)=>n+r.size,0);
    if(total>TOTAL_FILE_LIMIT)throw new Error("Total file limit exceeded");
    const added=additions.map(item=>Object.freeze({...item,id:++this.sequence}));
    this.rows.push(...added);
    return added;
  }
  list(kind="all"){
    this.require("legacy-028");
    if(!["all","audio","video","image","other"].includes(kind))
      throw new Error("Invalid filter");
    if(kind!=="all")this.require("legacy-060");
    return this.rows.filter(row=>kind==="all"||row.kind===kind);
  }
  get(id){this.require("legacy-028");return this.rows.find(x=>x.id===id)||null;}
  remove(id){
    this.require("legacy-028");
    const index=this.rows.findIndex(x=>x.id===id);
    if(index<0)throw new Error("Unknown selected file");
    this.rows.splice(index,1);
  }
  canUse(id,row){
    if(!this.enabled("legacy-028")||!this.enabled(id)||!this.rows.includes(row))
      return false;
    return (id==="legacy-051"&&row.kind==="audio"&&TYPES.has(row.mime))||
      (id==="legacy-052"&&row.kind==="video"&&TYPES.has(row.mime))||
      (id==="legacy-059"&&row.kind==="image"&&TYPES.has(row.mime));
  }
}
