import "server-only";
import { randomBytes } from "node:crypto";
import type { ApplicationStatus, Prisma } from "@prisma/client";
import { currentTokenHash } from "@/lib/auth";
import type { currentActor } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasDataGrant, hasRole } from "@/lib/rbac";
import { travelDetails } from "@/lib/schemas/travel";
import { activeUser, conflict, employeeDepartment, missing, withApplication } from "@/lib/services/workflow";

type Actor = NonNullable<Awaited<ReturnType<typeof currentActor>>>;
type Draft = Parameters<typeof travelDetails>[0];

function applicationNo() {
  return "TR-" + randomBytes(12).toString("hex").toUpperCase();
}

export async function createTravel(actorId: string, input: Draft) {
  const hash = await currentTokenHash();
  return db.$transaction(async (tx) => {
    const actor = await activeUser(tx, actorId, hash);
    const department = employeeDepartment(actor);
    const travel = travelDetails(input);
    const created = await tx.application.create({ data: {
      applicationNo: applicationNo(), type: "TRAVEL", applicantId: actor.id, departmentId: department.id,
      title: input.title, totalAmountCents: travel.budgetCents, travel: { create: travel },
    }, select: { id: true } });
    return { id: String(created.id) };
  });
}

export async function editTravel(actorId: string, id: string, input?: Draft) {
  const appId = BigInt(id);
  return withApplication(actorId, appId, async (tx, actor) => {
    const app = await tx.application.findUnique({ where: { id: appId } });
    if (!app || app.applicantId !== actor.id || app.type !== "TRAVEL") missing();
    if (app.status !== "DRAFT") conflict();
    if (!input) {
      await tx.application.delete({ where: { id: appId } });
      return;
    }
    employeeDepartment(actor);
    const travel = travelDetails(input);
    await tx.application.update({ where: { id: appId }, data: {
      title: input.title, totalAmountCents: travel.budgetCents, travel: { update: travel }, revision: { increment: 1 },
    } });
  });
}

export async function reapply(actorId: string, id: string) {
  const appId = BigInt(id);
  return withApplication(actorId, appId, async (tx, actor) => {
    const app = await tx.application.findUnique({
      where: { id: appId }, include: { travel: true, replacement: { select: { id: true } } },
    });
    if (!app || app.applicantId !== actor.id || app.type !== "TRAVEL" || !app.travel) missing();
    if (app.status !== "REJECTED" && app.status !== "WITHDRAWN") conflict();
    const department = employeeDepartment(actor);
    if (app.replacement) return { id: String(app.replacement.id) };
    const { applicationId: _source, ...travel } = app.travel;
    const created = await tx.application.create({ data: {
      applicationNo: applicationNo(), type: app.type, applicantId: actor.id, departmentId: department.id,
      title: app.title, totalAmountCents: travel.budgetCents, travel: { create: travel },
      parentId: app.id, versionNo: app.versionNo + 1,
    }, select: { id: true } });
    return { id: String(created.id) };
  });
}

function visibility(actor: Actor): Prisma.ApplicationWhereInput {
  const id = BigInt(actor.id);
  const rules: Prisma.ApplicationWhereInput[] = [{ applicantId: id }];
  if (actor.status !== "ACTIVE") return { OR: rules };
  rules.push({ process: { nodes: { some: { activatedAt: { not: null }, assignments: { some: { assigneeId: id } } } } } });
  const now = new Date();
  if (hasDataGrant(actor, "VIEW_APPLICATION_CONTENT", ["type:TRAVEL"], now)
    || (hasRole(actor, "HEAD") && hasDataGrant(actor, "ENTERPRISE_SCOPE_QUERY", ["enterprise"], now))) {
    rules.push({ status: { not: "DRAFT" } });
  } else {
    const scopes = actor.grants.map(({ scope }) => scope).filter((scope) => /^application:[1-9]\d{0,18}$/.test(scope)
      && hasDataGrant(actor, "VIEW_APPLICATION_CONTENT", [scope], now));
    if (scopes.length) rules.push({ id: { in: scopes.map((scope) => BigInt(scope.slice(12))) }, status: { not: "DRAFT" } });
  }
  return { OR: rules };
}

export const pageSize = 20;

