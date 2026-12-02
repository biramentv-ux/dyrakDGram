// MIT. Session-only JSON templates; they are never evaluated or sent.
export const MAX_TEMPLATE_BYTES = 32768;
const MAX_MANIFESTS = 32;
const MAX_TEMPLATES = 24;
const identifier = value => typeof value === "string" && value.length >= 3 &&
  value.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const control = /[\p{Cc}\p{Cs}]/u;
function printable(value, limit, multiline = false) {
  return typeof value === "string" && value.trim().length > 0 &&
    Array.from(value).length <= limit &&
    !control.test(multiline ? value.replace(/[\n\t]/g, "") : value);
}
function exact(record, fields) {
  return record !== null && typeof record === "object" && !Array.isArray(record) &&
    Object.keys(record).sort().join(",") === fields;
}
export function parseTemplateManifest(raw) {
  if (typeof raw !== "string" || !raw.length || raw.length > MAX_TEMPLATE_BYTES ||
      new TextEncoder().encode(raw).byteLength > MAX_TEMPLATE_BYTES) {
    throw new Error("Template extension must fit in 32 KiB");
  }
  let doc;
  try { doc = JSON.parse(raw); } catch { throw new Error("Invalid template JSON"); }
  if (!exact(doc, "id,name,schema_version,templates,version") || doc.schema_version !== 1 ||
      !identifier(doc.id) || !printable(doc.name,64) || !printable(doc.version,32) ||
      !Array.isArray(doc.templates) || !doc.templates.length || doc.templates.length > MAX_TEMPLATES) {
    throw new Error("Invalid template extension schema");
  }
  const ids = new Set();
  for (const item of doc.templates) {
    if (!exact(item, "id,label,text") || !identifier(item.id) || ids.has(item.id) ||
        !printable(item.label,64) || !printable(item.text,4096,true)) {
      throw new Error("Invalid or duplicate template");
    }
    ids.add(item.id);
  }
  return doc;
}

export function createTemplateStore() {
  const entries = new Map();
  return {
    add(raw) {
      const doc = parseTemplateManifest(raw);
      if (entries.has(doc.id)) throw new Error("Template extension ID already installed");
      if (entries.size >= MAX_MANIFESTS) throw new Error("Template extension limit reached");
      entries.set(doc.id,{doc,enabled:true});
    },
    setEnabled(id,enabled) {
      const entry = entries.get(id);
      if (!entry || typeof enabled !== "boolean") throw new Error("Invalid template extension state");
      entry.enabled = enabled;
    },
    clear() { entries.clear(); },
    list() {
      const templates=[],plugins=[];
      for (const {doc,enabled} of entries.values()) {
        plugins.push({id:doc.id,name:doc.name,enabled});
        if (!enabled) continue;
        for (const item of doc.templates) {
          templates.push({plugin_id:doc.id,plugin_name:doc.name,template_id:item.id,
            label:item.label,text:item.text});
        }
      }
      return {templates,plugins};
    }
  };
}
