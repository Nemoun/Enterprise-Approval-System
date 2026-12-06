import Link from "next/link";
import { AccountForm } from "@/components/accounts/AccountForm";
import { UploadForm } from "@/components/finance/UploadForm";
import { displayBudget, displayTime } from "@/components/travel/views";
import type { applicationDetail } from "@/lib/services/applications";

type Detail = NonNullable<Awaited<ReturnType<typeof applicationDetail>>>;
const usageLabels: Record<string, string> = { GENERAL_ATTACHMENT: "附件", QUOTE_ATTACHMENT: "报价附件", QUOTE_SCREENSHOT: "线上截图", EXPENSE_ITEM: "票据", CUSTOM_FIELD: "表单附件" };

export function AttachmentList({ files, applicationId, editable }: { files: Detail["files"]; applicationId: string; editable: boolean }) {
  return <ul className="mt-2 space-y-2">
    {files.map((file) => {
      const api = `/api/files/${file.id}`;
      const scope = `?applicationId=${applicationId}`;
      return <li key={file.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span className="break-all">{usageLabels[file.usageType]} · {file.filename}{file.receiptNo ? ` · 票号 ${file.receiptNo}` : ""}</span>
        <a href={api + "/preview" + scope} target="_blank" rel="noreferrer" className="text-teal-800 underline">预览</a>
        <a href={api + "/download" + scope} className="text-teal-800 underline">下载</a>
        {editable && <AccountForm endpoint={api + scope} method="DELETE" label="移除" compact confirmation="确认从草稿移除此文件？" />}
      </li>;
    })}
  </ul>;
}

export function GeneralAttachments({ application, editable }: { application: Detail; editable: boolean }) {
  const files = application.files.filter(({ usageType }) => usageType === "GENERAL_ATTACHMENT");
  if (!editable && !files.length) return null;
  return <section className="account-panel space-y-3">
    <h2 className="text-lg font-semibold">补充附件</h2>
    <AttachmentList files={files} applicationId={application.id} editable={editable} />
    {editable && <UploadForm applicationId={application.id} />}
  </section>;
}

export function BusinessDetails({ application, editable }: { application: Detail; editable: boolean }) {
  const { id, purchase, expense, files } = application;
  if (purchase) return <section className="account-panel space-y-4">
    <h2 className="text-lg font-semibold">采购明细与报价</h2>
    <dl className="grid gap-3 sm:grid-cols-2">
      <div><dt className="text-sm text-slate-600">采购原因</dt><dd className="whitespace-pre-wrap break-words">{purchase.reason}</dd></div>
      <div><dt className="text-sm text-slate-600">到货日期与项目</dt><dd>{purchase.expectedArrivalDate} · {purchase.project || "未填写"}</dd></div>
      <div><dt className="text-sm text-slate-600">预计采购总额</dt><dd>{displayBudget(application.totalAmountCents)}</dd></div>
      <div><dt className="text-sm text-slate-600">预算上限</dt><dd>{displayBudget(purchase.budgetCents)}</dd></div>
    </dl>
    {purchase.singleSourceReason && <p className="rounded-lg bg-amber-50 p-3 text-amber-950">单一来源说明：{purchase.singleSourceReason}</p>}
    <ul className="divide-y">
      {purchase.items.map((item, index) => <li key={index} className="py-2 text-sm">{item.name}{item.spec ? `（${item.spec}）` : ""} · {item.quantity}{item.unit} × {displayBudget(item.unitPriceCents)} = {displayBudget(item.amountCents)}</li>)}
    </ul>
    <div className="grid gap-3 lg:grid-cols-2">{purchase.quotes.map((quote) => <article key={quote.id} className="space-y-2 rounded-lg border p-3">
      <h3 className="font-medium">{quote.supplierName}{purchase.chosenSupplierId === quote.id && " · 拟选"}</h3>
      <p className="text-sm">{quote.quoteDate} · {quote.quoteAmountCents === null ? "未填写总报价" : displayBudget(quote.quoteAmountCents)}</p>
      {quote.detail && <p className="whitespace-pre-wrap break-words text-sm">{quote.detail}</p>}
      {quote.link && <a className="text-sm text-teal-800 underline" href={quote.link} target="_blank" rel="noreferrer">线上购买链接</a>}
      <AttachmentList files={files.filter((file) => file.quoteId === quote.id)} applicationId={id} editable={editable} />
      {editable && <UploadForm applicationId={id} quoteId={quote.id} />}
    </article>)}</div>
    {purchase.choiceReason && <p className="whitespace-pre-wrap break-words">选择理由：{purchase.choiceReason}</p>}
    {purchase.remark && <p className="whitespace-pre-wrap break-words">备注：{purchase.remark}</p>}
  </section>;

  if (!expense) return null;
  return <section className="account-panel space-y-4">
    <h2 className="text-lg font-semibold">报销明细</h2>
    <p className="whitespace-pre-wrap break-words">{expense.description}</p>
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      <div><dt className="text-slate-600">报销人</dt><dd>{application.applicantName}</dd></div>
      <div><dt className="text-slate-600">所属部门</dt><dd>{application.departmentName}</dd></div>
      <div><dt className="text-slate-600">提交时间（北京时间）</dt><dd>{application.submittedAt ? displayTime(application.submittedAt) : "待提交"}</dd></div>
      <div><dt className="text-slate-600">合计金额</dt><dd>{displayBudget(application.totalAmountCents)}</dd></div>
    </dl>
    {expense.linkedApplication && <Link href={`/applications/${expense.linkedApplication.id}`} className="inline-block text-teal-800 underline">
      查看关联申请 · {expense.linkedApplication.title} · {expense.linkedApplication.applicationNo}
    </Link>}
    {application.receiptsRestricted && <p className="text-sm text-slate-600">此账号尚无票据查看权限。</p>}
    <div className="grid gap-3 lg:grid-cols-2">{expense.items.map((item) => <article key={item.id} className="space-y-2 rounded-lg border p-3">
      <h3 className="font-medium">{item.typeName} · {displayBudget(item.amountCents)}</h3>
      <p className="break-words text-sm">{item.occurredDate} · {item.purpose}</p>
      {item.noReceipt
        ? <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950"><strong>无票支出</strong> · {item.noReceiptReason || "待填写原因"}</p>
        : <>
          <AttachmentList files={files.filter((file) => file.itemId === item.id)} applicationId={id} editable={editable} />
          {editable && <UploadForm applicationId={id} itemId={item.id} />}
        </>}
    </article>)}</div>
    {expense.remark && <p className="whitespace-pre-wrap break-words">备注：{expense.remark}</p>}
  </section>;
}
