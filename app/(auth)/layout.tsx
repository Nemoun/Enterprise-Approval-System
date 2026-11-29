import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-md px-5 py-12">
    <Link href="/" className="font-semibold text-teal-800">企业审批系统</Link>
    <section className="account-panel mt-5">{children}</section>
  </main>;
}
