import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/accounts/AccountForm";
import { currentActor } from "@/lib/auth";
import { departmentOptions } from "@/lib/services/users";

export default async function RegisterPage() {
  if (await currentActor()) redirect("/dashboard");
  const departments = await departmentOptions();
  return <>
    <h1 className="mb-5 text-2xl font-semibold">注册账号</h1>
    {departments.length === 0 ? <p>暂无可申请加入的部门，请联系管理员。</p> :
      <AccountForm endpoint="/api/auth/register" label="提交注册" next="/login?registered=1">
        <label className="account-field">用户名<input name="username" autoComplete="username" required pattern="[A-Za-z0-9_.\-]{3,50}" maxLength={50} /><small>3–50 位字母、数字、下划线、点或连字符</small></label>
        <label className="account-field">姓名<input name="name" autoComplete="name" required maxLength={50} /></label>
        <label className="account-field">邮箱<input name="email" type="email" autoComplete="email" required maxLength={100} /></label>
        <label className="account-field">申请加入部门<select name="requested_department_id" required defaultValue=""><option value="" disabled>请选择部门</option>{departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="account-field">密码<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required /><small>至少 8 个字符，最多 72 字节</small></label>
      </AccountForm>}
    <Link href="/login" className="mt-5 inline-block text-teal-800 underline">返回登录</Link>
  </>;
}
