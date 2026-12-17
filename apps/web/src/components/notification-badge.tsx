"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";

type CountResponse = { success: true; data: { unreadCount: number } };

export function NotificationBadge() {
  const [count, setCount] = useState<number>(0);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<CountResponse>("/api/notifications/unread-count");
      setCount(res.data?.unreadCount ?? 0);
    } catch {
      // best-effort badge
    }
  }, []);

  useEffect(() => {
    void load();
    const handler = () => { void load(); };
    window.addEventListener("notifications:changed", handler);
    return () => window.removeEventListener("notifications:changed", handler);
  }, [load]);

  if (count <= 0) return null;
  return <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">{count > 99 ? "99+" : count}</span>;
}
