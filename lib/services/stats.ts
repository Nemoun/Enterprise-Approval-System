import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { hasDataGrant, hasRole } from "@/lib/rbac";
import { applicationType } from "@/lib/schemas/finance";
import { applicationStatus } from "@/lib/schemas/travel";
import { shanghaiDateRange } from "@/lib/schemas/query";
import type { StatsQuery } from "@/lib/schemas/query";
import type { Actor } from "@/lib/services/application-access";

export async function statsScopes(actor: Actor) {
  if (actor.status !== "ACTIVE") return { departments: [], enterprise: false };
  const managerScopes = actor.roles.flatMap(({ code, departmentId }) => code === "DEPT_MANAGER" && departmentId ? [departmentId] : []);
  const explicitScopes = actor.grants.flatMap(({ scope }) => /^department:[1-9]\d{0,18}$/.test(scope)
    && hasDataGrant(actor, "DEPT_STATS", [scope]) ? [scope.slice(11)] : []);
  const ids = [...new Set([...managerScopes, ...explicitScopes])].map(BigInt);
  const rows = ids.length ? await db.department.findMany({ where: { id: { in: ids } }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  return {
    departments: rows.map(({ id, name }) => ({ id: String(id), name })),
    enterprise: hasRole(actor, "HEAD") && hasDataGrant(actor, "ENTERPRISE_SCOPE_QUERY", ["enterprise"]),
  };
}

export async function statistics(actor: Actor, query: StatsQuery) {
  const me = BigInt(actor.id);
  const scopes = await statsScopes(actor);
  if ((query.scope === "department" && !scopes.departments.some(({ id }) => id === query.departmentId))
    || (query.scope === "enterprise" && !scopes.enterprise)) {
    throw new HttpError(403, "STATS_FORBIDDEN", "没有该统计范围的权限。");
  }
  const personal = query.scope === "personal";
  const where: Prisma.ApplicationWhereInput = {
    type: { in: applicationType.options }, submittedAt: shanghaiDateRange(query.from, query.to),
    ...(personal ? { applicantId: me } : {
      status: { not: "DRAFT" as const },
      departmentId: query.scope === "department" ? BigInt(query.departmentId!) : undefined,
    }),
  };
  const [groups, pendingTasks] = await db.$transaction(async (tx) => Promise.all([
    tx.application.groupBy({ by: ["type", "status"], where, orderBy: [{ type: "asc" }, { status: "asc" }],
      _count: { _all: true }, _sum: { totalAmountCents: true } }),
    tx.processAssignment.count({
      where: { assigneeId: me, status: "PENDING", node: { status: "PENDING", process: { status: "PENDING" } } },
    }),
  ]));
  const statusTotals = applicationStatus.options.map((status) => ({
    status, count: groups.filter((group) => group.status === status).reduce((sum, group) => sum + group._count._all, 0),
  }));
  const typeTotals = applicationType.options.map((type) => {
    const rows = groups.filter((group) => group.type === type);
    return {
      type, count: rows.reduce((sum, row) => sum + row._count._all, 0),
      approvedAmountCents: String(rows.find((row) => row.status === "APPROVED")?._sum.totalAmountCents ?? 0n),
    };
  });
  return {
    scope: query.scope, departmentId: query.scope === "department" ? query.departmentId : null,
    total: statusTotals.reduce((sum, item) => sum + item.count, 0),
    pendingTasks: personal && actor.status === "ACTIVE" ? pendingTasks : null,
    approvedAmountCents: String(typeTotals.reduce((sum, item) => sum + BigInt(item.approvedAmountCents), 0n)),
    statusTotals, typeTotals,
  };
}
