// Pipe local supabase status -o json to this script with the backup directory as an argument.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const cfg = JSON.parse(await Bun.stdin.text());
assert.equal(cfg.API_URL, "http://127.0.0.1:54321");
assert.ok(process.argv[2], "Backup directory required");
const root = process.argv[2];
const completed = JSON.parse(await readFile(join(root, "complete.json"), "utf8"));
const entries = (await readFile(join(root, "manifest.jsonl"), "utf8")).split("\n").filter(Boolean)
  .map(line => JSON.parse(line));
assert.ok(entries.length > 0);
assert.equal(entries.length, completed.objects);
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const db = createClient(cfg.API_URL, cfg.SERVICE_ROLE_KEY, {auth:{persistSession:false,autoRefreshToken:false}});
const target = "crss-recovery-fixture-"+randomUUID();
const created = await db.storage.createBucket(target,{public:false});
assert.ok(!created.error, created.error?.message);
for (const [index, entry] of entries.entries()) {
  assert.equal(entry.file, "objects/"+(index+1)+".bin");
  const bytes = await readFile(join(root, entry.file));
  assert.equal(bytes.length, entry.bytes);
  assert.equal(digest(bytes), entry.sha256);
  const path = entry.bucket+"/"+entry.path;
  const bucket = db.storage.from(target);
  const restored = await bucket.upload(path,bytes,{contentType:entry.contentType || "application/octet-stream",upsert:false});
  assert.ok(!restored.error,restored.error?.message);
  const read = await bucket.download(path);
  assert.ok(read.data,read.error?.message);
  assert.equal(digest(new Uint8Array(await read.data.arrayBuffer())),entry.sha256);
}
console.log(`PASS restored and independently verified ${entries.length} files into a private local bucket`);
