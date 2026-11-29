import { redirect } from "next/navigation";
import { TravelForm } from "@/components/travel/TravelForm";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";

export default async function NewTravelPage() {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  if (!actor.department || !hasRole(actor, "EMPLOYEE")) redirect("/applications");
  return <section className="account-panel mx-auto max-w-3xl">
    <h1 className="mb-5 text-2xl font-semibold">新建差旅申请</h1>
    <TravelForm endpoint="/api/applications" />
  </section>;
}
