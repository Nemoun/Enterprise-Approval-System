import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/accounts/AccountForm";
import { currentActor } from "@/lib/auth";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ registered?: string }> }) {
  if (await currentActor()) redirect("/dashboard");
  const { registered } = await searchParams;
  return <>
    <h1 className="mb-5 text-2xl font-semibold">登录</h1>
    {registered === "1" && <p role="status" className="mb-4 rounded-lg bg-teal-50 p-3">注册成功。部门归属确认前，你可以登录查看个人资料。</p>}
    <AccountForm endpoint="/api/auth/login" label="登录" next="/dashboard">
      <label className="account-field">用户名<input name="username" autoComplete="username" required maxLength={50} /></label>
      <label className="account-field">密码<input name="password" type="password" autoComplete="current-password" required maxLength={72} /></label>
    </AccountForm>
    <Link href="/register" className="mt-5 inline-block text-teal-800 underline">注册账号</Link>
  </>;
}
