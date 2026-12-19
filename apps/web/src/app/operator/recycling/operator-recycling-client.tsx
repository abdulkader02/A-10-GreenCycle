"use client";

import { useEffect, useState } from "react";
import { ClipboardList } from "lucide-react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { ActionLink } from "@/components/action-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Row = { _id?: string; id?: string; requestNumber: string; status: string; paymentStatus?: string; actualWeightKg?: number; pickup?: { areaName?: string; preferredDate?: string }; createdAt: string };
type ListResponse = { success: true; data: Row[]; meta?: { page: number; limit: number; total: number; totalPages: number } };

function idOf(r: Row) { return String(r.id ?? r._id ?? ""); }
function fmt(v?: string) { if (!v) return "-"; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(); }

export function OperatorRecyclingClient() {
  const [items, setItems] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"PAID" | "COMPLETED">("PAID");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    void (async () => {
      setLoading(true); setError(null);
      try {
        const params = new URLSearchParams({ page: String(page), limit: "10", status });
        if (search.trim()) params.set("search", search.trim());
        const res = await apiFetch<ListResponse>(`/api/operator/requests?${params.toString()}`);
        setItems(res.data ?? []);
        setTotalPages(res.meta?.totalPages ?? 1);
      } catch (e) {
        setError(e instanceof ApiClientError ? e.message : "Failed to load recycling requests.");
      } finally { setLoading(false); }
    })();
  }, [page, status, search]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Recycling</h1>
        <p className="mt-1 text-sm text-slate-600">Assigned PAID/COMPLETED requests. Open a request to record per-item recycling and complete it when all items are processed.</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Requests</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1 md:col-span-2">
              <label className="text-sm font-medium text-slate-700" htmlFor="recycle-search">Search</label>
              <Input id="recycle-search" value={search} onChange={(e) => { setPage(1); setSearch(e.target.value); }} placeholder="Request number / keyword" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium text-slate-700" htmlFor="recycle-status">Status</label>
              <select id="recycle-status" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value as "PAID" | "COMPLETED"); }}>
                <option value="PAID">PAID (needs recycling/completion)</option>
                <option value="COMPLETED">COMPLETED (read-only)</option>
              </select>
            </div>
          </div>

          {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

          {loading ? (
            <div className="space-y-3">{[1,2,3].map((i) => <div key={i} className="h-12 animate-pulse rounded-md bg-slate-100" />)}</div>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate-600">No requests found for this filter.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-2 font-medium">Request</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Area</th>
                    <th className="px-3 py-2 font-medium">Actual weight</th>
                    <th className="px-3 py-2 font-medium">Created</th>
                    <th className="whitespace-nowrap px-3 py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((r) => (
                    <tr key={idOf(r)} className="border-b border-slate-100 align-top">
                      <td className="whitespace-nowrap px-3 py-3">{r.requestNumber}</td>
                      <td className="px-3 py-3">{r.status}</td>
                      <td className="px-3 py-3">{r.pickup?.areaName ?? "-"}</td>
                      <td className="px-3 py-3">{r.actualWeightKg ?? "-"}{r.actualWeightKg != null ? " kg" : ""}</td>
                      <td className="px-3 py-3">{fmt(r.createdAt)}</td>
                      <td className="whitespace-nowrap px-3 py-3"><ActionLink href={`/operator/requests/${idOf(r)}`} label="Record recycling" icon={ClipboardList} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">Page {page} of {Math.max(1, totalPages)}</p>
            <div className="flex gap-2">
              <Button variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
              <Button variant="outline" disabled={page >= totalPages || loading} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
