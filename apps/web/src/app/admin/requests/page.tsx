"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { PAYMENT_STATUSES, REQUEST_STATUSES } from "@greencycle/shared";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatBdtFromMinor } from "@/lib/format-money";
import { ActionLink } from "@/components/action-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Row = { _id?: string; id?: string; requestNumber: string; status: string; paymentStatus: string; customer?: { name?: string; phone?: string }; pickup?: { areaName?: string; preferredDate?: string }; operatorName?: string | null; estimatedFeeMinor: number; createdAt: string };
type ListResponse = { success: true; data: Row[]; meta: { page: number; limit: number; total: number; totalPages: number } };
function idOf(r: Row) { return r.id ?? r._id ?? ""; }
function fmt(v?: string) { if (!v) return "-"; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(); }

export default function AdminRequestsPage() {
  const [items, setItems] = useState<Row[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(""); const [searchInput, setSearchInput] = useState("");
  const [status, setStatus] = useState(""); const [paymentStatus, setPaymentStatus] = useState("");
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const p = new URLSearchParams({ page: String(page), limit: "10", sortBy: "createdAt", sortOrder: "desc" });
      if (search.trim()) p.set("search", search.trim());
      if (status) p.set("status", status);
      if (paymentStatus) p.set("paymentStatus", paymentStatus);
      const res = await apiFetch<ListResponse>(`/api/admin/requests?${p.toString()}`);
      setItems(res.data); setMeta(res.meta);
    } catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to load requests."); }
    finally { setLoading(false); }
  }, [page, search, status, paymentStatus]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Pickup requests</h1>
        <p className="mt-1 text-sm text-slate-600">Review, approve, reject, reassign, or cancel requests before collection.</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">Requests</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="space-y-1 md:col-span-2"><Label htmlFor="q">Search (number / customer)</Label><Input id="q" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Request number, name, email, phone" /></div>
            <div className="space-y-1"><Label htmlFor="status">Status</Label><select id="status" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}><option value="">All</option>{REQUEST_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}</select></div>
            <div className="space-y-1"><Label htmlFor="pay">Payment</Label><select id="pay" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={paymentStatus} onChange={(e) => { setPage(1); setPaymentStatus(e.target.value); }}><option value="">All</option>{PAYMENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}</select></div>
          </div>
          <div className="flex gap-2"><Button variant="outline" onClick={() => { setPage(1); setSearch(searchInput); }}>Apply</Button><Button variant="ghost" onClick={() => { setSearchInput(""); setSearch(""); setStatus(""); setPaymentStatus(""); setPage(1); }}>Reset</Button></div>
          {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
          {loading ? <div className="space-y-2">{[1,2,3].map(i => <div key={i} className="h-14 animate-pulse rounded bg-slate-100" />)}</div>
          : items.length === 0 ? <div className="rounded-md border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-600">No requests found.</div>
          : <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="border-b border-slate-200 text-slate-600"><tr><th className="px-3 py-2 font-medium">Request</th><th className="px-3 py-2 font-medium">Customer</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Payment</th><th className="px-3 py-2 font-medium">Pickup</th><th className="px-3 py-2 font-medium">Estimate</th><th className="px-3 py-2 font-medium">Action</th></tr></thead><tbody>
            {items.map((r) => (
              <tr key={idOf(r) || r.requestNumber} className="border-b border-slate-100 align-top">
                <td className="px-3 py-3"><div className="font-medium text-slate-900">{r.requestNumber}</div><div className="text-xs text-slate-500">{fmt(r.createdAt)}</div></td>
                <td className="px-3 py-3"><div>{r.customer?.name ?? "-"}</div><div className="text-xs text-slate-500">{r.customer?.phone ?? ""}</div></td>
                <td className="px-3 py-3"><span className="rounded-full bg-slate-100 px-2 py-1 text-xs">{r.status}</span><div className="text-xs text-slate-500 mt-1">{r.operatorName ? `Op: ${r.operatorName}` : ""}</div></td>
                <td className="px-3 py-3 text-xs">{r.paymentStatus}</td>
                <td className="px-3 py-3 text-slate-700">{r.pickup?.areaName ?? "-"}<div className="text-xs text-slate-500">{fmt(r.pickup?.preferredDate)}</div></td>
                <td className="px-3 py-3">{formatBdtFromMinor(r.estimatedFeeMinor)}</td>
                <td className="px-3 py-3"><ActionLink href={`/admin/requests/${idOf(r)}`} label="View" icon={Eye} /></td>
              </tr>
            ))}
          </tbody></table></div>}
          <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
            <span>Page {meta.page} of {Math.max(meta.totalPages, 1)} ({meta.total} total)</span>
            <div className="flex gap-2"><Button variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(p => Math.max(1, p - 1))}>Previous</Button><Button variant="outline" disabled={loading || (meta.totalPages > 0 && page >= meta.totalPages)} onClick={() => setPage(p => p + 1)}>Next</Button></div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
