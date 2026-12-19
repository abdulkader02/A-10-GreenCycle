"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { REQUEST_STATUSES } from "@greencycle/shared";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatBdtFromMinor } from "@/lib/format-money";
import { ActionLink } from "@/components/action-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type RequestRow = {
  _id?: string;
  id?: string;
  requestNumber: string;
  status: string;
  paymentStatus: string;
  estimatedWeightKg: number;
  estimatedFeeMinor: number;
  pickup: { preferredDate: string; preferredTimeSlot: string; areaName: string };
  createdAt: string;
};
type ListResponse = { success: true; data: RequestRow[]; meta: { page: number; limit: number; total: number; totalPages: number } };

function idOf(r: RequestRow) { return r.id ?? r._id ?? ""; }
function fmtDate(v: string) { const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(); }

export function RequestsClient() {
  const [items, setItems] = useState<RequestRow[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [status, setStatus] = useState("");
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const p = new URLSearchParams({ page: String(page), limit: "10", sortBy, sortOrder });
      if (search.trim()) p.set("search", search.trim());
      if (status) p.set("status", status);
      const res = await apiFetch<ListResponse>(`/api/customer/requests?${p.toString()}`);
      setItems(res.data);
      setMeta(res.meta);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Failed to load requests.");
    } finally { setLoading(false); }
  }, [page, search, status, sortBy, sortOrder]);

  useEffect(() => { void load(); }, [load]);

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Requests</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="space-y-1 md:col-span-2">
            <Label htmlFor="q">Search request number</Label>
            <Input id="q" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="GC-..." />
          </div>
          <div className="space-y-1">
            <Label htmlFor="status">Status</Label>
            <select id="status" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
              <option value="">All statuses</option>
              {REQUEST_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sort">Sort</Label>
            <select id="sort" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={`${sortBy}:${sortOrder}`} onChange={(e) => { const [b, o] = e.target.value.split(":"); setSortBy(b ?? "createdAt"); setSortOrder((o as "asc" | "desc") ?? "desc"); setPage(1); }}>
              <option value="createdAt:desc">Newest first</option>
              <option value="createdAt:asc">Oldest first</option>
              <option value="pickup.preferredDate:asc">Pickup date (soonest)</option>
              <option value="pickup.preferredDate:desc">Pickup date (latest)</option>
              <option value="status:asc">Status (A-Z)</option>
            </select>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => { setPage(1); setSearch(searchInput); }}>Apply</Button>
          <Button variant="ghost" onClick={() => { setSearchInput(""); setSearch(""); setStatus(""); setSortBy("createdAt"); setSortOrder("desc"); setPage(1); }}>Reset</Button>
        </div>

        {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {loading ? (
          <div className="space-y-3">{[1,2,3].map((i) => <div key={i} className="h-14 animate-pulse rounded-md bg-slate-100" />)}</div>
        ) : items.length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-600">No requests found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Request</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Pickup</th>
                  <th className="px-3 py-2 font-medium">Saved estimate</th>
                  <th className="px-3 py-2 font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={idOf(r) || r.requestNumber} className="border-b border-slate-100 align-top">
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900">{r.requestNumber}</div>
                      <div className="text-xs text-slate-500">Created {fmtDate(r.createdAt)}</div>
                    </td>
                    <td className="px-3 py-3"><span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-700">{r.status}</span></td>
                    <td className="px-3 py-3 text-slate-700">{fmtDate(r.pickup?.preferredDate)}<div className="text-xs text-slate-500">{r.pickup?.areaName}</div></td>
                    <td className="px-3 py-3 text-slate-700">{formatBdtFromMinor(r.estimatedFeeMinor)}<div className="text-xs text-slate-500">{r.estimatedWeightKg} kg</div></td>
                    <td className="px-3 py-3"><ActionLink href={`/dashboard/requests/${idOf(r)}`} label="View" icon={Eye} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
          <span>Page {meta.page} of {Math.max(meta.totalPages, 1)} ({meta.total} total)</span>
          <div className="flex gap-2">
            <Button variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
            <Button variant="outline" disabled={loading || (meta.totalPages > 0 && page >= meta.totalPages)} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
