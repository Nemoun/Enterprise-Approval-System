import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

if (existsSync(".env")) process.loadEnvFile(".env");

const db = new PrismaClient();

async function bootstrap() {
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password) > 72 || password.includes("\0")) {
    throw new Error("请设置 BOOTSTRAP_ADMIN_PASSWORD，至少 12 个字符且不超过 72 字节。");
  }
  const username = process.env.BOOTSTRAP_ADMIN_USERNAME?.trim().toLowerCase() || "admin";
  if (!/^[a-z0-9_.-]{3,50}$/.test(username)) throw new Error("初始管理员用户名格式无效。");
  const passwordHash = await hash(password, 12);
  const created = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM roles WHERE code = 'ADMIN' FOR UPDATE`;
    const role = await tx.role.findUnique({ where: { code: "ADMIN" } });
    if (!role) throw new Error("请先执行 db:migrate 和 db:seed。");
    const existing = await tx.userRole.findFirst({ where: { roleId: role.id, revokedAt: null, user: { status: "ACTIVE" } } });
    if (existing) return false;
    if (await tx.user.findUnique({ where: { username }, select: { id: true } })) {
      throw new Error("用户名已被使用，请为初始管理员选择其他用户名。");
    }
    const user = await tx.user.create({ data: {
      username, name: "系统管理员", email: `${username}@example.invalid`, passwordHash, status: "ACTIVE",
    } });
    await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });
    await tx.auditLog.create({ data: {
      operatorId: user.id, targetId: user.id, targetType: "USER", action: "BOOTSTRAP_ADMIN",
    } });
    return true;
  });
  console.log(created ? "已创建初始管理员。" : "已有启用的管理员。");
}

bootstrap()
  .catch((error: unknown) => {
    console.error(error instanceof Error && error.name === "Error" ? error.message : "管理员初始化失败，请检查迁移、种子和数据库连接。");
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
