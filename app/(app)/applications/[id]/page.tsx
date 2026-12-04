import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccountForm } from "@/components/accounts/AccountForm";
import { DynamicForm } from "@/components/templates/DynamicForm";
import { CustomFormDetails } from "@/components/templates/CustomFormDetails";
import { TravelForm } from "@/components/travel/TravelForm";
import { BusinessDetails, GeneralAttachments } from "@/components/finance/BusinessDetails";
import { ExpenseForm, PurchaseForm } from "@/components/finance/FinanceForm";
import { financeOptions } from "@/lib/services/finance";
import { displayBudget, displayTime, statusLabels } from "@/components/travel/views";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";
import { id } from "@/lib/schemas/accounts";
import { formatCents, shanghaiInput } from "@/lib/schemas/travel";
import { applicationDetail } from "@/lib/services/applications";

const actionLabels: Record<string, string> = { SUBMIT: "提交申请", APPROVE: "批准", REJECT: "驳回", WITHDRAW: "撤回申请" };

export default async function TravelDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const key = id.safeParse((await params).id);
  if (!key.success) notFound();
  const application = await applicationDetail(actor, key.data);
  if (!application) notFound();
  const { travel, purchase, expense, custom, status, owner, assignmentId } = application;
  const editable = owner && status === "DRAFT" && !!actor.department && hasRole(actor, "EMPLOYEE");
  const options = editable && expense ? await financeOptions(actor.id) : null;
  const root = `/api/applications/${application.id}`;
  const snapshot = application.snapshot as { thresholdCents?: string } | null;
  const rows = travel ? [
    ["申请人", application.applicantName], ["部门", application.departmentName],
    ["行程", `${travel.origin} → ${travel.destination}`], ["预算", displayBudget(travel.budgetCents)],
    ["开始时间（北京时间）", displayTime(travel.startTime)], ["结束时间（北京时间）", displayTime(travel.endTime)],
    ["天数（自然日）", String(travel.durationDays)], ["交通方式", travel.transport ?? "—"],
    ["同行人员", travel.companions ?? "—"], ["出差目的", travel.purpose],
  ] : [];
  return <div className="space-y-5">
    <div><Link href="/applications" className="text-sm text-teal-800 underline">返回申请管理</Link>
      <h1 className="mt-3 break-words text-2xl font-semibold">{application.title}</h1>
      <p className="mt-2 text-sm text-slate-600">{application.applicationNo} · 第 {application.versionNo} 版 · {statusLabels[status]}</p>
      {owner && application.parentId && <Link className="mt-2 inline-block text-sm text-teal-800 underline" href={`/applications/${application.parentId}`}>查看原申请</Link>}
    </div>
    {editable ? <section className="account-panel space-y-4">
      <h2 className="text-lg font-semibold">编辑草稿</h2>
      {custom?.editable && <DynamicForm fields={custom.fields} versionId={custom.versionId} applicationId={application.id}
        title={application.title} values={custom.values} key={application.revision} />}
      {custom && !custom.editable && <p>该草稿使用的模板已更新、停用或超出部门适用范围。<Link href="/applications/new?type=CUSTOM" className="text-teal-800 underline">查看当前可用模板</Link></p>}
      {travel && <TravelForm endpoint={root} key={application.revision} values={{
        ...travel, title: application.title, startTime: shanghaiInput(travel.startTime), endTime: shanghaiInput(travel.endTime),
        budget: formatCents(BigInt(travel.budgetCents)),
      }} />}
      {purchase && <PurchaseForm id={application.id} key={application.revision} initial={{
        type: "PURCHASE", title: application.title, reason: purchase.reason, expectedArrivalDate: purchase.expectedArrivalDate,
        budget: formatCents(BigInt(purchase.budgetCents)), project: purchase.project ?? "", choiceReason: purchase.choiceReason ?? "",
        singleSourceReason: purchase.singleSourceReason ?? "", remark: purchase.remark ?? "",
        items: purchase.items.map((item) => ({ ...item, spec: item.spec ?? "", unitPrice: formatCents(BigInt(item.unitPriceCents)) })),
        quotes: purchase.quotes.map((quote) => ({ ...quote, quoteAmount: quote.quoteAmountCents === null ? "" : formatCents(BigInt(quote.quoteAmountCents)), detail: quote.detail ?? "", link: quote.link ?? "" })),
        chosenQuoteIndex: purchase.chosenSupplierId ? purchase.quotes.findIndex((quote) => quote.id === purchase.chosenSupplierId) : undefined,
      }} />}
      {expense && options && <ExpenseForm id={application.id} {...options} key={application.revision} initial={{
        type: "EXPENSE", title: application.title, description: expense.description, remark: expense.remark ?? "",
        linkedApplicationId: expense.linkedApplication?.id ?? "",
        items: expense.items.map((item) => ({ ...item, amount: formatCents(BigInt(item.amountCents)), noReceiptReason: item.noReceiptReason ?? "" })),
      }} />}
      <div className="flex flex-wrap gap-4 border-t pt-4">
        {(!custom || custom.editable) && <AccountForm endpoint={root + "/submit"} label="提交审批" compact confirmation="提交已保存的草稿？未保存的修改不会提交。" />}
        <AccountForm endpoint={root} method="DELETE" label="删除草稿" compact next="/applications" confirmation="确认删除这份草稿？" />
      </div>
    </section> : travel ? <section className="account-panel">
      <h2 className="mb-3 text-lg font-semibold">差旅信息</h2>
      <dl className="grid gap-3 sm:grid-cols-2">{rows.map(([label, value]) => <div key={label}><dt className="text-sm text-slate-600">{label}</dt><dd className="whitespace-pre-wrap break-words">{value}</dd></div>)}</dl>
    </section> : null}
    {(purchase || expense) && <BusinessDetails application={application} editable={editable} />}
    {custom && <CustomFormDetails application={application} editable={editable && custom.editable} />}
    <GeneralAttachments application={application} editable={editable && (!custom || custom.editable)} />
    {application.nodes.length > 0 && <section className="account-panel">
      <h2 className="text-lg font-semibold">审批流程</h2>
      {snapshot?.thresholdCents && <p className="mt-2 text-sm text-slate-600">提交时的企业终审阈值为 {displayBudget(Number(snapshot.thresholdCents))}，{purchase ? "采购明细合计" : "预算"}达到该金额即进入终审。</p>}
      {expense && <p className="mt-2 text-sm text-slate-600">报销申请均须经过企业负责人终审。</p>}
      <ol className="mt-3 space-y-2">{application.nodes.map((node) => <li key={node.seq} className="border-l-2 border-teal-700 pl-3">
        <p>{node.name} · {statusLabels[node.status]}</p>
        <p className="text-sm text-slate-600">{node.assignments.map((item) => `${item.assigneeName}（${statusLabels[item.status]}）`).join("、")}</p>
      </li>)}</ol>
    </section>}
    {application.records.length > 0 && <section className="account-panel">
      <h2 className="text-lg font-semibold">流转时间线</h2>
      <ol className="mt-3 divide-y divide-slate-200">{application.records.map((entry) => <li key={entry.id} className="py-2">
        <p>{entry.actorName} · {actionLabels[entry.action]} · {statusLabels[entry.result]}</p>
        <time dateTime={entry.createdAt.toISOString()} className="text-sm text-slate-600">{displayTime(entry.createdAt)}</time>
        {entry.comment && <p className="whitespace-pre-wrap break-words text-sm">{entry.comment}</p>}
      </li>)}</ol>
    </section>}
    {assignmentId && <section className="account-panel grid gap-6 sm:grid-cols-2">
      <AccountForm endpoint={`/api/approvals/${assignmentId}/approve`} label="批准">
        <label className="account-field">审批意见（选填）<textarea name="comment" maxLength={500} rows={2} /></label>
      </AccountForm>
      <AccountForm endpoint={`/api/approvals/${assignmentId}/reject`} label="驳回" confirmation="确认驳回本节点？">
        <label className="account-field">驳回理由<textarea name="comment" required maxLength={500} rows={2} /></label>
      </AccountForm>
    </section>}
    {owner && actor.status === "ACTIVE" && status === "PENDING" && <section className="account-panel">
      <AccountForm endpoint={root + "/withdraw"} label="撤回申请" compact confirmation="确认撤回这份申请？">
        <input type="hidden" name="revision" value={application.revision} />
      </AccountForm>
    </section>}
    {owner && hasRole(actor, "EMPLOYEE") && (status === "REJECTED" || status === "WITHDRAWN") && <section className="account-panel">
      <AccountForm endpoint={root + "/reapply"} label="复制为新草稿" compact next="/applications" nextWithId />
    </section>}
  </div>;
}
