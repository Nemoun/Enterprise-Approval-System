import { redirect } from "next/navigation";
import { ApplicationRow, Pagination, statusLabels } from "@/components/travel/views";
import { currentActor } from "@/lib/auth";
import { listAssignments, pageNumber } from "@/lib/services/applications";

export async function AssignmentList({ done, page: pageParam }: { done: boolean; page?: string }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  const page = pageNumber(pageParam);
  const { list, total } = await listAssignments(actor, page, done);
  return <section className="account-panel">
    <h1 className="mb-4 text-2xl font-semibold">{done ? "审批已办" : "审批待办"}</h1>
    {list.length ? <ul>{list.map((task) => <ApplicationRow key={task.id} item={task.application}>
      <p className="mt-1 text-sm text-slate-600">{task.node}{done ? ` · ${statusLabels[task.status]}` : ""}</p>
    </ApplicationRow>)}</ul> : <p className="text-slate-600">{done ? "暂无已处理的审批。" : "暂无需要处理的审批。"}</p>}
    <Pagination page={page} total={total} href={done ? "/done" : "/todos"} />
  </section>;
}
