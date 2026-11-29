import Link from "next/link";
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/auth";

export default async function DashboardPage() {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  return <section className="account-panel">
    <h1 className="text-2xl font-semibold">工作台</h1>
    <p className="mt-3">{actor.name}，你好。</p>
    {actor.status === "PENDING" ? <p className="mt-4 rounded-lg bg-amber-50 p-3 text-amber-900" role="status">账号等待管理员确认。确认前仅可查看个人资料。</p>
      : <dl className="mt-4 grid gap-2 text-sm"><div><dt className="font-medium">所属部门</dt><dd>{actor.department?.name ?? "未分配"}</dd></div><div><dt className="font-medium">角色</dt><dd>{actor.roles.map((role) => role.departmentName ? `${role.name}（${role.departmentName}）` : role.name).join("、") || "暂无角色"}</dd></div></dl>}
    <Link href="/profile" className="mt-5 inline-block text-teal-800 underline">查看个人资料</Link>
  </section>;
}
