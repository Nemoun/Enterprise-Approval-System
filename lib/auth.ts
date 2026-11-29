import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { hasRole } from "@/lib/rbac";

export const sessionCookie = "approval_session";
export const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

export async function setSession(token: string, expires: Date) {
  (await cookies()).set(sessionCookie, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.SESSION_COOKIE_SECURE !== "false" && process.env.NODE_ENV === "production",
    path: "/", expires,
  });
}

export async function currentTokenHash() {
  const token = (await cookies()).get(sessionCookie)?.value;
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? tokenHash(token) : null;
}

export async function currentActor() {
  const hash = await currentTokenHash();
  if (!hash) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hash },
    select: { expiresAt: true, user: { select: {
      id: true, username: true, name: true, email: true, status: true,
      department: { select: { id: true, name: true } },
      requestedDepartment: { select: { id: true, name: true } },
      roles: { where: { revokedAt: null }, select: { departmentId: true, role: { select: { code: true, name: true } }, department: { select: { name: true } } } },
      grants: { where: { revokedAt: null }, select: { permissionCode: true, scope: true, expiresAt: true, revokedAt: true } },
    } } },
  });
  if (!session || session.expiresAt <= new Date() || session.user.status === "DISABLED") return null;
  const user = session.user;
  const departmentView = (department: typeof user.department) =>
    department && { id: String(department.id), name: department.name };
  return {
    ...user, id: String(user.id), department: departmentView(user.department),
    requestedDepartment: departmentView(user.requestedDepartment),
    roles: user.roles.map(({ role, departmentId, department }) =>
      ({ ...role, departmentId: departmentId === null ? null : String(departmentId), departmentName: department?.name })),
  };
}

export async function requireActor(admin = false) {
  const actor = await currentActor();
  if (!actor) throw new HttpError(401, "AUTH_REQUIRED", "请先登录。");
  if (admin && !hasRole(actor, "ADMIN")) throw new HttpError(403, "FORBIDDEN", "仅系统管理员可操作。");
  return actor;
}

export async function logout() {
  const hash = await currentTokenHash();
  if (hash) await db.session.deleteMany({ where: { tokenHash: hash } });
  (await cookies()).delete(sessionCookie);
}
