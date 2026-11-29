import { redirect } from "next/navigation";
import { AccountForm } from "@/components/accounts/AccountForm";
import { currentActor } from "@/lib/auth";

export default async function ProfilePage() {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  return <div className="grid gap-5 md:grid-cols-2">
    <section className="account-panel">
      <h1 className="text-2xl font-semibold">个人资料</h1>
      <dl className="my-4 grid gap-2 text-sm">
        <div><dt className="font-medium">用户名</dt><dd>{actor.username}</dd></div>
        <div><dt className="font-medium">所属部门</dt><dd>{actor.department?.name ?? "未分配"}</dd></div>
        {actor.status === "PENDING" && <div><dt className="font-medium">申请加入</dt><dd>{actor.requestedDepartment?.name}（待确认）</dd></div>}
      </dl>
      {actor.status === "ACTIVE" ? <AccountForm endpoint="/api/me" method="PATCH" label="保存资料" key={actor.name + "|" + actor.email}>
        <label className="account-field">姓名<input name="name" autoComplete="name" required defaultValue={actor.name} maxLength={50} /></label>
        <label className="account-field">邮箱<input name="email" type="email" autoComplete="email" required defaultValue={actor.email} maxLength={100} /></label>
      </AccountForm> : <dl className="grid gap-2 text-sm"><div><dt className="font-medium">姓名</dt><dd>{actor.name}</dd></div><div><dt className="font-medium">邮箱</dt><dd>{actor.email}</dd></div></dl>}
    </section>
    {actor.status === "ACTIVE" && <section className="account-panel">
      <h2 className="mb-3 text-lg font-semibold">修改密码</h2>
      <p className="mb-3 text-sm text-slate-600">保存后，所有设备上的会话都会退出。</p>
      <AccountForm endpoint="/api/me" method="PATCH" label="更新密码">
        <label className="account-field">当前密码<input name="currentPassword" type="password" autoComplete="current-password" required maxLength={72} /></label>
        <label className="account-field">新密码<input name="newPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={72} /></label>
      </AccountForm>
    </section>}
  </div>;
}
