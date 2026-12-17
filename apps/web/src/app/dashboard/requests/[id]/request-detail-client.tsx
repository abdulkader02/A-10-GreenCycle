"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { TIME_SLOT_LABELS, type TimeSlot } from "@greencycle/shared";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatBdtFromMinor } from "@/lib/format-money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Item = { categoryName: string; estimatedWeightKg: number; estimatedFeeMinor: number; unitPricePerKgMinor: number; description?: string; wasteImageUrl?: string };
type History = { status: string; at: string; byRole?: string; note?: string };
type RequestDoc = {
  _id?: string; id?: string; requestNumber: string; status: string; paymentStatus: string;
  estimatedWeightKg: number; estimatedFeeMinor: number; currency: string;
  pickup: { areaName: string; city?: string; address: string; preferredDate: string; preferredTimeSlot: TimeSlot; instructions?: string };
  items: Item[]; statusHistory: History[]; createdAt: string;
};
type OneResponse = { success: true; data: RequestDoc };

function fmtDate(v: string) { const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleString(); }
function fmtDateOnly(v: string) { const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(); }
const CANCELLABLE = new Set(["REQUESTED", "APPROVED", "SCHEDULED"]);

export function RequestDetailClient({ id }: { id: string }) {
  const searchParams = useSearchParams();
  const created = searchParams.get("created") === "1";
  const [doc, setDoc] = useState<RequestDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(created ? "Request submitted. The saved estimate below was calculated by the server." : null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch<OneResponse>(`/api/customer/requests/${id}`);
      setDoc(res.data);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Failed to load request.");
    } finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  async function doCancel() {
    if (!doc) return;
    setCancelBusy(true); setError(null);
    try {
      await apiFetch<OneResponse>(`/api/customer/requests/${id}/cancel`, { method: "POST", body: reason.trim() ? { reason: reason.trim() } : {} });
      setNotice("Request cancelled.");
      setShowCancel(false);
      setReason("");
      await load();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Failed to cancel request.");
    } finally { setCancelBusy(false); }
  }

  if (loading) return <div className="space-y-3">{[1,2,3].map((i) => <div key={i} className="h-16 animate-pulse rounded-md bg-slate-100" />)}</div>;
  if (error && !doc) return <div className="space-y-3"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div><Link className="text-emerald-700 underline" href="/dashboard/requests">Back to requests</Link></div>;
  if (!doc) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/dashboard/requests" className="text-sm text-emerald-700 underline underline-offset-2">← Back to requests</Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{doc.requestNumber}</h1>
          <p className="mt-1 text-sm text-slate-600">Created {fmtDate(doc.createdAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{doc.status}</span>
          {CANCELLABLE.has(doc.status) && <Button variant="outline" onClick={() => setShowCancel(true)}>Cancel request</Button>}
        </div>
      </div>

      {notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {showCancel && (
        <Card className="border-amber-200">
          <CardHeader><CardTitle className="text-base">Cancel request</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-slate-700">Are you sure you want to cancel this request? This cannot be undone.</p>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-700">Reason (optional)</span>
              <textarea className="min-h-[80px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
            </label>
            <div className="flex gap-2">
              <Button disabled={cancelBusy} onClick={() => void doCancel()} className="bg-red-600 hover:bg-red-700 text-white">{cancelBusy ? "Cancelling..." : "Confirm cancel"}</Button>
              <Button variant="outline" disabled={cancelBusy} onClick={() => setShowCancel(false)}>Keep request</Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Pickup details</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm text-slate-700">
            <p><span className="font-medium">Area:</span> {doc.pickup.areaName}{doc.pickup.city ? `, ${doc.pickup.city}` : ""}</p>
            <p><span className="font-medium">Address:</span> {doc.pickup.address}</p>
            <p><span className="font-medium">Preferred date:</span> {fmtDateOnly(doc.pickup.preferredDate)}</p>
            <p><span className="font-medium">Time slot:</span> {TIME_SLOT_LABELS[doc.pickup.preferredTimeSlot] ?? doc.pickup.preferredTimeSlot}</p>
            {doc.pickup.instructions && <p><span className="font-medium">Instructions:</span> {doc.pickup.instructions}</p>}
            <p><span className="font-medium">Payment status:</span> {doc.paymentStatus}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Saved server estimate</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {doc.items.map((it, idx) => (
              <div key={idx} className="flex justify-between gap-3 border-b border-slate-100 py-1">
                <span>{it.categoryName} — {it.estimatedWeightKg} kg @ {formatBdtFromMinor(it.unitPricePerKgMinor)}/kg</span>
                <span className="font-medium">{formatBdtFromMinor(it.estimatedFeeMinor)}</span>
              </div>
            ))}
            <div className="flex justify-between gap-3 pt-1 font-semibold">
              <span>Total ({doc.estimatedWeightKg} kg)</span>
              <span>{formatBdtFromMinor(doc.estimatedFeeMinor)}</span>
            </div>
            <p className="text-xs text-slate-500">This is the saved server estimate (BDT). Actual fee may be confirmed after collection.</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Status timeline</CardTitle></CardHeader>
        <CardContent>
          {doc.statusHistory?.length ? (
            <ol className="space-y-3">
              {doc.statusHistory.map((h, idx) => (
                <li key={idx} className="border-l-2 border-emerald-200 pl-3">
                  <p className="text-sm font-medium text-slate-900">{h.status}</p>
                  <p className="text-xs text-slate-500">{fmtDate(h.at)}{h.byRole ? ` • ${h.byRole}` : ""}</p>
                  {h.note && <p className="text-xs text-slate-600">{h.note}</p>}
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-slate-600">No history yet.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
