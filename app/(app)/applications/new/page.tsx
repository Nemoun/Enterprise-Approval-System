import { redirect } from "next/navigation";
import { TravelForm } from "@/components/travel/TravelForm";
import { ExpenseForm, PurchaseForm } from "@/components/finance/FinanceForm";
import { applicationLabels, applicationType } from "@/lib/schemas/finance";
import { financeOptions } from "@/lib/services/finance";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";

export default async function NewApplicationPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  if (!actor.department || !hasRole(actor, "EMPLOYEE")) redirect("/applications");
  const requested = applicationType.safeParse((await searchParams).type ?? "TRAVEL");
  if (!requested.success) redirect("/applications");
  const type = requested.data;
  const options = type === "EXPENSE" ? await financeOptions(actor.id) : null;
  return <section className="account-panel mx-auto max-w-4xl">
    <h1 className="mb-5 text-2xl font-semibold">新建{applicationLabels[type]}申请</h1>
    {type === "PURCHASE" ? <PurchaseForm /> : options ? <ExpenseForm {...options} /> : <TravelForm endpoint="/api/applications" />}
  </section>;
}
