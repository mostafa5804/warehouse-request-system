import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getTodayJalali } from "@/lib/jalali";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !["ADMIN", "SITE_SUPERVISOR"].includes(user.role)) {
    return NextResponse.json({ error: "فقط مدیر سیستم دسترسی دارد" }, { status: 403 });
  }

  const tmpFile = path.join(os.tmpdir(), `nasr-anbar-backup-${Date.now()}.db`);

  try {
    // Use SQLite VACUUM INTO for a consistent hot backup without locking corruption
    const escapedPath = tmpFile.replace(/'/g, "''");
    await prisma.$executeRawUnsafe(`VACUUM INTO '${escapedPath}'`);

    const buffer = await fs.readFile(tmpFile);
    await fs.unlink(tmpFile).catch(() => {});

    const dateTag = getTodayJalali().replace(/\//g, "-");
    const filename = `nasr-anbar-backup-${dateTag}.db`;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (err) {
    await fs.unlink(tmpFile).catch(() => {});
    console.error("Backup error:", err);
    return NextResponse.json(
      { error: "خطا در تهیه نسخه پشتیبان دیتابیس" },
      { status: 500 }
    );
  }
}
