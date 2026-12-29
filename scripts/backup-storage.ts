// Output directory must be new and outside the repository. Manifest is JSON from
// SELECT json_agg(json_build_object('bucket',bucket_id,'path',name)) FROM storage.objects;
import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

type Entry = { bucket: string; path: string };
const [manifestFile, directory] = process.argv.slice(2);
const url = process.env.CRSS_STORAGE_BACKUP_URL;
const key = process.env.CRSS_STORAGE_BACKUP_KEY;
if (!manifestFile || !directory || !url || !key)
  throw new Error("Provide manifest, new destination, CRSS_STORAGE_BACKUP_URL and CRSS_STORAGE_BACKUP_KEY.");
const root = resolve(directory);
const repo = resolve(import.meta.dir, "..");
if (root === repo || root.startsWith(repo + "/")) throw new Error("Use a destination outside the repository.");
const entries = JSON.parse(await readFile(manifestFile, "utf8")) as Entry[];
if (!Array.isArray(entries)) throw new Error("Manifest must be an array.");
const unique = new Set<string>();
for (const entry of entries) {
  if (!entry || typeof entry.bucket !== "string" || typeof entry.path !== "string" ||
      !/^[A-Za-z0-9_-]+$/.test(entry.bucket) || entry.path.split("/").some(part => !part || part === "." || part === ".." || /[\\\u0000-\u001f]/.test(part)))
    throw new Error("Invalid storage manifest entry.");
  const id = entry.bucket + "/" + entry.path;
  if (unique.has(id)) throw new Error("Duplicate storage manifest entry.");
  unique.add(id);
}
process.umask(0o077);
await mkdir(root, {mode:0o700});
const db = createClient(url, key, {auth:{persistSession:false,autoRefreshToken:false}});
const index = await open(join(root,"manifest.jsonl"),"wx",0o600);
try {
  for (const [i, entry] of entries.entries()) {
    const {data,error} = await db.storage.from(entry.bucket).download(entry.path);
    if (error || !data) throw new Error(`Download failed for manifest entry ${i+1}.`);
    const bytes = Buffer.from(await data.arrayBuffer());
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const relative = join("objects",String(i+1)+".bin");
    const dest = join(root,relative);
    const temp = dest+"."+randomUUID();
    await mkdir(dirname(dest),{recursive:true,mode:0o700});
    await writeFile(temp,bytes,{flag:"wx",mode:0o600});
    if (createHash("sha256").update(await readFile(temp)).digest("hex") !== sha256)
      throw new Error(`Checksum mismatch for manifest entry ${i+1}.`);
    await rename(temp,dest);
    await index.appendFile(JSON.stringify({...entry,file:relative,bytes:bytes.length,sha256,contentType:data.type})+"\n");
  }
  await index.sync();
  await writeFile(join(root,"complete.json"),JSON.stringify({objects:entries.length}),{flag:"wx",mode:0o600});
  console.log(`Verified backup of ${entries.length} objects.`);
} finally {
  await index.close();
}
