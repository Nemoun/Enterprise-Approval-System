import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/accounts/AccountForm";
import { Pagination, displayTime } from "@/components/travel/views";
import { currentActor } from "@/lib/auth";
import { pageNumber } from "@/lib/services/applications";
import { notifications } from "@/lib/services/notifications";

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const page = pageNumber((await searchParams).page);
  const { list, total, unread } = await notifications(actor.id, page);
  return <section className="account-panel">
    <h1 className="text-2xl font-semibold">站内通知</h1>
    <p className="my-3 text-sm text-slate-600">{unread} 条未读</p>
    {list.length ? <ul>{list.map((notification) => <li key={notification.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 py-3">
      <div>
        <Link className="font-medium text-teal-900 underline" href={`/applications/${notification.applicationId}`}>{notification.title}</Link>
        <p className="mt-1 text-sm text-slate-600">{displayTime(notification.createdAt)} · {notification.isRead ? "已读" : "未读"}</p>
      </div>
      {!notification.isRead && <AccountForm compact endpoint={`/api/notifications/${notification.id}/read`} label="标为已读" />}
    </li>)}</ul> : <p>暂无通知。</p>}
    <Pagination page={page} total={total} href="/notifications" />
  </section>;
}
