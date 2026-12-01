import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function seed() {
  const departments = ["研发部", "市场部", "财务部"];
  const roles = [
    ["EMPLOYEE", "普通员工"],
    ["DEPT_MANAGER", "部门负责人"],
    ["FINANCE", "财务审批人"],
    ["HEAD", "企业负责人"],
    ["ADMIN", "系统管理员"],
  ];

  const expenseTypes = [
    ["TRANSPORT", "交通"], ["LODGING", "住宿"], ["MEALS", "餐饮"], ["OFFICE", "办公"], ["OTHER", "其他"],
  ];

  await db.$transaction([
    ...expenseTypes.map(([code, name]) =>
      db.expenseType.upsert({ where: { code }, create: { code, name }, update: {} }),
    ),
    db.systemConfig.upsert({
      where: { key: "PURCHASE_HIGH_AMOUNT_CENTS" },
      create: { key: "PURCHASE_HIGH_AMOUNT_CENTS", value: "500000", description: "采购企业终审阈值（分）" },
      update: {},
    }),
    db.systemConfig.upsert({
      where: { key: "TRAVEL_HIGH_AMOUNT_CENTS" },
      create: { key: "TRAVEL_HIGH_AMOUNT_CENTS", value: "500000", description: "差旅企业终审阈值（分）" },
      update: {},
    }),
    ...departments.map((name) =>
      db.department.upsert({ where: { name }, create: { name }, update: {} }),
    ),
    ...roles.map(([code, name]) =>
      db.role.upsert({ where: { code }, create: { code, name }, update: {} }),
    ),
  ]);
}

seed()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
