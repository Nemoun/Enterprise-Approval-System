import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { StatsDashboard } from "@/components/stats/StatsDashboard";
import { statsQuery } from "@/lib/schemas/query";
import { statistics, statsScopes } from "@/lib/services/stats";
import { currentActor } from "@/lib/auth";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const parsed = statsQuery.safeParse(await searchParams);
  const query = parsed.success ? parsed.data : statsQuery.parse({});
  const scopes = await statsScopes(actor);
  if ((query.scope === "department" && !scopes.departments.some(({ id }) => id === query.departmentId))
    || (query.scope === "enterprise" && !scopes.enterprise)) notFound();
  const stats = actor.status === "ACTIVE" ? await statistics(actor, query) : null;
  return <div className="space-y-5"><section className="account-panel">
    <h1 className="text-2xl font-semibold">工作台</h1>
    <p className="mt-3">{actor.name}，你好。</p>
    {actor.status === "PENDING" ? <p className="mt-4 rounded-lg bg-amber-50 p-3 text-amber-900" role="status">账号等待管理员确认。确认前仅可查看个人资料。</p>
      : <dl className="mt-4 grid gap-2 text-sm"><div><dt className="font-medium">所属部门</dt><dd>{actor.department?.name ?? "未分配"}</dd></div><div><dt className="font-medium">角色</dt><dd>{actor.roles.map((role) => role.departmentName ? `${role.name}（${role.departmentName}）` : role.name).join("、") || "暂无角色"}</dd></div></dl>}
    <Link href="/profile" className="mt-5 inline-block text-teal-800 underline">查看个人资料</Link>
  </section>
    {!parsed.success && <p role="alert" className="text-sm text-red-800">筛选参数无效，已显示默认统计。</p>}
    {stats && <StatsDashboard scopes={scopes} stats={stats} query={query} />}
  </div>;
}
