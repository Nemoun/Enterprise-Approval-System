export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-20">
      <h1 className="text-3xl font-semibold">企业审批系统</h1>
      <p className="mt-4 leading-7">当前为项目初始化版本。可通过健康检查确认应用与数据库的连接状态。</p>
      <a className="mt-6 inline-block text-teal-800 underline" href="/api/health">查看服务状态</a>
    </main>
  );
}
