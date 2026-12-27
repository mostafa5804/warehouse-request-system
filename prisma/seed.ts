import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  await prisma.systemSetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      companyName: "شرکت نمونه",
      projectName: "پروژه نمونه کارگاهی",
      warehouseFormCode: "FM 225-040",
      purchaseFormCode: "FM 225-041",
      logoUrl: "/images/company-logo.svg",
      enableUnitSupervisor: false,
      enableSupportSupervisor: false,
    },
  });

  const departmentsData = [
    { name: "واحد فنی و مهندسی", code: "ENG" },
    { name: "واحد ماشین‌آلات و مکانیک", code: "MEC" },
    { name: "واحد ایمنی و HSE", code: "HSE" },
    { name: "واحد اداری و پشتیبانی", code: "ADM" },
  ];

  const departments: Record<string, string> = {};
  for (const dep of departmentsData) {
    const record = await prisma.department.upsert({
      where: { code: dep.code },
      update: { name: dep.name },
      create: dep,
    });
    departments[dep.code] = record.id;
  }

  const defaultPass = await bcrypt.hash("ChangeMe123!", 10);

  const usersData = [
    { fullName: "مدیر سیستم", username: "admin", role: "ADMIN", departmentId: departments["ADM"] },
    { fullName: "درخواست‌کننده نمونه", username: "requester1", role: "REQUESTER", departmentId: departments["ENG"] },
    { fullName: "سرپرست کارگاه نمونه", username: "site_supervisor", role: "SITE_SUPERVISOR", departmentId: departments["ENG"] },
    { fullName: "سرپرست انبار نمونه", username: "warehouse", role: "WAREHOUSE_SUPERVISOR", departmentId: departments["ADM"] },
    { fullName: "مسئول خرید نمونه", username: "buyer", role: "PROCUREMENT", departmentId: departments["ADM"] },
    { fullName: "مسئول امور مالی نمونه", username: "finance", role: "FINANCE", departmentId: departments["ADM"] },
    { fullName: "نگهبانی / حراست نمونه", username: "security", role: "SECURITY", departmentId: departments["HSE"] },
  ];

  for (const u of usersData) {
    await prisma.user.upsert({
      where: { username: u.username },
      update: { fullName: u.fullName, role: u.role, departmentId: u.departmentId },
      create: { ...u, passwordHash: defaultPass },
    });
  }

  const fuelTypes = [
    { name: "گازوئیل", unit: "لیتر" },
    { name: "بنزین", unit: "لیتر" },
    { name: "روغن موتور", unit: "لیتر" },
  ];
  for (const ft of fuelTypes) {
    await prisma.fuelItemType.upsert({
      where: { name: ft.name },
      update: { unit: ft.unit },
      create: ft,
    });
  }

  await prisma.fuelRecipient.upsert({
    where: { name: "پیمانکار نمونه" },
    update: {},
    create: { name: "پیمانکار نمونه", type: "CONTRACTOR", code: "C-01" },
  });

  console.log("Seed completed. Default login -> username: admin | password: ChangeMe123!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
