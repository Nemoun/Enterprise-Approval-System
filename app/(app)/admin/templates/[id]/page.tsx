import { notFound, redirect } from "next/navigation";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";
import { AccountForm } from "@/components/accounts/AccountForm";
import { TemplateEditor } from "@/components/templates/TemplateEditor";
import { id } from "@/lib/schemas/accounts";
import { managedTemplate, templateEditorOptions } from "@/lib/services/templates";

const statusLabel = { DRAFT: "草稿", PUBLISHED: "已发布", ARCHIVED: "已归档" };

export default async function ManagedTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  if (!actor || !hasRole(actor, "ADMIN")) redirect(actor ? "/dashboard" : "/login");
  const parsed = id.safeParse((await params).id);
  if (!parsed.success) notFound();
  const template = await managedTemplate(parsed.data);
  if (!template?.base) notFound();
  const base = template.base;
  const options = await templateEditorOptions();
  const root = `/api/templates/${template.id}`;
  return <>
    <section className="account-panel space-y-3">
      <h1 className="text-2xl font-semibold">{base.name}</h1>
      <p>{template.status === "ENABLED" ? "已启用" : "已停用"}</p>
      <div className="flex flex-wrap gap-3">
        {base.status === "DRAFT" && <AccountForm endpoint={root + "/publish"} label={`发布 V${base.versionNo}`} compact
          confirmation="发布已保存的草稿？未保存的修改不会发布。">
          <input type="hidden" name="versionId" value={base.id} />
          <input type="hidden" name="revision" value={base.revision} />
        </AccountForm>}
        {template.currentVersionId && <AccountForm endpoint={root + "/status"} label={template.status === "ENABLED" ? "停用模板" : "启用模板"} compact>
          <input type="hidden" name="enabled" value={template.status === "DISABLED" ? "true" : "false"} />
        </AccountForm>}
      </div>
      <ul className="space-y-1 text-sm">{template.versions.map((version) =>
        <li key={version.id}>V{version.versionNo} · {statusLabel[version.status]} · {version.name}</li>)}</ul>
    </section>
    <section className="account-panel space-y-4">
      <h2 className="text-xl font-semibold">{base.status === "DRAFT" ? `编辑 V${base.versionNo} 草稿` : `从 V${base.versionNo} 创建新版本`}</h2>
      <TemplateEditor templateId={template.id} base={base} {...options} key={`${base.id}:${base.revision}:${base.status}`} />
    </section>
  </>;
}
