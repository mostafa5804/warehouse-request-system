import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { getCurrentUser } from "@/lib/auth";

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await context.params;
  if (!segments || segments.length === 0) {
    return new NextResponse("Not Found", { status: 404 });
  }

  // Prevent directory traversal
  const safeSegments = segments.filter(
    (s) => s && !s.includes("..") && !s.includes("/") && !s.includes("\\")
  );
  if (safeSegments.length !== segments.length) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const isPublicLogo = safeSegments[0] === "logos";
  if (!isPublicLogo) {
    const user = await getCurrentUser();
    if (!user) {
      return new NextResponse("Unauthorized", { status: 401 });
    }
  }

  const baseDir = path.resolve(process.cwd(), "public", "uploads");
  const filePath = path.resolve(baseDir, ...safeSegments);
  if (!filePath.startsWith(baseDir + path.sep)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  try {
    const buf = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_MAP[ext] || "application/octet-stream";

    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": isPublicLogo
          ? "public, max-age=31536000, immutable"
          : "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new NextResponse("Not Found", { status: 404 });
  }
}
