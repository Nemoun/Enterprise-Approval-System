import Link from "next/link";
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";
import { listManagedTemplates } from "@/lib/services/templates";

export default async function TemplatesPage() {
  const actor = await currentActor();
  if (!actor || !hasRole(actor, "ADMIN")) redirect(actor ? "/dashboard" : "/login");
  const templates = await listManagedTemplates();
  return <section className="account-panel">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">流程模板</h1>
      <Link href="/admin/templates/new" className="account-button">新建模板</Link>
    </div>
    {templates.length ? <ul className="mt-4 divide-y">
      {templates.map((item) => <li key={item.id} className="py-3">
        <Link className="font-semibold text-teal-800 underline" href={`/admin/templates/${item.id}`}>{item.name}</Link>
        <p className="mt-1 text-sm text-slate-600">{item.status === "ENABLED" ? "已启用" : "已停用"} · {item.publishedVersionNo ? `当前版本 V${item.publishedVersionNo}` : "尚未发布"}{item.hasDraft && " · 有待发布草稿"}</p>
      </li>)}
    </ul> : <p className="mt-4 text-slate-600">暂无自定义流程模板。</p>}
  </section>;
}
