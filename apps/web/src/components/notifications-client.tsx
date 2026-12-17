"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Notification = { _id?: string; id?: string; type: string; title: string; message: string; isRead: boolean; createdAt: string; requestId?: string | null };
type ListResponse = { success: true; data: { items: Notification[]; meta: { page: number; limit: number; total: number; totalPages: number }; unreadCount: number } };

function idOf(n: Notification) { return n.id ?? n._id ?? ""; }
function fmt(v: string) { const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleString(); }

export function NotificationsClient() {
  const [items, setItems] = useState<Notification[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch<ListResponse>(`/api/notifications?page=${page}&limit=10`);
      setItems(res.data.items);
      setMeta(res.data.meta);
      setUnreadCount(res.data.unreadCount);
    } catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to load notifications."); }
    finally { setLoading(false); }
  }, [page]);

  useEffect(() => { void load(); }, [load]);

  async function markRead(id: string) {
    setBusy(true); setError(null);
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: "PATCH", body: {} });
      await load();
      window.dispatchEvent(new Event("notifications:changed"));
    }
    catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to mark read."); }
    finally { setBusy(false); }
  }
  async function markAll() {
    setBusy(true); setError(null);
    try {
      await apiFetch(`/api/notifications/read-all`, { method: "POST", body: {} });
      await load();
      window.dispatchEvent(new Event("notifications:changed"));
    }
    catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to mark all read."); }
    finally { setBusy(false); }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base">Notifications</CardTitle>
          <p className="mt-1 text-sm text-slate-600">Unread: {unreadCount}</p>
        </div>
        <Button variant="outline" onClick={() => void markAll()} disabled={busy || unreadCount === 0}>Mark all read</Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        {loading ? <div className="space-y-2">{[1,2,3].map(i => <div key={i} className="h-14 animate-pulse rounded bg-slate-100" />)}</div>
        : items.length === 0 ? <div className="rounded-md border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-600">No notifications.</div>
        : items.map((n) => (
          <div key={idOf(n) || n.createdAt+n.title} className={`rounded-md border px-4 py-3 ${n.isRead ? "border-slate-200 bg-white" : "border-emerald-200 bg-emerald-50/50"}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-900">{n.title}</p>
                <p className="mt-1 text-sm text-slate-700">{n.message}</p>
                <p className="mt-1 text-xs text-slate-500">{n.type} • {fmt(n.createdAt)}</p>
              </div>
              {!n.isRead && <Button variant="ghost" disabled={busy} onClick={() => void markRead(idOf(n))}>Mark read</Button>}
            </div>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
          <span>Page {meta.page} of {Math.max(meta.totalPages, 1)}</span>
          <div className="flex gap-2">
            <Button variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(p => Math.max(1, p - 1))}>Previous</Button>
            <Button variant="outline" disabled={loading || (meta.totalPages > 0 && page >= meta.totalPages)} onClick={() => setPage(p => p + 1)}>Next</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
