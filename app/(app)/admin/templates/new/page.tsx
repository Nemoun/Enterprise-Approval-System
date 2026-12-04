import { redirect } from "next/navigation";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";
import { TemplateEditor } from "@/components/templates/TemplateEditor";
import { templateEditorOptions } from "@/lib/services/templates";

export default async function NewTemplatePage() {
  const actor = await currentActor();
  if (!actor || !hasRole(actor, "ADMIN")) redirect(actor ? "/dashboard" : "/login");
  const options = await templateEditorOptions();
  return <section className="account-panel space-y-4">
    <h1 className="text-2xl font-semibold">新建流程模板</h1>
    <TemplateEditor {...options} />
  </section>;
}
