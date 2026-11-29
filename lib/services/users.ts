import "server-only";
import { compare, hash } from "bcryptjs";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { currentTokenHash, newToken, sessionLifetime, tokenHash } from "@/lib/auth";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import type { registration, login, profile } from "@/lib/schemas/accounts";

export async function departmentOptions() {
  const departments = await db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  return departments.map(({ id, name }) => ({ id: String(id), name }));
}

export async function register(input: z.infer<typeof registration>) {
  const departmentId = BigInt(input.requested_department_id);
  if (!await db.department.findUnique({ where: { id: departmentId }, select: { id: true } })) {
    throw new HttpError(400, "INVALID_DEPARTMENT", "请选择有效部门。");
  }
  await db.user.create({ data: {
    username: input.username, name: input.name, email: input.email,
    requestedDepartmentId: departmentId, passwordHash: await hash(input.password, 12),
  } });
}

async function checkLoginLimit(username: string) {
  const minute = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  const attempts = await db.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO login_throttles (username, window_start, attempts) VALUES (${username}, ${minute}, 1)
      ON DUPLICATE KEY UPDATE
        attempts = IF(window_start < ${minute}, 1, LEAST(attempts + 1, 6)),
        window_start = GREATEST(window_start, ${minute})
    `;
    return (await tx.loginThrottle.findUniqueOrThrow({ where: { username } })).attempts;
  });
  if (attempts > 5) throw new HttpError(429, "LOGIN_LIMIT", "登录尝试过多，请稍后再试。");
}

// Equalize bcrypt work for unknown usernames.
const dummyHash = "$2b$12$LJ3m4ys3Lg9jH64U6emYf.c62e3b7qFtUyLMCJ1UGBN2Y.Eqqx/9G";

export async function signIn(input: z.infer<typeof login>) {
  await checkLoginLimit(input.username);
  const user = await db.user.findUnique({
    where: { username: input.username }, select: { id: true, status: true, passwordHash: true },
  });
  const valid = await compare(input.password, user?.passwordHash ?? dummyHash);
  const invalid = new HttpError(401, "INVALID_LOGIN", "用户名或密码错误，或账号不可用。");
  if (!valid || !user || user.status === "DISABLED") throw invalid;

  const token = newToken();
  const expires = new Date(Date.now() + sessionLifetime);
  await db.$transaction(async (tx) => {
    await lockUsers(tx, [user.id]);
    const current = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
    if (current.status === "DISABLED" || current.passwordHash !== user.passwordHash) throw invalid;
    await tx.session.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date() } } });
    await tx.session.create({ data: { userId: user.id, tokenHash: tokenHash(token), expiresAt: expires } });
  });
  return { token, expires };
}

export async function lockUsers(tx: Prisma.TransactionClient, ids: bigint[]) {
  const ordered = [...new Set(ids)].sort((a, b) => a < b ? -1 : 1);
  for (const id of ordered) await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
}

export async function assertLiveSession(tx: Prisma.TransactionClient, userId: bigint, hash: string | null) {
  const session = hash && await tx.session.findUnique({ where: { tokenHash: hash } });
  if (!session || session.userId !== userId || session.expiresAt <= new Date()) {
    throw new HttpError(401, "AUTH_REQUIRED", "请重新登录。");
  }
}

export async function editProfile(id: string, input: z.infer<typeof profile>) {
  const userId = BigInt(id);
  const token = await currentTokenHash();
  const newHash = "newPassword" in input ? await hash(input.newPassword, 12) : null;
  return db.$transaction(async (tx) => {
    await lockUsers(tx, [userId]);
    await assertLiveSession(tx, userId, token);
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.status !== "ACTIVE") throw new HttpError(403, "READ_ONLY", "当前账号只能查看个人资料。");
    if ("currentPassword" in input && newHash) {
      if (!await compare(input.currentPassword, user.passwordHash)) {
        throw new HttpError(400, "WRONG_PASSWORD", "当前密码不正确。");
      }
      await tx.user.update({ where: { id: userId }, data: { passwordHash: newHash } });
      await tx.session.deleteMany({ where: { userId } });
      return { signedOut: true };
    }
    if ("name" in input) await tx.user.update({ where: { id: userId }, data: input });
    return { signedOut: false };
  });
}
