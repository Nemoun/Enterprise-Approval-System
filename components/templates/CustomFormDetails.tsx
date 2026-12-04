import { AttachmentList } from "@/components/finance/BusinessDetails";
import { UploadForm } from "@/components/finance/UploadForm";
import type { applicationDetail } from "@/lib/services/applications";

type Detail = NonNullable<Awaited<ReturnType<typeof applicationDetail>>>;

export function CustomFormDetails({ application, editable }: { application: Detail; editable: boolean }) {
  const custom = application.custom;
  if (!custom) return null;
  return <section className="account-panel space-y-3">
    <h2 className="text-lg font-semibold">{custom.name} · 模板 V{custom.versionNo}</h2>
    {custom.description && <p className="text-sm text-slate-600">{custom.description}</p>}
    <dl className="grid gap-4 sm:grid-cols-2">
      {custom.fields.map((field) => <div key={field.key} className={field.type === "attachment" ? "sm:col-span-2" : undefined}>
        <dt className="font-medium">{field.label}{field.required && field.type === "attachment" ? "（必填）" : ""}</dt>
        <dd>{field.type === "attachment" ? <>
          <AttachmentList files={application.files.filter((file) => file.fieldKey === field.key)} applicationId={application.id} editable={editable} />
          {editable && <UploadForm applicationId={application.id} fieldKey={field.key} />}
          {!editable && !application.files.some((file) => file.fieldKey === field.key) && <span className="text-slate-600">未上传</span>}
        </> : <span className="whitespace-pre-wrap break-words">{custom.values[field.key] || "未填写"}{field.type === "amount" && custom.values[field.key] && " 元"}</span>}</dd>
      </div>)}
    </dl>
  </section>;
}