export function pageNumber(value?: string | null) {
  const page = Number(value ?? 1);
  return Number.isSafeInteger(page) && page >= 1 && page <= 1000000 ? page : 1;
}

const summaryFields = {
  id: true, title: true, applicationNo: true, status: true, versionNo: true, totalAmountCents: true,
} satisfies Prisma.ApplicationSelect;

function serializeSummary(row: Prisma.ApplicationGetPayload<{ select: typeof summaryFields }>) {
  return {
    id: String(row.id), title: row.title, applicationNo: row.applicationNo, status: row.status,
    versionNo: row.versionNo, totalAmountCents: Number(row.totalAmountCents),
  };
}

export async function listApplications(actor: Actor, page: number, scope: "visible" | "mine" = "visible", status?: ApplicationStatus) {
  const where: Prisma.ApplicationWhereInput = {
    type: "TRAVEL", status, ...(scope === "mine" ? { applicantId: BigInt(actor.id) } : visibility(actor)),
  };
  const [rows, total] = await db.$transaction([
    db.application.findMany({ where, select: summaryFields, take: pageSize, skip: (page - 1) * pageSize, orderBy: { id: "desc" } }),
    db.application.count({ where }),
  ]);
  return { list: rows.map(serializeSummary), total };
}

export async function listAssignments(actor: Actor, page: number, done: boolean) {
  const status = done ? { in: ["APPROVED", "REJECTED"] as const } : "PENDING" as const;
  if (actor.status !== "ACTIVE") return { list: [], total: 0 };
  const where: Prisma.ProcessAssignmentWhereInput = {
    assigneeId: BigInt(actor.id), status: typeof status === "string" ? status : { in: [...status.in] },
  };
  const [rows, total] = await db.$transaction([
    db.processAssignment.findMany({
      where, take: pageSize, skip: (page - 1) * pageSize, orderBy: { id: "desc" },
      select: { id: true, status: true, node: { select: { name: true, process: { select: { application: { select: summaryFields } } } } } },
    }),
    db.processAssignment.count({ where }),
  ]);
  return { list: rows.map((row) => ({ id: String(row.id), status: row.status, node: row.node.name, application: serializeSummary(row.node.process.application) })), total };
}

export async function applicationDetail(actor: Actor, id: string) {
  const app = await db.application.findFirst({
    where: { id: BigInt(id), type: "TRAVEL", ...visibility(actor) },
    include: {
      travel: true, applicant: { select: { name: true } }, department: { select: { name: true } },
      process: { select: { nodes: { orderBy: { seq: "asc" }, select: {
        name: true, seq: true, status: true, assignments: { orderBy: { id: "asc" }, select: {
          id: true, assigneeId: true, assigneeName: true, status: true,
        } },
      } } } },
      records: { orderBy: { id: "asc" } },
    },
  });
  if (!app || !app.travel) return null;
  const { applicationId: _travelId, budgetCents, ...travel } = app.travel;
  const snapshot = app.snapshot as { applicantName: string; departmentName: string; thresholdCents: string } | null;
  const owner = String(app.applicantId) === actor.id;
  const nodes = app.process?.nodes ?? [];
  const current = nodes.find(({ seq }) => seq === app.currentNodeSeq);
  const assignment = !owner && actor.status === "ACTIVE" && app.status === "PENDING"
    ? current?.assignments.find((item) => String(item.assigneeId) === actor.id && item.status === "PENDING") : undefined;
  return {
    ...serializeSummary(app), revision: app.revision, owner, snapshot: app.snapshot,
    applicantName: snapshot?.applicantName ?? app.applicant.name, departmentName: snapshot?.departmentName ?? app.department.name,
    parentId: app.parentId === null ? null : String(app.parentId), submittedAt: app.submittedAt,
    currentNodeSeq: app.currentNodeSeq, assignmentId: assignment ? String(assignment.id) : null,
    travel: { ...travel, budgetCents: Number(budgetCents) },
    nodes: nodes.map(({ assignments, ...node }) => ({ ...node, assignments: assignments.map(({ assigneeName, status }) => ({ assigneeName, status })) })),
    records: app.records.map(({ id, nodeSeq, actorName, action, comment, result, createdAt }) =>
      ({ id: String(id), nodeSeq, actorName, action, comment, result, createdAt })),
  };
}
