# Private Supabase backup toolkit

This toolkit exports the Apple TRX database and Storage object bytes into a local private directory. It does not upload backup data to GitHub, CI artifacts, third-party storage, or another Supabase project.

## Requirements

- Supabase CLI (current supported version)
- Docker Engine/Desktop running (required by \`supabase db dump\`)
- Node.js 20+
- Dependencies installed from the repository lockfile (\`@supabase/supabase-js\`)
- Source project's database connection string and a server-side Supabase secret/service-role key

## 1. Database export

Run from the repository root:

\`\`\`bash
export SUPABASE_DB_URL='postgresql://...'
bash scripts/backup/export-database.sh
\`\`\`

The script creates separate \`roles.sql\`, \`schema.sql\`, and \`data.sql\` files, then writes SHA-256 checksums and a manifest. It requires an empty output directory and sets restrictive file permissions.

Use a session-pooler or direct database connection string from the Supabase Dashboard **Connect** dialog. Do not put credentials in command-line history, source files, GitHub commits, or CI logs.

## 2. Storage object export

Run with the source project URL and a server-side key:

\`\`\`bash
export SUPABASE_URL='https://<project-ref>.supabase.co'
export SUPABASE_SECRET_KEY='...'
node scripts/backup/export-storage.mjs
\`\`\`

For legacy projects, \`SUPABASE_SERVICE_ROLE_KEY\` is accepted instead of \`SUPABASE_SECRET_KEY\`. Never use a publishable/anon key for private bucket export and never expose a server-side key in browser code.

The script enumerates buckets and nested objects, downloads every object, and records bucket settings, object metadata, byte sizes, and SHA-256 hashes in \`storage-manifest.json\`. It aborts on list/download/write errors rather than silently accepting a partial export.

## 3. Verification

- Confirm \`roles.sql\`, \`schema.sql\`, and \`data.sql\` are non-empty.
- Verify the database \`SHA256SUMS\` file with \`sha256sum -c SHA256SUMS\` (or \`shasum -a 256 -c SHA256SUMS\`).
- Compare Storage manifest object counts and sizes with the read-only source inventory.
- Recompute every Storage object's SHA-256 before any restore.
- Store the complete output directory in an encrypted, access-controlled location outside this public repository.

## 3. Verify Storage checksums

After exporting Storage objects, run:

```bash
node scripts/backup/verify-storage.mjs private-backups/storage-<timestamp>/storage-manifest.json
```

The verifier checks each exported object's byte size and SHA-256 against the manifest and exits non-zero on any missing, unsafe, truncated, or modified object.

## Important scope and exclusions

Supabase CLI \`db dump\` applies Supabase-specific filtering. It is not a byte-for-byte physical image of the managed project. Storage object bytes are separate from Storage metadata in PostgreSQL and must be backed up separately. Edge Function source/configuration, secrets, Auth provider settings, project-level settings, and external integration credentials require separate recovery records and secure re-provisioning.

This toolkit only exports data. It does not restore, migrate, delete, or modify the source project.
