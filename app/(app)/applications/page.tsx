import Link from "next/link";
import { redirect } from "next/navigation";
import { ApplicationRow, Pagination, statusLabels } from "@/components/travel/views";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";
import { applicationStatus } from "@/lib/schemas/travel";
import { listApplications, pageNumber } from "@/lib/services/applications";

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ page?: string; view?: string; status?: string }> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const filter = await searchParams;
  const page = pageNumber(filter.page);
  const view = filter.view === "all" ? "all" : "mine";
  const result = applicationStatus.safeParse(filter.status);
  const status = result.success ? result.data : undefined;
  const { list, total } = await listApplications(actor, page, view === "mine" ? "mine" : "visible", status);
  const href = `/applications?view=${view}${status ? `&status=${status}` : ""}`;
  return <section className="account-panel">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">差旅申请</h1>
      {actor.department && hasRole(actor, "EMPLOYEE") && <Link className="account-button" href="/applications/new">新建差旅</Link>}
    </div>
    <form action="/applications" className="my-4 flex flex-wrap items-end gap-3">
      <label className="account-field">范围<select name="view" defaultValue={view}><option value="mine">我的申请</option><option value="all">全部可查看</option></select></label>
      <label className="account-field">状态<select name="status" defaultValue={status ?? ""}><option value="">全部状态</option>
        {applicationStatus.options.map((value) => <option key={value} value={value}>{statusLabels[value]}</option>)}
      </select></label>
      <button className="account-button">筛选</button>
    </form>
    {list.length ? <ul>{list.map((item) => <ApplicationRow key={item.id} item={item} />)}</ul> : <p className="text-sm text-slate-600">暂无符合条件的申请。</p>}
    <Pagination page={page} total={total} href={href} />
  </section>;
}
