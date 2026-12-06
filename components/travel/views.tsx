import Link from "next/link";
import { applicationLabels, applicationType } from "@/lib/schemas/finance";

export const statusLabels: Record<string, string> = {
  DRAFT: "草稿", PENDING: "审批中", APPROVED: "已通过", REJECTED: "已驳回", WITHDRAWN: "已撤回",
  WAITING: "待激活", SKIPPED: "已结束",
};

const datetime = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "medium", timeStyle: "short" });
export const displayTime = (date: Date) => datetime.format(date);
export const displayBudget = (cents: number) => new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" }).format(cents / 100);

export function Pagination({ page, total, href, pageSize = 20 }: { page: number; total: number; href: string; pageSize?: number }) {
  if (total <= pageSize && page === 1) return null;
  const separator = href.includes("?") ? "&" : "?";
  return <nav aria-label="分页" className="mt-4 flex flex-wrap gap-4 text-sm">
    {page > 1 && <Link className="text-teal-800 underline" href={`${href}${separator}page=${page - 1}`}>上一页</Link>}
    <span>第 {page} 页</span>
    {page * pageSize < total && <Link className="text-teal-800 underline" href={`${href}${separator}page=${page + 1}`}>下一页</Link>}
  </nav>;
}

export function ApplicationRow({ item, children }: {
  item: { id: string; type: string; title: string; applicationNo: string; totalAmountCents: number; status: string };
  children?: React.ReactNode;
}) {
  const type = applicationType.safeParse(item.type).data;
  return <li className="flex flex-wrap items-start justify-between gap-3 border-t border-slate-200 py-3">
    <div className="min-w-0">
      <Link href={`/applications/${item.id}`} className="break-words font-semibold text-teal-900 underline decoration-teal-700/40">{item.title}</Link>
      <p className="mt-1 text-sm text-slate-600">{type && `${applicationLabels[type]} · `}{item.applicationNo}{item.type !== "CUSTOM" && ` · ${displayBudget(item.totalAmountCents)}`}</p>
      {children}
    </div>
    <span className="rounded-full bg-slate-100 px-3 py-1 text-sm">{statusLabels[item.status]}</span>
  </li>;
}
