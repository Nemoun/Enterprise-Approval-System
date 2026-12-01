import "server-only";
import type { Prisma } from "@prisma/client";
import type { currentActor } from "@/lib/auth";
import { hasDataGrant, hasRole } from "@/lib/rbac";

export type Actor = NonNullable<Awaited<ReturnType<typeof currentActor>>>;

function participated(id: bigint): Prisma.ApplicationWhereInput {
  return { process: { nodes: { some: { activatedAt: { not: null }, assignments: { some: { assigneeId: id } } } } } };
}

function linkedSource(id: bigint): Prisma.ApplicationWhereInput {
  return { status: "APPROVED", type: { in: ["TRAVEL", "PURCHASE"] },
    linkedExpenses: { some: { application: { type: "EXPENSE", ...participated(id) } } } };
}

function participants(actor: Actor): Prisma.ApplicationWhereInput[] {
  const id = BigInt(actor.id);
  return actor.status === "ACTIVE"
    ? [{ applicantId: id }, participated(id), linkedSource(id)]
    : [{ applicantId: id }];
}

export function visibility(actor: Actor): Prisma.ApplicationWhereInput {
  const rules = participants(actor);
  if (actor.status !== "ACTIVE") return { OR: rules };
  const now = new Date();
  if (hasRole(actor, "HEAD") && hasDataGrant(actor, "ENTERPRISE_SCOPE_QUERY", ["enterprise"], now)) {
    rules.push({ status: { not: "DRAFT" } });
  } else {
    const scopes = actor.grants.filter((grant) => grant.permissionCode === "VIEW_APPLICATION_CONTENT"
      && !grant.revokedAt && (!grant.expiresAt || grant.expiresAt > now)).map(({ scope }) => scope);
    const types = scopes.filter((scope) => scope.startsWith("type:")).map((scope) => scope.slice(5));
    const ids = scopes.filter((scope) => /^application:[1-9]\d{0,18}$/.test(scope)).map((scope) => BigInt(scope.slice(12)));
    if (types.length) rules.push({ type: { in: types }, status: { not: "DRAFT" } });
    if (ids.length) rules.push({ id: { in: ids }, status: { not: "DRAFT" } });
  }
  return { OR: rules };
}

export function receiptVisibility(actor: Actor, application: { id: bigint; type: string }): Prisma.ApplicationWhereInput {
  return hasDataGrant(actor, "VIEW_RECEIPT", [`application:${application.id}`, `type:${application.type}`])
    ? visibility(actor)
    : { OR: participants(actor) };
}
