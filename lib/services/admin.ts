import "server-only";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { currentTokenHash } from "@/lib/auth";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import type { userChange, grant, departmentEdit, roleEdit } from "@/lib/schemas/accounts";
import { assertLiveSession, lockUsers } from "@/lib/services/users";

function reject(message: string, status = 400): never {
  throw new HttpError(status, status === 403 ? "FORBIDDEN" : status === 404 ? "NOT_FOUND" : status === 409 ? "CONFLICT" : "INVALID_CHANGE", message);
}

export async function asAdmin<T>(actorId: string, run: (tx: Prisma.TransactionClient, actor: bigint) => Promise<T>, target?: bigint, isolationLevel?: Prisma.TransactionIsolationLevel) {
  const actor = BigInt(actorId);
  const hash = await currentTokenHash();
  return db.$transaction(async (tx) => {
    await lockUsers(tx, target === undefined ? [actor] : [actor, target]);
    await assertLiveSession(tx, actor, hash);
    const admin = await tx.userRole.findFirst({ where: {
      userId: actor, departmentId: null, revokedAt: null, user: { status: "ACTIVE" }, role: { code: "ADMIN" },
    }, select: { id: true } });
    if (!admin) reject("仅系统管理员可操作。", 403);
    return run(tx, actor);
  }, { isolationLevel });
}

export function audit(tx: Prisma.TransactionClient, operatorId: bigint, targetType: string, targetId: bigint, action: string, detail: Prisma.InputJsonObject) {
  return tx.auditLog.create({ data: { operatorId, targetType, targetId, action, detail } });
}

async function checkDepartment(tx: Prisma.TransactionClient, id: bigint) {
  if (!await tx.department.findUnique({ where: { id }, select: { id: true } })) reject("部门不存在。");
}

const userListFields = {
  id: true, username: true, name: true, email: true, status: true,
  department: { select: { id: true, name: true } },
  requestedDepartment: { select: { id: true, name: true } },
  roles: { where: { revokedAt: null }, select: { role: { select: { code: true, name: true } }, department: { select: { id: true, name: true } } } },
} satisfies Prisma.UserSelect;

const briefDepartment = (department: { id: bigint; name: string } | null) =>
  department && { id: String(department.id), name: department.name };

