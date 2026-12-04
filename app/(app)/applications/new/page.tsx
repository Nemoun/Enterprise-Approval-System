import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DynamicForm } from "@/components/templates/DynamicForm";
import { id } from "@/lib/schemas/accounts";
import { availableTemplate, listAvailableTemplates } from "@/lib/services/templates";
import { TravelForm } from "@/components/travel/TravelForm";
import { ExpenseForm, PurchaseForm } from "@/components/finance/FinanceForm";
import { applicationLabels, applicationType } from "@/lib/schemas/finance";
import { financeOptions } from "@/lib/services/finance";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";

export default async function NewApplicationPage({ searchParams }: { searchParams: Promise<{ type?: string; template?: string }> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  if (!actor.department || !hasRole(actor, "EMPLOYEE")) redirect("/applications");
  const query = await searchParams;
  const requested = applicationType.safeParse(query.type ?? "TRAVEL");
  if (!requested.success) redirect("/applications");
  const type = requested.data;
  if (type === "CUSTOM") {
    if (query.template === undefined) {
      const templates = await listAvailableTemplates(actor);
      return <section className="account-panel space-y-4">
        <h1 className="text-2xl font-semibold">选择流程模板</h1>
        {templates.length ? <ul className="divide-y">{templates.map((item) => <li key={item.id} className="py-3">
          <Link href={`/applications/new?type=CUSTOM&template=${item.id}`} className="font-semibold text-teal-800 underline">{item.name}</Link>
          <p className="text-sm text-slate-600">V{item.versionNo}{item.description && ` · ${item.description}`}</p>
        </li>)}</ul> : <p>当前部门没有可用的自定义流程。</p>}
      </section>;
    }
    const key = id.safeParse(query.template);
    if (!key.success) notFound();
    const template = await availableTemplate(actor, key.data);
    if (!template) notFound();
    return <section className="account-panel mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold">{template.name} · V{template.versionNo}</h1>
      {template.description && <p className="text-sm text-slate-600">{template.description}</p>}
      <DynamicForm fields={template.fields} versionId={template.versionId} />
    </section>;
  }
  const options = type === "EXPENSE" ? await financeOptions(actor.id) : null;
  return <section className="account-panel mx-auto max-w-4xl">
    <h1 className="mb-5 text-2xl font-semibold">新建{applicationLabels[type]}申请</h1>
    {type === "PURCHASE" ? <PurchaseForm /> : options ? <ExpenseForm {...options} /> : <TravelForm endpoint="/api/applications" />}
  </section>;
}
