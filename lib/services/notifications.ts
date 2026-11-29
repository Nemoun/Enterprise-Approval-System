import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";

const notificationTitles = {
  TODO: "有新的差旅审批待办",
  APPROVED: "差旅申请已通过",
  REJECTED: "差旅申请已驳回",
  WITHDRAWN: "差旅申请已撤回",
};

export function notify(tx: Prisma.TransactionClient, applicationId: bigint, users: bigint[], type: keyof typeof notificationTitles, key: string) {
  if (users.length === 0) return;
  return tx.notification.createMany({
    data: [...new Set(users)].map((userId) => ({
      userId, applicationId, type, title: notificationTitles[type], eventKey: `${applicationId}:${key}`,
    })),
    skipDuplicates: true,
  });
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
  if (!result.count && !await db.notification.findFirst({ where, select: { id: true } })) {
    throw new HttpError(404, "NOT_FOUND", "通知不存在。");
  }
}
