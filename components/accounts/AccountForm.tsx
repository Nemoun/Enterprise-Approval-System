"use client";

import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function AccountForm({ endpoint, method = "POST", label, children, next, compact = false, nextWithId = false, confirmation, encode, resetOnSuccess = true }: {
  endpoint: string;
  method?: string;
  label: string;
  children?: ReactNode;
  next?: string;
  compact?: boolean;
  nextWithId?: boolean;
  confirmation?: string;
  encode?: (data: FormData) => unknown;
  resetOnSuccess?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || (confirmation && !window.confirm(confirmation))) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const data = Object.fromEntries(formData);
    if (data.departmentId === "") delete data.departmentId;
    setFeedback(undefined);
    setPending(true);
    try {
      const response = await fetch(endpoint, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(encode ? encode(formData) : data),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setFeedback({ error: true, text: body?.error?.message ?? "操作失败，请重试。" });
        return;
      }
      const body = response.status === 204 ? null : await response.json();
      if (body?.signedOut) router.push("/login");
      else if (next) router.push(nextWithId ? `${next}/${body.id}` : next);
      else {
        if (resetOnSuccess) form.reset();
        setFeedback({ error: false, text: "操作成功。" });
      }
      router.refresh();
    } catch {
      setFeedback({ error: true, text: "连接中断，请稍后重试。" });
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className={compact ? "space-y-2" : "space-y-4"}>
      <fieldset disabled={pending} className={compact ? "flex flex-wrap items-end gap-2" : "space-y-4"}>
        {children}
        <button type="submit" className="account-button">{pending ? "处理中…" : label}</button>
      </fieldset>
      {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm text-red-800" : "text-sm text-teal-800"}>{feedback.text}</p>}
    </form>
  );
}