export async function listUsers(page: number, pageSize: number) {
  const [list, total] = await db.$transaction([
    db.user.findMany({ select: userListFields, orderBy: [{ status: "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
    db.user.count(),
  ]);
  return { total, list: list.map((user) => ({
    ...user, id: String(user.id), department: briefDepartment(user.department),
    requestedDepartment: briefDepartment(user.requestedDepartment),
    roles: user.roles.map(({ role, department }) => ({ ...role, department: briefDepartment(department) })),
  })) };
}

export async function changeUser(actorId: string, input: z.infer<typeof userChange>) {
  const id = BigInt(input.userId);
  return asAdmin(actorId, async (tx, actor) => {
    if (id === actor) reject("请由其他管理员变更你的账号、角色或部门。", 403);
    const user = await tx.user.findUnique({ where: { id } });
    if (!user) reject("用户不存在。", 404);
    if (input.action === "disable") {
      if (user.status === "DISABLED") return;
      await tx.user.update({ where: { id }, data: { status: "DISABLED" } });
      await tx.session.deleteMany({ where: { userId: id } });
      await audit(tx, actor, "USER", id, "DISABLE", { previousStatus: user.status });
      return;
    }
    if (!("role" in input)) {
      if (user.status !== (input.action === "confirm" ? "PENDING" : "DISABLED")) reject("账号状态已变化。", 409);
      const departmentId = BigInt(input.departmentId);
      await checkDepartment(tx, departmentId);
      const employee = await tx.role.findUniqueOrThrow({ where: { code: "EMPLOYEE" } });
      const assigned = await tx.userRole.findFirst({ where: { userId: id, roleId: employee.id, revokedAt: null } });
      await tx.user.update({ where: { id }, data: { departmentId, status: "ACTIVE" } });
      if (!assigned) await tx.userRole.create({ data: { userId: id, roleId: employee.id, grantedBy: actor } });
      await audit(tx, actor, "USER", id, input.action === "confirm" ? "CONFIRM" : "ENABLE",
        { departmentId: input.departmentId, assignedEmployee: !assigned });
      return;
    }
    if (user.status !== "ACTIVE") reject("仅可为已启用账号变更角色。", 409);
    if ((input.role === "DEPT_MANAGER") !== Boolean(input.departmentId)) reject("仅部门负责人角色需要部门作用域。");
    const departmentId = input.departmentId ? BigInt(input.departmentId) : null;
    if (departmentId) await checkDepartment(tx, departmentId);
    const role = await tx.role.findUniqueOrThrow({ where: { code: input.role } });
    const current = await tx.userRole.findFirst({ where: { userId: id, roleId: role.id, departmentId, revokedAt: null } });
    if (input.action === "grantRole") {
      if (current) return;
      await tx.userRole.create({ data: { userId: id, roleId: role.id, departmentId, grantedBy: actor } });
    } else {
      if (!current) return;
      await tx.userRole.update({ where: { id: current.id }, data: { revokedAt: new Date() } });
      await tx.session.deleteMany({ where: { userId: id } });
    }
    await audit(tx, actor, "USER", id, input.action === "grantRole" ? "GRANT_ROLE" : "REVOKE_ROLE",
      { role: input.role, departmentId: input.departmentId ?? null });
  }, id);
}

export async function saveDepartment(actorId: string, input: { name: string } | z.infer<typeof departmentEdit>) {
  return asAdmin(actorId, async (tx, actor) => {
    const previous = "id" in input ? await tx.department.findUnique({ where: { id: BigInt(input.id) } }) : null;
    if ("id" in input && !previous) reject("部门不存在。", 404);
    const row = previous
      ? await tx.department.update({ where: { id: previous.id }, data: { name: input.name } })
      : await tx.department.create({ data: { name: input.name } });
    await audit(tx, actor, "DEPARTMENT", row.id, previous ? "UPDATE" : "CREATE", { from: previous?.name ?? null, to: row.name });
    return { id: String(row.id), name: row.name };
  });
}

export async function listRoles() {
  const roles = await db.role.findMany({ select: { code: true, name: true, description: true }, orderBy: { code: "asc" } });
  return roles;
}

export async function editRole(actorId: string, input: z.infer<typeof roleEdit>) {
  return asAdmin(actorId, async (tx, actor) => {
    const previous = await tx.role.findUniqueOrThrow({ where: { code: input.code } });
    const updated = await tx.role.update({ where: { id: previous.id }, data: { name: input.name, description: input.description || null } });
    await audit(tx, actor, "ROLE", updated.id, "UPDATE", { from: { name: previous.name, description: previous.description }, to: { name: updated.name, description: updated.description } });
  });
}

export async function listGrants() {
  const rows = await db.accessGrant.findMany({ where: { revokedAt: null }, orderBy: { id: "desc" },
    select: { id: true, permissionCode: true, scope: true, expiresAt: true, user: { select: { username: true } } } });
  return rows.map((row) => ({ ...row, id: String(row.id) }));
}

export async function changeGrant(actorId: string, input: z.infer<typeof grant> | { id: string }) {
  const existing = "id" in input ? await db.accessGrant.findUnique({ where: { id: BigInt(input.id) }, select: { userId: true } }) : null;
  if ("id" in input && !existing) reject("授权不存在。", 404);
  const userId = "userId" in input ? BigInt(input.userId) : existing!.userId;
  return asAdmin(actorId, async (tx, actor) => {
    if (userId === actor) reject("请由其他管理员变更你的数据访问授权。", 403);
    if ("id" in input) {
      const id = BigInt(input.id);
      const changed = await tx.accessGrant.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
      if (changed.count) await audit(tx, actor, "GRANT", id, "REVOKE", { userId: String(userId) });
      return;
    }
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (user?.status !== "ACTIVE") reject("仅可为已启用账号授权。", 409);
    if (input.permission === "DEPT_STATS") await checkDepartment(tx, BigInt(input.scope.split(":")[1]));
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    const now = new Date();
    if (expiresAt && expiresAt <= now) reject("到期时间必须晚于当前时间。");
    const current = await tx.accessGrant.findFirst({ where: {
      userId, permissionCode: input.permission, scope: input.scope, revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    } });
    if (current) reject("此范围已有有效授权。", 409);
    const row = await tx.accessGrant.create({ data: { userId, permissionCode: input.permission, scope: input.scope, expiresAt, grantedBy: actor } });
    await audit(tx, actor, "GRANT", row.id, "GRANT", { userId: input.userId, permission: input.permission, scope: input.scope, expiresAt: input.expiresAt ?? null });
  }, userId);
}

export async function updateThreshold(actorId: string, cents: bigint, key: string) {
  return asAdmin(actorId, async (tx, actor) => {
    const previous = await tx.systemConfig.findUnique({ where: { key } });
    const value = String(cents);
    const row = await tx.systemConfig.upsert({
      where: { key },
      create: { key, value, updatedBy: actor },
      update: { value, updatedBy: actor },
    });
    await audit(tx, actor, "CONFIG", row.id, "UPDATE", { key, from: previous?.value ?? null, to: value });
  });
}

export async function expenseTypeList() {
  const types = await db.expenseType.findMany({ orderBy: { id: "asc" }, select: { id: true, code: true, name: true, isActive: true } });
  return types.map((type) => ({ ...type, id: String(type.id) }));
}

export async function saveExpenseType(actorId: string, input: { code: string; name: string; isActive: boolean }) {
  return asAdmin(actorId, async (tx, actor) => {
    const previous = await tx.expenseType.findUnique({ where: { code: input.code } });
    const row = await tx.expenseType.upsert({
      where: { code: input.code }, create: input, update: { name: input.name, isActive: input.isActive },
    });
    await audit(tx, actor, "EXPENSE_TYPE", row.id, previous ? "UPDATE" : "CREATE", {
      code: input.code, previous: previous ? { name: previous.name, isActive: previous.isActive } : null,
      name: row.name, isActive: row.isActive,
    });
  });
}
