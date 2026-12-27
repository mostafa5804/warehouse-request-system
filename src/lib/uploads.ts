import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

const RASTER_MIME: Record<string, "png" | "jpg" | "webp"> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
};

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

function detectImageType(buf: Buffer): "png" | "jpg" | "webp" | null {
  if (
    buf.length >= 4 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "png";
  }
  if (
    buf.length >= 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff
  ) {
    return "jpg";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export async function saveUploadedImage(
  file: File,
  subdir: "invoices" | "logos" | "items"
): Promise<string> {
  const isSvg = file.type === "image/svg+xml";
  if (isSvg && subdir !== "logos") {
    throw new Error("فرمت SVG برای این بخش مجاز نیست. فقط PNG، JPG یا WEBP مجاز است.");
  }

  const expectedExt = isSvg ? "svg" : RASTER_MIME[file.type];
  if (!expectedExt) {
    throw new Error(
      subdir === "logos"
        ? "فرمت تصویر مجاز نیست. فقط PNG، JPG، WEBP یا SVG مجاز است."
        : "فرمت تصویر مجاز نیست. فقط PNG، JPG یا WEBP مجاز است."
    );
  }
  if (file.size > MAX_BYTES) {
    throw new Error("حجم فایل نباید بیشتر از ۵ مگابایت باشد.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length > MAX_BYTES) {
    throw new Error("حجم فایل نباید بیشتر از ۵ مگابایت باشد.");
  }

  let finalExt: string = expectedExt;
  if (expectedExt === "svg") {
    const head = buffer.toString("utf8", 0, Math.min(buffer.length, 1024)).toLowerCase();
    if (!head.includes("<svg")) {
      throw new Error("محتوای فایل SVG معتبر نیست.");
    }
  } else {
    const detected = detectImageType(buffer);
    if (!detected) {
      throw new Error("محتوای فایل تصویر معتبر نیست. فقط PNG، JPG یا WEBP مجاز است.");
    }
    finalExt = detected;
  }

  const fileName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${finalExt}`;
  const dirPath = path.join(process.cwd(), "public", "uploads", subdir);
  await fs.mkdir(dirPath, { recursive: true });
  await fs.writeFile(path.join(dirPath, fileName), buffer);

  return `/uploads/${subdir}/${fileName}`;
}
