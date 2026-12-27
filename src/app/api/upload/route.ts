import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { saveUploadedImage } from "@/lib/uploads";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "فایلی ارسال نشده است" }, { status: 400 });
    }
    const url = await saveUploadedImage(file, "items");
    return NextResponse.json({ url }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطا در آپلود تصویر";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
