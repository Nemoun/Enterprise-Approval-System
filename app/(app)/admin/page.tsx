import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/accounts/AccountForm";
import { currentActor } from "@/lib/auth";
import { hasRole } from "@/lib/rbac";
import { permissionCodes } from "@/lib/schemas/accounts";
import { formatCents } from "@/lib/schemas/travel";
import { threshold } from "@/lib/services/workflow";
import { listGrants, listRoles, listUsers } from "@/lib/services/admin";
import { departmentOptions } from "@/lib/services/users";

const statusLabels = { PENDING: "待确认", ACTIVE: "已启用", DISABLED: "已禁用" };
const permissions = {
  VIEW_APPLICATION_CONTENT: "查看申请正文",
  VIEW_RECEIPT: "查看票据",
  ENTERPRISE_SCOPE_QUERY: "企业范围查询",
  DEPT_STATS: "部门统计",
};

function DepartmentSelect({ departments, selected, optional = false }: {
  departments: { id: string; name: string }[];
  selected?: string;
  optional?: boolean;
}) {
  return <label className="account-field">部门<select name="departmentId" defaultValue={selected ?? ""} required={!optional}>
    <option value="">{optional ? "全局角色留空" : "请选择部门"}</option>
    {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
  </select></label>;
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  if (!hasRole(actor, "ADMIN")) redirect("/dashboard");
  const queryPage = Number((await searchParams).page ?? 1);
  const page = Number.isSafeInteger(queryPage) && queryPage > 0 && queryPage < 1_000_000 ? queryPage : 1;
  const [users, departments, roles, grants, travelThreshold] = await Promise.all([listUsers(page, 20), departmentOptions(), listRoles(), listGrants(), threshold()]);
  return <div className="space-y-5">
    <h1 className="text-2xl font-semibold">组织管理</h1>
    <section className="account-panel space-y-3">
      <h2 className="text-lg font-semibold">差旅审批设置</h2>
      <AccountForm endpoint="/api/admin/configs" method="PUT" label="保存阈值" compact key={String(travelThreshold)}>
        <label className="account-field">企业终审阈值（元）<input name="travelThreshold" type="number" min="0" max="9999999999.99" step="0.01" required defaultValue={formatCents(travelThreshold)} /></label>
      </AccountForm>
      <p className="text-sm text-slate-600">预算达到该金额时进入企业终审，设置在下一次提交时生效。</p>
    </section>
    <section className="account-panel space-y-4">
      <h2 className="text-lg font-semibold">用户与角色分配</h2>
      {users.list.length === 0 && <p>本页暂无用户。</p>}
      {users.list.map((user) => <article key={user.id} className="grid gap-3 border-t border-slate-200 pt-4">
        <div>
          <h3 className="font-semibold">{user.name} <span className="font-normal">· {user.username}</span></h3>
          <p className="text-sm text-slate-600">{statusLabels[user.status]} · {user.department?.name ?? user.requestedDepartment?.name ?? "未分配部门"}</p>
          {user.roles.length > 0 && <p className="text-sm">{user.roles.map((role) => role.department ? `${role.name}（${role.department.name}）` : role.name).join("、")}</p>}
        </div>
        {user.id !== actor.id && (user.status === "ACTIVE" ? <div className="space-y-2">
          <AccountForm endpoint="/api/admin/users" method="PUT" label="禁用账号" compact>
            <input type="hidden" name="userId" value={user.id} /><input type="hidden" name="action" value="disable" />
          </AccountForm>
          <AccountForm endpoint="/api/admin/users" method="PUT" label="保存角色变更" compact>
            <input type="hidden" name="userId" value={user.id} />
            <label className="account-field">操作<select name="action"><option value="grantRole">授予角色</option><option value="revokeRole">撤销角色</option></select></label>
            <label className="account-field">角色<select name="role">{roles.map((role) => <option key={role.code} value={role.code}>{role.name}</option>)}</select></label>
            <DepartmentSelect departments={departments} optional />
          </AccountForm>
        </div> : <AccountForm endpoint="/api/admin/users" method="PUT" label={user.status === "PENDING" ? "确认并启用" : "重新启用"} compact>
          <input type="hidden" name="userId" value={user.id} /><input type="hidden" name="action" value={user.status === "PENDING" ? "confirm" : "enable"} />
          <DepartmentSelect departments={departments} selected={user.department?.id ?? user.requestedDepartment?.id} />
        </AccountForm>)}
      </article>)}
      {users.total > 20 && <nav aria-label="用户分页" className="flex gap-3 text-teal-800">
        {page > 1 && <Link href={`/admin?page=${page - 1}`}>上一页</Link>}
        <span>第 {page} 页</span>
        {page * 20 < users.total && <Link href={`/admin?page=${page + 1}`}>下一页</Link>}
      </nav>}
    </section>
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="account-panel space-y-4">
        <h2 className="text-lg font-semibold">部门</h2>
        <AccountForm endpoint="/api/admin/departments" label="新增部门" compact>
          <label className="account-field">新部门名称<input name="name" required maxLength={50} /></label>
        </AccountForm>
        {departments.map((department) => <AccountForm key={department.id + department.name} endpoint="/api/admin/departments" method="PUT" label="保存" compact>
          <input type="hidden" name="id" value={department.id} />
          <label className="account-field">部门名称<input name="name" defaultValue={department.name} required maxLength={50} /></label>
        </AccountForm>)}
      </section>
      <section className="account-panel space-y-4">
        <h2 className="text-lg font-semibold">角色字典</h2>
        {roles.map((role) => <AccountForm key={role.code + role.name + role.description} endpoint="/api/admin/roles" method="PUT" label="保存" compact>
          <input type="hidden" name="code" value={role.code} />
          <label className="account-field">{role.code}<input name="name" defaultValue={role.name} required maxLength={50} /></label>
          <label className="account-field">说明<input name="description" defaultValue={role.description ?? ""} maxLength={255} /></label>
        </AccountForm>)}
      </section>
    </div>
    <section className="account-panel space-y-4">
      <h2 className="text-lg font-semibold">数据访问授权</h2>
      <AccountForm endpoint="/api/admin/grants" label="授予访问权限" compact>
        <label className="account-field">当前页的已启用用户<select name="userId" required defaultValue="">
          <option value="" disabled>请选择用户</option>
          {users.list.filter((user) => user.id !== actor.id && user.status === "ACTIVE").map((user) => <option key={user.id} value={user.id}>{user.name}（{user.username}）</option>)}
        </select></label>
        <label className="account-field">权限<select name="permission">{permissionCodes.map((code) => <option key={code} value={code}>{permissions[code]}</option>)}</select></label>
        <label className="account-field">范围<input name="scope" required maxLength={255} placeholder="application:123" /></label>
      </AccountForm>
      <p className="text-sm text-slate-600">正文及票据可指定 application:123 或 type:TRAVEL，部门统计填 department:编号，企业范围填 enterprise。</p>
      {grants.length === 0 && <p className="text-sm">暂无授权记录。</p>}
      {grants.map((grant) => <div key={grant.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
        <p className="break-all text-sm">{grant.user.username} · {permissions[grant.permissionCode as keyof typeof permissions] ?? grant.permissionCode} · {grant.scope}
          {grant.expiresAt && (grant.expiresAt <= new Date() ? "（已过期）" : `（到期 ${grant.expiresAt.toISOString()}）`)}</p>
        {grant.user.username !== actor.username && <AccountForm endpoint="/api/admin/grants" method="DELETE" label="撤销" compact><input name="id" type="hidden" value={grant.id} /></AccountForm>}
      </div>)}
    </section>
  </div>;
}
