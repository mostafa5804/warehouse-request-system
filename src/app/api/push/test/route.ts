import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { toJalaliDateTime } from "@/lib/jalali";
import { sendWebPushToUsers } from "@/lib/webpush";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }

  const now = toJalaliDateTime();
  const result = await sendWebPushToUsers([user.id], {
    title: "📢 تست نوتیفیکیشن سامانه انبار نصر",
    body: `اعلان مستقیم وب‌اپ برای «${user.fullName}» با موفقیت فعال است.\n🕒 ${now}`,
    url: "/dashboard",
    tag: `nasr-test-${Date.now()}`,
  });

  if (result.sent === 0) {
    return NextResponse.json(
      {
        error:
          "هیچ دستگاه فعالی برای شما ثبت نشده یا ارسال به سرویس پوش ناموفق بود. مطمئن شوید اعلان گوشی روشن است.",
      },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: `اعلان تستی برای ${result.sent} دستگاه شما ارسال شد.`,
  });
}
