import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const manifestPath = process.argv[2];
if (!manifestPath) {
  throw new Error("Usage: node scripts/backup/verify-storage.mjs <storage-manifest.json>");
}

const absoluteManifest = path.resolve(manifestPath);
const root = path.dirname(absoluteManifest);
const manifest = JSON.parse(await readFile(absoluteManifest, "utf8"));
let verified = 0;
const failures = [];

for (const bucket of manifest.buckets || []) {
  for (const object of bucket.objects || []) {
    const destination = path.resolve(root, bucket.name, ...object.path.split("/"));
    if (!destination.startsWith(root + path.sep)) {
      failures.push(bucket.name + "/" + object.path + ": unsafe path");
      continue;
    }

    try {
      const [bytes, info] = await Promise.all([readFile(destination), stat(destination)]);
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (info.size !== object.size_bytes) {
        failures.push(bucket.name + "/" + object.path + ": size mismatch");
      } else if (digest !== object.sha256) {
        failures.push(bucket.name + "/" + object.path + ": SHA-256 mismatch");
      } else {
        verified += 1;
      }
    } catch (error) {
      failures.push(bucket.name + "/" + object.path + ": " + error.message);
    }
  }
}

if (failures.length) {
  console.error("Storage backup verification failed:");
  for (const failure of failures) console.error("- " + failure);
  process.exitCode = 1;
} else {
  console.log("Storage backup verification passed: " + verified + " objects.");
}
