// One-time migration: moves base64 data:image/* strings from Product.image
// and Tenant.logoUrl into Supabase Storage and replaces them with public URLs.
//
// Usage:
//   node scripts/migrate-images-to-storage.mjs --dry-run
//   node scripts/migrate-images-to-storage.mjs

import "dotenv/config";
import pg from "pg";

const DRY_RUN = process.argv.includes("--dry-run");
const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "gpos-images";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
let CONNECTION_STRING =
  process.env.POSTGRES_PRISMA_URL ||
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL;

if (!CONNECTION_STRING) {
  console.error("Missing DATABASE_URL in .env");
  process.exit(1);
}
if (!DRY_RUN && (!SUPABASE_URL || !/^https?:\/\//i.test(SUPABASE_URL) || !SERVICE_KEY)) {
  console.error("Set valid NEXT_PUBLIC_SUPABASE_URL (https://...) and SUPABASE_SERVICE_ROLE_KEY in .env");
  process.exit(1);
}

CONNECTION_STRING = CONNECTION_STRING
  .replace(/([?&])sslmode=[^&]*/g, "$1")
  .replace(/([?&])pgbouncer=[^&]*/g, "$1")
  .replace(/([?&])supa=[^&]*/g, "$1")
  .replace(/[?&]+$/, "")
  .replace(/\?&/, "?")
  .replace(/&&+/g, "&");

const MIME_EXT = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function parseDataUrl(dataUrl) {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext = MIME_EXT[mime];
  if (!ext) return null;
  return { mime, ext, buffer: Buffer.from(match[2], "base64") };
}

const authHeaders = {
  Authorization: `Bearer ${SERVICE_KEY}`,
  apikey: SERVICE_KEY,
};

async function ensureBucket() {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...authHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true }),
  });
  if (!res.ok && res.status !== 409) {
    const text = await res.text();
    if (!/already exists/i.test(text)) {
      throw new Error(`Failed to ensure bucket "${BUCKET}": ${res.status} ${text}`);
    }
  }
}

async function uploadBuffer(objectPath, mime, buffer) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${objectPath}`, {
    method: "POST",
    headers: {
      ...authHeaders,
      "Content-Type": mime,
      "cache-control": "31536000",
      "x-upsert": "true",
    },
    body: buffer,
  });
  if (!res.ok) {
    throw new Error(`Upload failed (${res.status}): ${await res.text()}`);
  }
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${objectPath}`;
}

async function migrateTable(pool, { label, table, column, idCol, tenantCol, folder }) {
  const { rows } = await pool.query(
    `SELECT "${idCol}" AS id, "${tenantCol}" AS "tenantId", "${column}" AS "dataUrl"
     FROM "${table}"
     WHERE "${column}" LIKE 'data:image/%'`
  );

  const totalBytes = rows.reduce((sum, r) => sum + Buffer.byteLength(r.dataUrl || "", "utf8"), 0);
  console.log(`\n[${label}] Found ${rows.length} base64 row(s) (${(totalBytes / 1024 / 1024).toFixed(2)} MB)`);

  if (DRY_RUN || rows.length === 0) return { migrated: 0, failed: 0, bytes: totalBytes };

  let migrated = 0;
  let failed = 0;

  for (const row of rows) {
    try {
      const parsed = parseDataUrl(row.dataUrl);
      if (!parsed) {
        console.warn(`  Skipped ${row.id}: unsupported data URL format`);
        failed++;
        continue;
      }
      const path = `${row.tenantId}/${folder}/${row.id}.${parsed.ext}`;
      const publicUrl = await uploadBuffer(path, parsed.mime, parsed.buffer);
      await pool.query(`UPDATE "${table}" SET "${column}" = $1 WHERE "${idCol}" = $2`, [
        publicUrl,
        row.id,
      ]);
      migrated++;
      console.log(`  Migrated ${row.id} -> ${publicUrl}`);
    } catch (err) {
      failed++;
      console.error(`  Failed ${row.id}:`, err.message);
    }
  }

  return { migrated, failed, bytes: totalBytes };
}

async function main() {
  const pool = new pg.Pool({
    connectionString: CONNECTION_STRING,
    ssl: { rejectUnauthorized: false },
    max: 2,
  });

  try {
    console.log(DRY_RUN ? "=== DRY RUN (no changes made) ===" : `=== Migrating to bucket: ${BUCKET} ===`);
    if (!DRY_RUN) await ensureBucket();

    const prod = await migrateTable(pool, {
      label: "Product.image",
      table: "Product",
      column: "image",
      idCol: "id",
      tenantCol: "tenantId",
      folder: "products",
    });

    const tenant = await migrateTable(pool, {
      label: "Tenant.logoUrl",
      table: "Tenant",
      column: "logoUrl",
      idCol: "id",
      tenantCol: "id",
      folder: "logos",
    });

    const totalMb = ((prod.bytes + tenant.bytes) / 1024 / 1024).toFixed(2);
    if (DRY_RUN) {
      console.log(`\nDry run complete. Total removable base64 payload: ${totalMb} MB.`);
      console.log("Run without --dry-run to upload and update the database.");
    } else {
      console.log(
        `\nDone. Migrated: ${prod.migrated + tenant.migrated}, Failed: ${prod.failed + tenant.failed}, DB bloat removed: ~${totalMb} MB.`
      );
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Migration error:", err);
  process.exit(1);
});
