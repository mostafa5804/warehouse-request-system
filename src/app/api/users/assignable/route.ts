import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const ASSIGNER_ROLES = ["ADMIN", "SITE_SUPERVISOR", "WAREHOUSE_SUPERVISOR"];

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "احراز هویت نشده" }, { status: 401 });
  }
  if (!ASSIGNER_ROLES.includes(user.role)) {
    return NextResponse.json(
      { error: "فقط مدیر سیستم، سرپرست کارگاه و سرپرست انبار مجاز به ارجاع خرید هستند" },
      { status: 403 }
    );
  }

  const users = await prisma.user.findMany({
    where: { isActive: true },
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      department: { select: { name: true } },
    },
    orderBy: { fullName: "asc" },
  });

  return NextResponse.json({
    users: users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      username: u.username,
      role: u.role,
      departmentName: u.department?.name || null,
    })),
  });
}
