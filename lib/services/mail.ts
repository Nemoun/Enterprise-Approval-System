import "server-only";
import nodemailer from "nodemailer";
import { db } from "@/lib/db";
import type { NotificationEvent } from "@/lib/services/notifications";

export async function sendNotificationMail(events: NotificationEvent[]) {
  const host = process.env.SMTP_HOST;
  const eligible = events.filter(({ type }) => type !== "WITHDRAWN");
  if (!host || !eligible.length) return;
  try {
    const users = await db.user.findMany({
      where: { id: { in: [...new Set(eligible.map(({ userId }) => userId))] }, status: "ACTIVE" },
      select: { id: true, email: true },
    });
    const receivers = new Map(users.map(({ id, email }) => [id, email]));
    const transport = nodemailer.createTransport({
      host, port: Number(process.env.SMTP_PORT || 1025), secure: process.env.SMTP_SECURE === "true",
      requireTLS: process.env.SMTP_REQUIRE_TLS === "true",
      auth: process.env.SMTP_USER && process.env.SMTP_PASSWORD
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
      connectionTimeout: 4000, greetingTimeout: 4000, socketTimeout: 6000,
      disableFileAccess: true, disableUrlAccess: true,
    });
    const site = process.env.APP_ORIGIN || "http://localhost:3000";
    const results = await Promise.allSettled(eligible.flatMap(({ userId, applicationId, title }) => {
      const to = receivers.get(userId);
      return to ? [transport.sendMail({
        from: process.env.SMTP_FROM || "企业审批系统 <approval@local.invalid>", to, subject: title,
        text: title + "\n\n请登录系统查看： " + new URL(`/applications/${applicationId}`, site),
      })] : [];
    }));
    const failed = results.filter(({ status }) => status === "rejected").length;
    if (failed) console.error("Notification emails could not be sent:", failed);
  } catch {
    console.error("Notification email delivery failed.");
  }
}
