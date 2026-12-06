import Link from "next/link";
import { applicationLabels } from "@/lib/schemas/finance";
import { formatCents } from "@/lib/schemas/travel";
import { statusLabels } from "@/components/travel/views";
import type { StatsQuery } from "@/lib/schemas/query";
import type { statistics, statsScopes } from "@/lib/services/stats";

type Scopes = Awaited<ReturnType<typeof statsScopes>>;
type Results = Awaited<ReturnType<typeof statistics>>;

export function StatsDashboard({ scopes, stats, query }: { scopes: Scopes; stats: Results; query: StatsQuery }) {
  function link(scope: StatsQuery["scope"], departmentId?: string) {
    const params = new URLSearchParams({ scope });
    if (departmentId) params.set("departmentId", departmentId);
    if (query.from) params.set("from", query.from);
    if (query.to) params.set("to", query.to);
    return "/dashboard?" + params;
  }
  return <section className="account-panel space-y-5">
    <h2 className="text-lg font-semibold">申请统计</h2>
    <nav className="flex flex-wrap gap-3 text-sm" aria-label="统计范围">
      <Link className="text-teal-800 underline" href={link("personal")} aria-current={stats.scope === "personal" ? "page" : undefined}>个人</Link>
      {scopes.departments.map((item) => <Link key={item.id} className="text-teal-800 underline" href={link("department", item.id)}
        aria-current={item.id === stats.departmentId ? "page" : undefined}>{item.name}</Link>)}
      {scopes.enterprise && <Link className="text-teal-800 underline" href={link("enterprise")}
        aria-current={stats.scope === "enterprise" ? "page" : undefined}>企业汇总</Link>}
    </nav>
    <form action="/dashboard" className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="scope" value={stats.scope} />
      {stats.departmentId && <input type="hidden" name="departmentId" value={stats.departmentId} />}
      <label className="account-field">提交日期从<input type="date" name="from" defaultValue={query.from} /></label>
      <label className="account-field">到<input type="date" name="to" defaultValue={query.to} /></label>
      <button className="account-button">查询</button>
    </form>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div className="rounded-lg bg-slate-100 p-3"><dt>申请总数</dt><dd className="text-xl font-semibold">{stats.total}</dd></div>
      {stats.pendingTasks !== null && <div className="rounded-lg bg-slate-100 p-3"><dt>当前待办</dt><dd className="text-xl font-semibold">{stats.pendingTasks}</dd></div>}
      <div className="rounded-lg bg-teal-50 p-3"><dt>已通过金额</dt><dd className="break-all text-xl font-semibold">¥{formatCents(BigInt(stats.approvedAmountCents))}</dd></div>
    </dl>
    <p className="text-sm text-slate-600">日期按北京时间筛选提交时间。金额只统计已通过单据，当前待办按实时状态统计。</p>
    <div className="grid gap-5 md:grid-cols-2">
      <div><h3 className="mb-3 font-medium">状态分布</h3><ul className="space-y-2">
        {stats.statusTotals.map(({ status, count }) => <li key={status}>
          <div className="flex justify-between text-sm"><span>{statusLabels[status]}</span><span>{count} 笔</span></div>
          <div className="mt-1 h-2 rounded-full bg-slate-200" aria-hidden="true"><div className="h-2 rounded-full bg-teal-700"
            style={{ width: `${stats.total ? count / stats.total * 100 : 0}%` }} /></div>
        </li>)}
      </ul></div>
      <div><h3 className="mb-3 font-medium">按申请类型</h3><ul className="divide-y">
        {stats.typeTotals.map(({ type, count, approvedAmountCents }) => <li key={type} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
          <span>{applicationLabels[type]} · {count} 笔</span><span>通过 ¥{formatCents(BigInt(approvedAmountCents))}</span>
        </li>)}
      </ul></div>
    </div>
  </section>;
}
