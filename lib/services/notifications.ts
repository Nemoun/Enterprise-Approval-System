import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { emitChange } from "@/lib/services/events";
import { applicationLabels } from "@/lib/schemas/finance";
import type { ApplicationType } from "@/lib/schemas/finance";

const notificationTitles = {
  TODO: "有新的{type}审批待办",
  APPROVED: "{type}申请已通过",
  REJECTED: "{type}申请已驳回",
  WITHDRAWN: "{type}申请已撤回",
};

export type NotificationEvent = { userId: bigint; applicationId: bigint; title: string; type: keyof typeof notificationTitles };

export async function notify(tx: Prisma.TransactionClient, applicationId: bigint, users: bigint[], type: NotificationEvent["type"], key: string, applicationType: string): Promise<NotificationEvent[]> {
  if (!users.length) return [];
  const eventKey = `${applicationId}:${key}`;
  // Workflow transactions serialize events for the same application.
  const existing = await tx.notification.findMany({
    where: { userId: { in: users }, eventKey }, select: { userId: true },
  });
  const notified = new Set(existing.map(({ userId }) => userId));
  const title = notificationTitles[type].replace("{type}", applicationLabels[applicationType as ApplicationType] ?? "");
  const fresh = [...new Set(users)].filter((userId) => !notified.has(userId))
    .map((userId) => ({ userId, applicationId, type, title }));
  if (fresh.length) await tx.notification.createMany({ data: fresh.map((event) => ({ ...event, eventKey })) });
  return fresh;
}

export async function notifications(userId: string, page: number) {
  const where = { userId: BigInt(userId) };
  const [rows, total, unread] = await db.$transaction([
    db.notification.findMany({ where, orderBy: { id: "desc" }, take: 20, skip: (page - 1) * 20 }),
    db.notification.count({ where }),
    db.notification.count({ where: { ...where, isRead: false } }),
  ]);
  return { list: rows.map(({ id, userId: _userId, applicationId, eventKey: _key, ...notification }) =>
    ({ ...notification, id: String(id), applicationId: String(applicationId) })), total, unread };
}

export async function markRead(userId: string, id: string) {
  const where = { id: BigInt(id), userId: BigInt(userId) };
  const result = await db.notification.updateMany({ where: { ...where, isRead: false }, data: { isRead: true, readAt: new Date() } });
  if (result.count) emitChange(userId);
  if (!result.count && !await db.notification.findFirst({ where, select: { id: true } })) {
    throw new HttpError(404, "NOT_FOUND", "通知不存在。");
  }
}
