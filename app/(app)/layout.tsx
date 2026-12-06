import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AccountForm } from "@/components/accounts/AccountForm";
import { LiveNotifications } from "@/components/notifications/LiveNotifications";
import { currentActor } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasRole } from "@/lib/rbac";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const unread = await db.notification.count({ where: { userId: BigInt(actor.id), isRead: false } });
  return <>
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-4">
        <Link href="/dashboard" className="font-semibold">企业审批系统</Link>
        <nav aria-label="工作台导航" className="flex flex-wrap items-center gap-4 text-sm text-teal-900">
          <Link href="/dashboard">工作台</Link>
          <Link href="/applications">申请管理</Link>
          <Link href="/todos">待办</Link>
          <Link href="/done">已办</Link>
          <LiveNotifications initialUnread={unread} />
          <Link href="/profile">个人资料</Link>
          {hasRole(actor, "ADMIN") && <Link href="/admin">组织管理</Link>}
          <AccountForm endpoint="/api/auth/logout" label="退出" next="/login" compact />
        </nav>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
  </>;
}
