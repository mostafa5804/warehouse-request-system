import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { searchKarkardWorkers } from "@/lib/karkard-sync";

const PRIVILEGED_ROLES = ["ADMIN", "SITE_SUPERVISOR", "FINANCE"];

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!PRIVILEGED_ROLES.includes(user.role) && !user.canRequestAdvance) {
    return NextResponse.json({ error: "عدم دسترسی" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();

  const result = await searchKarkardWorkers(q);
  if (!result.ok) {
    return NextResponse.json(
      { workers: [], error: result.error },
      { status: 502 }
    );
  }

  return NextResponse.json({
    workers: result.workers,
    currentMonthKey: result.currentMonthKey,
  });
}
