import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const projectUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = new Date().toISOString().replaceAll(":", "-");
const outputRoot = path.resolve(process.env.BACKUP_DIR || "private-backups/storage-" + stamp);

if (!projectUrl) throw new Error("SUPABASE_URL is required.");
if (!serviceKey) throw new Error("SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY is required.");

const supabase = createClient(projectUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function safeDestination(bucket, objectPath) {
  const destination = path.resolve(outputRoot, bucket, ...objectPath.split("/"));
  if (destination !== outputRoot && !destination.startsWith(outputRoot + path.sep)) {
    throw new Error("Unsafe Storage object path rejected: " + bucket + "/" + objectPath);
  }
  return destination;
}

async function listAllObjects(bucket, prefix = "") {
  const objects = [];
  const pageSize = 100;
  let offset = 0;

  while (true) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, {
      limit: pageSize,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error("Storage list failed for " + bucket + "/" + prefix + ": " + error.message);
    if (!data || data.length === 0) break;

    for (const entry of data) {
      const fullPath = prefix ? prefix + "/" + entry.name : entry.name;
      if (entry.id === null && entry.metadata === null) {
        objects.push(...await listAllObjects(bucket, fullPath));
      } else {
        objects.push({
          path: fullPath,
          metadata: entry.metadata || {},
          id: entry.id || null,
          updated_at: entry.updated_at || null,
          created_at: entry.created_at || null,
        });
      }
    }

    if (data.length < pageSize) break;
    offset += data.length;
  }

  return objects;
}

const { data: buckets, error: bucketError } = await supabase.storage.listBuckets();
if (bucketError) throw new Error("Storage bucket listing failed: " + bucketError.message);

await mkdir(outputRoot, { recursive: true, mode: 0o700 });
const manifest = {
  format_version: 1,
  created_at: new Date().toISOString(),
  source_project_url: projectUrl,
  buckets: [],
};

for (const bucket of buckets) {
  const objects = await listAllObjects(bucket.name);
  const bucketRecord = {
    name: bucket.name,
    public: bucket.public,
    file_size_limit: bucket.file_size_limit || null,
    allowed_mime_types: bucket.allowed_mime_types || null,
    objects: [],
  };

  for (const object of objects) {
    const { data, error } = await supabase.storage.from(bucket.name).download(object.path);
    if (error) throw new Error("Storage download failed for " + bucket.name + "/" + object.path + ": " + error.message);

    const bytes = Buffer.from(await data.arrayBuffer());
    const destination = safeDestination(bucket.name, object.path);
    await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
    await writeFile(destination, bytes, { mode: 0o600, flag: "wx" });

    bucketRecord.objects.push({
      path: object.path,
      size_bytes: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      metadata: object.metadata,
      id: object.id,
      updated_at: object.updated_at,
      created_at: object.created_at,
    });
  }

  manifest.buckets.push(bucketRecord);
}

await writeFile(
  path.join(outputRoot, "storage-manifest.json"),
  JSON.stringify(manifest, null, 2) + "\n",
  { mode: 0o600, flag: "wx" },
);
console.log("Storage export completed: " + outputRoot);
console.log("Buckets: " + manifest.buckets.length + "; objects: " + manifest.buckets.reduce((sum, bucket) => sum + bucket.objects.length, 0));
console.log("Keep this directory private and outside public Git repositories and CI artifacts.");
