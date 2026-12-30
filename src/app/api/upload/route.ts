import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { requireTenantUser } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const ALLOWED_FOLDERS = new Set(["products", "deals", "logos"]);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(req: NextRequest) {
  const user = requireTenantUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || user.id;
  const rateCheck = checkRateLimit(`upload:${clientIp}`, 5, 60000);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      { error: "Too many uploads. Please wait a minute and try again." },
      { status: 429, headers: { "Retry-After": String(rateCheck.retryAfterSec) } }
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/^["']|["']$/g, "").replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim().replace(/^["']|["']$/g, "");
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "gpos-images";

  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "Supabase Storage is not configured (missing URL or service role key)." },
      { status: 500 }
    );
  }

  if (!/^https?:\/\//i.test(supabaseUrl)) {
    return NextResponse.json(
      { error: "NEXT_PUBLIC_SUPABASE_URL must be your project URL (https://<project-ref>.supabase.co)." },
      { status: 500 }
    );
  }

  // Safe format check (never logs the key value)
  const keyFormat = serviceKey.startsWith("eyJ")
    ? `jwt(${serviceKey.split(".").length} parts, len=${serviceKey.length})`
    : serviceKey.startsWith("sb_secret_")
      ? `sb_secret_(len=${serviceKey.length})`
      : serviceKey.startsWith("sb_publishable_")
        ? `sb_publishable_(len=${serviceKey.length})`
        : `unknown(len=${serviceKey.length})`;

  if (!serviceKey.startsWith("eyJ") || serviceKey.split(".").length !== 3) {
    console.error("Invalid SUPABASE_SERVICE_ROLE_KEY format for Storage:", { keyFormat, supabaseUrl });
    return NextResponse.json(
      {
        error: `SUPABASE_SERVICE_ROLE_KEY must be the legacy service_role JWT (starts with eyJ..., 3 dot-separated parts). Currently got: ${keyFormat}. Restart dev server after updating .env.`,
      },
      { status: 500 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const rawFolder = String(formData.get("folder") || "products");
    const folder = ALLOWED_FOLDERS.has(rawFolder) ? rawFolder : "products";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Image file is required." }, { status: 400 });
    }

    const ext = ALLOWED_TYPES[file.type];
    if (!ext) {
      return NextResponse.json(
        { error: "Only JPG, PNG, WebP, or GIF images are allowed." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image must be between 1 byte and 5 MB." },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const objectPath = `${user.tenantId}/${folder}/${randomUUID()}.${ext}`;
    const authHeaders: Record<string, string> = {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
    };

    const doUpload = () =>
      fetch(`${supabaseUrl}/storage/v1/object/${bucket}/${objectPath}`, {
        method: "POST",
        headers: {
          ...authHeaders,
          "Content-Type": file.type,
          "cache-control": "31536000",
          "x-upsert": "false",
        },
        body: bytes,
      });

    let uploadRes = await doUpload();

    // Auto-create the public bucket once if it doesn't exist yet
    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      if (/bucket/i.test(errText) && /not found/i.test(errText)) {
        const createRes = await fetch(`${supabaseUrl}/storage/v1/bucket`, {
          method: "POST",
          headers: { ...authHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ id: bucket, name: bucket, public: true }),
        });
        if (!createRes.ok && createRes.status !== 409) {
          const createErr = await createRes.text();
          console.error("Supabase bucket create failed:", createRes.status, createErr);
          return NextResponse.json(
            { error: "Failed to initialize storage bucket." },
            { status: 500 }
          );
        }
        uploadRes = await doUpload();
      } else {
        console.error("Supabase upload failed:", uploadRes.status, errText);
        return NextResponse.json(
          { error: "Failed to upload image." },
          { status: 502 }
        );
      }
    }

    if (!uploadRes.ok) {
      const retryErr = await uploadRes.text();
      console.error("Supabase upload retry failed:", uploadRes.status, retryErr);
      return NextResponse.json(
        { error: "Failed to upload image." },
        { status: 502 }
      );
    }

    const url = `${supabaseUrl}/storage/v1/object/public/${bucket}/${objectPath}`;
    return NextResponse.json({ url }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/upload error:", error);
    return NextResponse.json({ error: "Upload failed." }, { status: 500 });
  }
}
