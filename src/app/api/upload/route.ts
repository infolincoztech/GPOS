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

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "gpos-images";

  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json(
      { error: "Supabase Storage is not configured (missing URL or service role key)." },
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
    const authHeaders = {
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
          return NextResponse.json(
            { error: "Failed to initialize storage bucket.", details: createErr },
            { status: 500 }
          );
        }
        uploadRes = await doUpload();
      } else {
        return NextResponse.json(
          { error: "Failed to upload image.", details: errText },
          { status: 502 }
        );
      }
    }

    if (!uploadRes.ok) {
      const retryErr = await uploadRes.text();
      return NextResponse.json(
        { error: "Failed to upload image.", details: retryErr },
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
