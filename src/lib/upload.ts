export async function compressImageToFile(
  file: File,
  opts?: { maxSize?: number; mimeType?: "image/webp" | "image/png"; quality?: number }
): Promise<File> {
  const maxSize = opts?.maxSize ?? 600;
  const mimeType = opts?.mimeType ?? "image/webp";
  const quality = opts?.quality ?? 0.82;
  const ext = mimeType === "image/png" ? "png" : "webp";

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = document.createElement("canvas");
      let { width, height } = img;
      if (width > height) {
        if (width > maxSize) {
          height = Math.round((height * maxSize) / width);
          width = maxSize;
        }
      } else if (height > maxSize) {
        width = Math.round((width * maxSize) / height);
        height = maxSize;
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(file);

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) return resolve(file);
          resolve(new File([blob], `upload.${ext}`, { type: mimeType }));
        },
        mimeType,
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export async function uploadImageFile(
  file: File,
  folder: "products" | "deals" | "logos",
  opts?: { maxSize?: number; mimeType?: "image/webp" | "image/png"; quality?: number }
): Promise<string> {
  const optimized = await compressImageToFile(file, opts);
  const formData = new FormData();
  formData.append("file", optimized);
  formData.append("folder", folder);

  const res = await fetch("/api/upload", {
    method: "POST",
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || "Image upload failed");
  }
  return data.url;
}
