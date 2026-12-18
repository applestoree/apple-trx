#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "\${SUPABASE_DB_URL:?Set SUPABASE_DB_URL to the source project's session-pooler or direct database connection string}"
command -v supabase >/dev/null 2>&1 || { echo "ERROR: Supabase CLI is required." >&2; exit 1; }
command -v docker >/dev/null 2>&1 || { echo "ERROR: Docker is required by supabase db dump." >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "ERROR: Docker daemon is not available." >&2; exit 1; }

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_root="\${BACKUP_ROOT:-private-backups}"
output_dir="\${BACKUP_DIR:-$backup_root/database-$timestamp}"
mkdir -p "$output_dir"
output_dir="$(cd "$output_dir" && pwd)"

if [[ -n "$(find "$output_dir" -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
  echo "ERROR: Backup directory must be empty: $output_dir" >&2
  exit 1
fi

echo "Exporting Supabase roles..."
supabase db dump --db-url "$SUPABASE_DB_URL" -f "$output_dir/roles.sql" --role-only
echo "Exporting Supabase schema..."
supabase db dump --db-url "$SUPABASE_DB_URL" -f "$output_dir/schema.sql"
echo "Exporting Supabase data..."
supabase db dump --db-url "$SUPABASE_DB_URL" -f "$output_dir/data.sql" --use-copy --data-only

for file in roles.sql schema.sql data.sql; do
  test -s "$output_dir/$file" || { echo "ERROR: Missing or empty export: $file" >&2; exit 1; }
done

if command -v sha256sum >/dev/null 2>&1; then
  (cd "$output_dir" && sha256sum roles.sql schema.sql data.sql > SHA256SUMS)
elif command -v shasum >/dev/null 2>&1; then
  (cd "$output_dir" && shasum -a 256 roles.sql schema.sql data.sql > SHA256SUMS)
else
  echo "ERROR: sha256sum or shasum is required." >&2
  exit 1
fi

cat > "$output_dir/backup-manifest.json" <<EOF
{
  "format_version": 1,
  "created_at": "$timestamp",
  "source_project_ref": "kvqukqlyzhokwmkyntad",
  "database_engine": "PostgreSQL 17",
  "files": ["roles.sql", "schema.sql", "data.sql"],
  "checksum_file": "SHA256SUMS",
  "notes": [
    "Supabase CLI db dump applies Supabase-managed schema and role filtering.",
    "Storage object bytes are exported separately.",
    "This package does not contain project secrets, Edge Function secrets, or all project-level settings."
  ]
}
EOF

echo "Database export completed: $output_dir"
echo "Keep this directory private and outside public Git repositories and CI artifacts."
