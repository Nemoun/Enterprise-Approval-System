"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function LiveNotifications({ initialUnread }: { initialUnread: number }) {
  const router = useRouter();
  const [unread, setUnread] = useState(initialUnread);
  useEffect(() => setUnread(initialUnread), [initialUnread]);

  useEffect(() => {
    let source: EventSource | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: AbortController | undefined;
    function refresh() {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        pending?.abort();
        const controller = new AbortController();
        pending = controller;
        try {
          const response = await fetch("/api/notifications", { cache: "no-store", signal: controller.signal });
          if (!response.ok) return;
          const data = await response.json();
          if (!controller.signal.aborted) {
            setUnread(data.unread);
            router.refresh();
          }
        } catch {
          // EventSource reconnects and a successful connection reloads current state.
        }
      }, 120);
    }
    function visibility() {
      if (document.visibilityState === "hidden") {
        source?.close();
        source = undefined;
        return;
      }
      if (source) return;
      source = new EventSource("/api/events");
      source.addEventListener("ready", refresh);
      source.addEventListener("change", refresh);
    }
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      source?.close();
      pending?.abort();
      clearTimeout(timer);
    };
  }, [router]);

  return <Link href="/notifications" className="inline-flex items-center gap-1 text-teal-900">
    通知{unread > 0 && <span aria-label={`${unread} 条未读通知`} className="rounded-full bg-teal-800 px-2 py-0.5 text-xs text-white">{unread}</span>}
  </Link>;
}
