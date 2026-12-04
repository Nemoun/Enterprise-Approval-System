import Link from "next/link";
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";

export default async function TemplateLayout({ children }: { children: React.ReactNode }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  if (!hasRole(actor, "ADMIN")) redirect("/dashboard");
  return <div className="space-y-4">
    <nav aria-label="模板管理" className="flex flex-wrap gap-4 text-teal-800 underline">
      <Link href="/admin">组织管理</Link><Link href="/admin/templates">流程模板</Link>
    </nav>
    {children}
  </div>;
}
