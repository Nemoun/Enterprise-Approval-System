import "server-only";
import type { ApplicationStatus, Prisma } from "@prisma/client";
import { after } from "next/server";
import { currentTokenHash } from "@/lib/auth";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { applicationType, defaultPurchaseThresholdCents, purchaseThresholdKey } from "@/lib/schemas/finance";
import { defaultTravelThresholdCents, travelThresholdKey } from "@/lib/schemas/travel";
import { financeSubmissionTotal } from "@/lib/services/finance";
import { customSubmission } from "@/lib/services/templates";
import { notify } from "@/lib/services/notifications";
import type { NotificationEvent } from "@/lib/services/notifications";
import { emitChange } from "@/lib/services/events";
import { sendNotificationMail } from "@/lib/services/mail";
import { assertLiveSession, lockUsers } from "@/lib/services/users";

export type Transaction = Prisma.TransactionClient;

export function conflict(): never {
  throw new HttpError(409, "WORKFLOW_CHANGED", "申请状态已变化，请刷新后重试。");
}

export function missing(): never {
  throw new HttpError(404, "NOT_FOUND", "找不到申请或待办。");
}

export async function withApplication<T>(actorId: string, id: bigint, run: (tx: Transaction, actor: Awaited<ReturnType<typeof activeUser>>) => Promise<T>) {
  const hash = await currentTokenHash();
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM applications WHERE id = ${id} FOR UPDATE`;
    return run(tx, await activeUser(tx, actorId, hash));
  }, { isolationLevel: "ReadCommitted" });
}

type QueueNotification = (...args: Parameters<typeof notify> extends [Transaction, ...infer Args] ? Args : never) => Promise<void>;

async function withWorkflowUpdates(
  actorId: string,
  appId: bigint,
  run: (tx: Transaction, actor: Awaited<ReturnType<typeof activeUser>>, queue: QueueNotification, changed: Set<string>) => Promise<void>,
) {
  const outgoing: NotificationEvent[] = [];
  const changed = new Set([actorId]);
  await withApplication(actorId, appId, (tx, actor) => run(tx, actor, async (...args) => {
    const events = await notify(tx, ...args);
    outgoing.push(...events);
    for (const event of events) changed.add(String(event.userId));
  }, changed));
  for (const userId of changed) emitChange(userId);
  if (outgoing.length && process.env.SMTP_HOST) after(() => sendNotificationMail(outgoing));
}

export async function activeUser(tx: Transaction, id: string, hash: string | null) {
  const userId = BigInt(id);
  await lockUsers(tx, [userId]);
  await assertLiveSession(tx, userId, hash);
  const user = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, name: true, status: true, department: { select: { id: true, name: true } },
      roles: { where: { revokedAt: null, departmentId: null }, select: { role: { select: { code: true } } } } },
  });
  if (user.status !== "ACTIVE") throw new HttpError(403, "READ_ONLY", "仅启用账号可以办理申请。");
  return user;
}

export function employeeDepartment(actor: Awaited<ReturnType<typeof activeUser>>) {
  if (!actor.department || !actor.roles.some(({ role }) => role.code === "EMPLOYEE")) {
    throw new HttpError(403, "EMPLOYEE_REQUIRED", "需要已分配部门的员工账号。");
  }
  return actor.department;
}

export async function threshold(tx: Pick<Transaction, "systemConfig"> = db, type: "TRAVEL" | "PURCHASE" = "TRAVEL") {
  const key = type === "TRAVEL" ? travelThresholdKey : purchaseThresholdKey;
  const fallback = type === "TRAVEL" ? defaultTravelThresholdCents : defaultPurchaseThresholdCents;
  const config = await tx.systemConfig.findUnique({ where: { key } });
  return BigInt(config?.value ?? fallback);
}

async function approvalPath(tx: Transaction, applicantId: bigint, departmentId: bigint, high: boolean) {
  const roles = await tx.userRole.findMany({
    where: {
      revokedAt: null, userId: { not: applicantId }, user: { status: "ACTIVE" },
      OR: [
        { departmentId, role: { code: "DEPT_MANAGER" } },
        { departmentId: null, role: { code: { in: ["FINANCE", "HEAD"] } } },
      ],
    },
    select: { role: { select: { code: true } }, user: { select: { id: true, name: true, department: { select: { name: true } } } } },
    orderBy: [{ userId: "asc" }, { id: "asc" }],
  });
  function candidates(code: string) {
    const users = roles.filter(({ role }) => role.code === code).map(({ user }) => user);
    return [...new Map(users.map((user) => [user.id, user])).values()];
  }
  const head = candidates("HEAD").slice(0, 1);
  const rules = [
    { name: "部门负责人审批", code: "DEPT_MANAGER", mergeRule: "SINGLE" as const },
    { name: "财务审批", code: "FINANCE", mergeRule: "ANY" as const },
    ...(high ? [{ name: "企业负责人审批", code: "HEAD", mergeRule: "SINGLE" as const }] : []),
  ];
  return rules.map((step, index) => {
    const available = candidates(step.code);
    const selected = step.mergeRule === "SINGLE" ? available.slice(0, 1) : available;
    const assignees = selected.length > 0 ? selected : head;
    if (assignees.length === 0) {
      throw new HttpError(409, "NO_APPROVER", `${step.name}缺少可用审批人，请联系管理员。`);
    }
    return { ...step, seq: index + 1, fallback: selected.length === 0, assignees };
  });
}

function record(tx: Transaction, application: { id: bigint; versionNo: number }, actor: { id: bigint; name: string },
  action: string, result: ApplicationStatus, nodeSeq: number | null, comment?: string) {
  return tx.approvalRecord.create({ data: {
    applicationId: application.id, versionNo: application.versionNo, nodeSeq,
    actorId: actor.id, actorName: actor.name, action, comment, result,
  } });
}

export async function submitApplication(actorId: string, id: string) {
  return withWorkflowUpdates(actorId, BigInt(id), async (tx, actor, queue) => {
    const app = await tx.application.findUnique({ where: { id: BigInt(id) }, include: { travel: true } });
    if (!app || app.applicantId !== actor.id || !applicationType.safeParse(app.type).success) missing();
    if (app.status !== "DRAFT") conflict();
    const department = employeeDepartment(actor);
    const details = app.travel;
    if (app.type === "TRAVEL" && (!details || details.endTime < details.startTime || details.budgetCents < 0n)) {
      throw new HttpError(400, "INVALID_TRAVEL", "请校验差旅时间和预算后重新提交。");
    }
    const custom = app.type === "CUSTOM" ? await customSubmission(tx, app, department.id) : null;
    const amount = custom ? 0n : app.type === "TRAVEL" ? details!.budgetCents : await financeSubmissionTotal(tx, app);
    const limit = custom || app.type === "EXPENSE" ? null : await threshold(tx, app.type === "PURCHASE" ? "PURCHASE" : "TRAVEL");
    const high = !custom && (limit === null || amount >= limit);
    const steps = custom?.steps ?? await approvalPath(tx, actor.id, department.id, high);
    const now = new Date();
    const snapshot = {
      applicantName: actor.name, departmentName: department.name, departmentId: String(department.id),
      ...(custom ? { template: custom.template } : {}),
      thresholdCents: limit === null ? null : String(limit), budgetCents: String(amount), requiresHead: high, comparator: limit === null ? null : ">=",
      steps: steps.map(({ assignees, ...step }) => ({ ...step, assignees: assignees.map((user) => ({
        id: String(user.id), name: user.name, departmentName: user.department?.name ?? null,
      })) })),
    };
    await tx.processInstance.create({ data: {
      applicationId: app.id, status: "PENDING", startedAt: now, templateVersionId: app.templateVersionId,
      nodes: { create: steps.map((step) => ({
        name: step.name, seq: step.seq, mergeRule: step.mergeRule,
        status: step.seq === 1 ? "PENDING" : "WAITING", activatedAt: step.seq === 1 ? now : null,
        assignments: { create: step.assignees.map((user) => ({
          assigneeId: user.id, assigneeName: user.name, status: step.seq === 1 ? "PENDING" : "WAITING",
        })) },
      })) },
    } });
    const updated = await tx.application.updateMany({ where: { id: app.id, status: "DRAFT", revision: app.revision }, data: {
      status: "PENDING", totalAmountCents: amount, departmentId: department.id,
      submittedAt: now, currentNodeSeq: 1, snapshot, revision: { increment: 1 },
    } });
    if (!updated.count) conflict();
    await record(tx, app, actor, "SUBMIT", "PENDING", null);
    await queue(app.id, steps[0].assignees.map((user) => user.id), "TODO", "node:1", app.type);
  });
}

async function finish(tx: Transaction, processId: bigint, status: "REJECTED" | "APPROVED" | "WITHDRAWN", now: Date) {
  await tx.processAssignment.updateMany({
    where: { node: { processId }, status: { in: ["WAITING", "PENDING"] } }, data: { status: "SKIPPED" },
  });
  await tx.processNode.updateMany({
    where: { processId, status: { in: ["WAITING", "PENDING"] } }, data: { status: "SKIPPED", actedAt: now },
  });
  await tx.processInstance.update({ where: { id: processId }, data: { status, finishedAt: now } });
}

export async function actOnAssignment(actorId: string, assignmentId: string, approved: boolean, comment?: string) {
  const id = BigInt(assignmentId);
  const initial = await db.processAssignment.findFirst({
    where: { id, assigneeId: BigInt(actorId) }, select: { node: { select: { process: { select: { applicationId: true } } } } },
  });
  if (!initial) missing();
  const appId = initial.node.process.applicationId;
  return withWorkflowUpdates(actorId, appId, async (tx, actor, queue, changed) => {
    const assignment = await tx.processAssignment.findUniqueOrThrow({
      where: { id }, include: { node: { include: { process: { include: { application: true } } } } },
    });
    const { node } = assignment;
    const { application: app } = node.process;
    changed.add(String(app.applicantId));
    const activeAssignments = await tx.processAssignment.findMany({ where: { nodeId: node.id, status: "PENDING" }, select: { assigneeId: true } });
    for (const { assigneeId } of activeAssignments) changed.add(String(assigneeId));
    if (assignment.assigneeId !== actor.id || app.applicantId === actor.id) {
      throw new HttpError(403, "FORBIDDEN", "不能处理这条审批待办。");
    }
    if (app.status !== "PENDING" || app.currentNodeSeq !== node.seq
      || node.status !== "PENDING" || assignment.status !== "PENDING") conflict();

    const now = new Date();
    const decision = approved ? "APPROVED" : "REJECTED";
    const affected = await tx.processAssignment.updateMany({
      where: { id, status: "PENDING" }, data: { status: decision, comment, actedAt: now },
    });
    if (!affected.count) conflict();

    let result: ApplicationStatus = "PENDING";
    let currentNodeSeq: number | null = node.seq;
    const stillPending = !approved && node.mergeRule === "ANY" && await tx.processAssignment.count({
      where: { nodeId: node.id, status: "PENDING" },
    });
    if (!stillPending) {
      await tx.processNode.update({ where: { id: node.id }, data: { status: decision, actedAt: now } });
      if (!approved) result = "REJECTED";
      else {
        await tx.processAssignment.updateMany({ where: { nodeId: node.id, status: "PENDING" }, data: { status: "SKIPPED" } });
        const next = await tx.processNode.findFirst({
          where: { processId: node.processId, seq: { gt: node.seq }, status: "WAITING" },
          orderBy: { seq: "asc" }, include: { assignments: { select: { assigneeId: true } } },
        });
        if (next) {
          await tx.processNode.update({ where: { id: next.id }, data: { status: "PENDING", activatedAt: now } });
          await tx.processAssignment.updateMany({ where: { nodeId: next.id, status: "WAITING" }, data: { status: "PENDING" } });
          currentNodeSeq = next.seq;
          await queue(app.id, next.assignments.map(({ assigneeId }) => assigneeId), "TODO", `node:${next.seq}`, app.type);
        } else result = "APPROVED";
      }
      if (result !== "PENDING") {
        currentNodeSeq = null;
        await finish(tx, node.processId, result, now);
        await queue(app.id, [app.applicantId], result, "result", app.type);
      }
    }
    const updated = await tx.application.updateMany({
      where: { id: app.id, status: "PENDING", currentNodeSeq: node.seq, revision: app.revision },
      data: { status: result, currentNodeSeq, revision: { increment: 1 } },
    });
    if (!updated.count) conflict();
    await record(tx, app, actor, approved ? "APPROVE" : "REJECT", result, node.seq, comment);
  });
}

export async function withdraw(actorId: string, id: string, revision: number) {
  const appId = BigInt(id);
  return withWorkflowUpdates(actorId, appId, async (tx, actor, queue) => {
    const app = await tx.application.findUnique({ where: { id: appId }, include: { process: true } });
    if (!app || app.applicantId !== actor.id || !applicationType.safeParse(app.type).success) missing();
    if (app.status !== "PENDING" || !app.process || app.revision !== revision) conflict();
    const recipients = await tx.processAssignment.findMany({
      where: { status: "PENDING", node: { processId: app.process.id, seq: app.currentNodeSeq ?? 0 } }, select: { assigneeId: true },
    });
    const updated = await tx.application.updateMany({
      where: { id: app.id, status: "PENDING", revision },
      data: { status: "WITHDRAWN", currentNodeSeq: null, revision: { increment: 1 } },
    });
    if (!updated.count) conflict();
    await finish(tx, app.process.id, "WITHDRAWN", new Date());
    await record(tx, app, actor, "WITHDRAW", "WITHDRAWN", app.currentNodeSeq);
    await queue(app.id, recipients.map(({ assigneeId }) => assigneeId), "WITHDRAWN", "withdraw", app.type);
  });
}
