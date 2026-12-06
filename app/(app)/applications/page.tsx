import Link from "next/link";
import { redirect } from "next/navigation";
import { ApplicationRow, Pagination, statusLabels } from "@/components/travel/views";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";
import { applicationLabels, applicationType } from "@/lib/schemas/finance";
import { applicationStatus } from "@/lib/schemas/travel";
import { applicationQuery } from "@/lib/schemas/query";
import { listApplications } from "@/lib/services/applications";

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const query = applicationQuery.safeParse(await searchParams);
  const filter = query.success ? query.data : applicationQuery.parse({});
  const { page, pageSize, status, type, keyword, from, to, sort } = filter;
  const view = filter.view ?? "mine";
  const { list, total } = await listApplications(actor, { ...filter, view });
  const params = new URLSearchParams({ view, sort, pageSize: String(pageSize) });
  for (const [key, value] of Object.entries({ status, type, keyword, from, to })) if (value) params.set(key, value);
  const href = `/applications?${params}`;
  return <section className="account-panel">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">申请管理</h1>
      {actor.department && hasRole(actor, "EMPLOYEE") && <div className="flex flex-wrap gap-2">{applicationType.options.map((item) => <Link key={item} className="account-button" href={`/applications/new?type=${item}`}>新建{applicationLabels[item]}</Link>)}</div>}
    </div>
    {!query.success && <p role="alert" className="mt-3 text-sm text-red-800">筛选参数无效，已显示默认列表。</p>}
    <form action="/applications" className="my-4 flex flex-wrap items-end gap-3">
      <label className="account-field">范围<select name="view" defaultValue={view}><option value="mine">我的申请</option><option value="all">全部可查看</option></select></label>
      <label className="account-field">状态<select name="status" defaultValue={status ?? ""}><option value="">全部状态</option>
        {applicationStatus.options.map((value) => <option key={value} value={value}>{statusLabels[value]}</option>)}
      </select></label>
      <label className="account-field">类型<select name="type" defaultValue={type ?? ""}><option value="">全部类型</option>
        {applicationType.options.map((item) => <option key={item} value={item}>{applicationLabels[item]}</option>)}
      </select></label>
      <label className="account-field">标题或编号<input name="keyword" maxLength={100} defaultValue={keyword} /></label>
      <label className="account-field">创建日期从<input type="date" name="from" defaultValue={from} /></label>
      <label className="account-field">到<input type="date" name="to" defaultValue={to} /></label>
      <label className="account-field">排序<select name="sort" defaultValue={sort}>
        <option value="newest">最新在前</option><option value="oldest">最早在前</option>
      </select></label>
      <label className="account-field">每页<select name="pageSize" defaultValue={pageSize}>
        {[10, 20, 50].map((size) => <option value={size} key={size}>{size} 条</option>)}
      </select></label>
      <button className="account-button">筛选</button>
    </form>
    {list.length ? <ul>{list.map((item) => <ApplicationRow key={item.id} item={item} />)}</ul> : <p className="text-sm text-slate-600">暂无符合条件的申请。</p>}
    <Pagination page={page} total={total} href={href} pageSize={pageSize} />
  </section>;
}
