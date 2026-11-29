import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-20">
      <h1 className="text-3xl font-semibold">企业审批系统</h1>
      <nav className="mt-6 flex flex-wrap items-center gap-4">
        <Link className="account-button inline-block" href="/login">登录系统</Link>
        <Link className="text-teal-800 underline" href="/register">注册账号</Link>
        <a className="text-teal-800 underline" href="/api/health">查看服务状态</a>
      </nav>
    </main>
  );
}
