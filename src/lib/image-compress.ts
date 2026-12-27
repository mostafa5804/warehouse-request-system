/**
 * Client-side image compression before upload using HTML5 Canvas.
 * Modern browsers automatically apply EXIF orientation when decoding images into Canvas.
 * Preserves original filename and extension; returns original file if not compressible
 * or if the compressed output is not smaller.
 */
export async function compressImageFile(
  file: File,
  options: { maxDimension: number; quality: number }
): Promise<File> {
  if (typeof window === "undefined") return file;
  if (!file.type.startsWith("image/")) return file;
  // Skip SVG, GIF, and very small images (< 80 KB)
  if (
    file.type === "image/svg+xml" ||
    file.type === "image/gif" ||
    file.size < 80 * 1024
  ) {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image decode failed"));
        el.src = objectUrl;
      });

      const origW = img.naturalWidth || img.width;
      const origH = img.naturalHeight || img.height;
      if (!origW || !origH) return file;

      const maxSide = Math.max(origW, origH);
      const scale = maxSide > options.maxDimension ? options.maxDimension / maxSide : 1;
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      ctx.drawImage(img, 0, 0, targetW, targetH);

      // Keep JPEG/WebP as-is; convert large PNG photos to JPEG only if extension is jpg/jpeg,
      // otherwise keep PNG/WebP matching original MIME type so extensions stay consistent.
      const outMime =
        file.type === "image/webp"
          ? "image/webp"
          : file.type === "image/png"
          ? "image/png"
          : "image/jpeg";

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, outMime, options.quality)
      );
      if (!blob || blob.size >= file.size) {
        return file;
      }

      return new File([blob], file.name, {
        type: outMime,
        lastModified: file.lastModified,
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}
