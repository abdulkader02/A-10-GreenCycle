"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TIME_SLOT_LABELS, type TimeSlot } from "@greencycle/shared";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { formatBdtFromMinor } from "@/lib/format-money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

type Recycling = { status?: string; recyclableWeightKg?: number; nonRecyclableWeightKg?: number; recyclingCenterName?: string; notes?: string };
type Item = { categoryName: string; estimatedWeightKg: number; estimatedFeeMinor: number; unitPricePerKgMinor: number; actualWeightKg?: number; recycling?: Recycling };
type History = { status: string; at: string; byRole?: string; note?: string };
type Doc = { _id?: string; id?: string; requestNumber: string; status: string; paymentStatus: string; estimatedWeightKg: number; estimatedFeeMinor: number; customer: { name?: string; email?: string; phone?: string }; operatorId?: string | null; operatorName?: string | null; pickup: { areaName?: string; city?: string; address: string; preferredDate: string; preferredTimeSlot: TimeSlot; instructions?: string }; items: Item[]; statusHistory: History[]; createdAt: string; rejection?: { reason?: string }; cancellation?: { reason?: string }; recyclingTotals?: { recyclableWeightKg?: number; nonRecyclableWeightKg?: number } };
type One = { success: true; data: Doc };
type Ops = { success: true; data: Array<{ id?: string; _id?: string; name: string; email: string; isActive?: boolean; status?: string; banned?: boolean }> };

function fmt(v?: string) { if (!v) return "-"; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleString(); }
function fmtDate(v?: string) { if (!v) return "-"; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(); }
const canCancel = (s: string) => ["REQUESTED", "APPROVED", "SCHEDULED"].includes(s);
const canReassign = (s: string) => ["APPROVED", "SCHEDULED"].includes(s);

export function AdminRequestDetailClient({ id }: { id: string }) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [ops, setOps] = useState<Array<{ id: string; name: string; email: string; active: boolean }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [approveOpen, setApproveOpen] = useState(false); const [approveOp, setApproveOp] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false); const [rejectReason, setRejectReason] = useState("");
  const [reassignOpen, setReassignOpen] = useState(false); const [reassignOp, setReassignOp] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false); const [cancelReason, setCancelReason] = useState("");
  const [approveConfirmOpen, setApproveConfirmOpen] = useState(false);
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  const [reassignConfirmOpen, setReassignConfirmOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [r, o] = await Promise.all([
        apiFetch<One>(`/api/admin/requests/${id}`),
        apiFetch<Ops>(`/api/admin/operators?limit=50&page=1`),
      ]);
      setDoc(r.data);
      setOps((o.data || []).map((x) => ({ id: String(x.id ?? x._id ?? ""), name: x.name, email: x.email, active: x.isActive === true || x.status === "active" || x.banned === false })));
    } catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to load request."); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(null); setNotice(null);
    try { await action(); await load(); }
    catch (e) { setError(e instanceof ApiClientError ? e.message : "Action failed."); }
    finally { setBusy(false); }
  }

  if (loading) return <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="h-16 animate-pulse rounded bg-slate-100" />)}</div>;
  if (error && !doc) return <div className="space-y-3"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div><Link href="/admin/requests" className="text-emerald-700 underline">Back</Link></div>;
  if (!doc) return null;

  const activeOps = ops.filter((o) => o.active);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/admin/requests" className="text-sm text-emerald-700 underline underline-offset-2">← Back to requests</Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{doc.requestNumber}</h1>
          <p className="mt-1 text-sm text-slate-600">Created {fmt(doc.createdAt)}</p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{doc.status}</span>
      </div>

      {notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="flex flex-wrap gap-2">
        {doc.status === "REQUESTED" && <Button onClick={() => setApproveOpen(true)}>Approve / assign</Button>}
        {doc.status === "REQUESTED" && <Button variant="outline" onClick={() => setRejectOpen(true)}>Reject</Button>}
        {canReassign(doc.status) && <Button variant="outline" onClick={() => setReassignOpen(true)}>Reassign operator</Button>}
        {canCancel(doc.status) && <Button variant="outline" onClick={() => setCancelOpen(true)}>Cancel request</Button>}
      </div>

      {approveOpen && (
        <Card className="border-emerald-200"><CardHeader><CardTitle className="text-base">Approve request</CardTitle></CardHeader><CardContent className="space-y-3">
          <div className="space-y-1"><Label htmlFor="approve-op">Active operator</Label>
            <select id="approve-op" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={approveOp} onChange={(e) => setApproveOp(e.target.value)}>
              <option value="">Select operator</option>
              {activeOps.map(o => <option key={o.id} value={o.id}>{o.name} ({o.email})</option>)}
            </select>
          </div>
          <div className="flex gap-2"><Button disabled={busy || !approveOp} onClick={() => setApproveConfirmOpen(true)}>{busy ? "Saving..." : "Confirm approve"}</Button><Button variant="outline" disabled={busy} onClick={() => setApproveOpen(false)}>Close</Button></div>
        </CardContent></Card>
      )}

      {rejectOpen && (
        <Card className="border-amber-200"><CardHeader><CardTitle className="text-base">Reject request</CardTitle></CardHeader><CardContent className="space-y-3">
          <div className="space-y-1"><Label htmlFor="reject-reason">Reason (required)</Label>
            <textarea id="reject-reason" className="min-h-[90px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} maxLength={500} />
            <p className="text-xs text-slate-500">Plain text, 3-500 characters. Shown to customer.</p>
          </div>
          <div className="flex gap-2"><Button disabled={busy || rejectReason.trim().length < 3} onClick={() => setRejectConfirmOpen(true)}>{busy ? "Saving..." : "Confirm reject"}</Button><Button variant="outline" disabled={busy} onClick={() => setRejectOpen(false)}>Close</Button></div>
        </CardContent></Card>
      )}

      {reassignOpen && (
        <Card className="border-amber-200"><CardHeader><CardTitle className="text-base">Reassign operator</CardTitle></CardHeader><CardContent className="space-y-3">
          <div className="space-y-1"><Label htmlFor="re-op">Active operator</Label>
            <select id="re-op" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={reassignOp} onChange={(e) => setReassignOp(e.target.value)}>
              <option value="">Select operator</option>
              {activeOps.map(o => <option key={o.id} value={o.id}>{o.name} ({o.email})</option>)}
            </select>
          </div>
          <div className="flex gap-2"><Button disabled={busy || !reassignOp} onClick={() => setReassignConfirmOpen(true)}>{busy ? "Saving..." : "Confirm reassign"}</Button><Button variant="outline" disabled={busy} onClick={() => setReassignOpen(false)}>Close</Button></div>
        </CardContent></Card>
      )}

      {cancelOpen && (
        <Card className="border-red-200"><CardHeader><CardTitle className="text-base">Cancel request</CardTitle></CardHeader><CardContent className="space-y-3">
          <p className="text-sm text-slate-700">Cancel is only allowed before collection. This cannot be undone.</p>
          <div className="space-y-1"><Label htmlFor="cancel-reason">Reason (optional)</Label>
            <textarea id="cancel-reason" className="min-h-[80px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} maxLength={500} />
          </div>
          <div className="flex gap-2"><Button disabled={busy} className="bg-red-600 hover:bg-red-700 text-white" onClick={() => setCancelConfirmOpen(true)}>{busy ? "Saving..." : "Confirm cancel"}</Button><Button variant="outline" disabled={busy} onClick={() => setCancelOpen(false)}>Close</Button></div>
        </CardContent></Card>
      )}

      <ConfirmDialog open={approveConfirmOpen} title="Confirm approval" description="Approve this request and assign the selected operator? The customer and operator will be notified." confirmLabel="Approve request" busy={busy} onCancel={() => setApproveConfirmOpen(false)} onConfirm={() => void run(async () => { await apiFetch(`/api/admin/requests/${id}/approve`, { method: "POST", body: { operatorId: approveOp } }); setApproveConfirmOpen(false); setApproveOpen(false); setApproveOp(""); setNotice("Request approved."); })} />
      <ConfirmDialog open={rejectConfirmOpen} title="Confirm rejection" description="Reject this request? The customer will be notified with the reason you provided." confirmLabel="Reject request" confirmVariant="destructive" busy={busy} onCancel={() => setRejectConfirmOpen(false)} onConfirm={() => void run(async () => { await apiFetch(`/api/admin/requests/${id}/reject`, { method: "POST", body: { reason: rejectReason.trim() } }); setRejectConfirmOpen(false); setRejectOpen(false); setRejectReason(""); setNotice("Request rejected."); })} />
      <ConfirmDialog open={reassignConfirmOpen} title="Confirm reassignment" description="Reassign this request to the selected operator? Both operators and the customer will be notified." confirmLabel="Reassign operator" busy={busy} onCancel={() => setReassignConfirmOpen(false)} onConfirm={() => void run(async () => { await apiFetch(`/api/admin/requests/${id}/reassign`, { method: "POST", body: { operatorId: reassignOp } }); setReassignConfirmOpen(false); setReassignOpen(false); setReassignOp(""); setNotice("Operator reassigned."); })} />
      <ConfirmDialog open={cancelConfirmOpen} title="Confirm cancellation" description="Cancel this request? This cannot be undone and the customer/operator (if assigned) will be notified." confirmLabel="Cancel request" confirmVariant="destructive" busy={busy} onCancel={() => setCancelConfirmOpen(false)} onConfirm={() => void run(async () => { await apiFetch(`/api/admin/requests/${id}/cancel`, { method: "POST", body: cancelReason.trim() ? { reason: cancelReason.trim() } : {} }); setCancelConfirmOpen(false); setCancelOpen(false); setCancelReason(""); setNotice("Request cancelled."); })} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle className="text-base">Customer & pickup</CardTitle></CardHeader><CardContent className="space-y-2 text-sm text-slate-700">
          <p><span className="font-medium">Customer:</span> {doc.customer?.name ?? "-"} ({doc.customer?.email ?? "-"})</p>
          <p><span className="font-medium">Phone:</span> {doc.customer?.phone ?? "-"}</p>
          <p><span className="font-medium">Area:</span> {doc.pickup?.areaName ?? "-"}{doc.pickup?.city ? `, ${doc.pickup.city}` : ""}</p>
          <p><span className="font-medium">Address:</span> {doc.pickup?.address}</p>
          <p><span className="font-medium">Preferred:</span> {fmtDate(doc.pickup?.preferredDate)} ({doc.pickup?.preferredTimeSlot ? (TIME_SLOT_LABELS[doc.pickup.preferredTimeSlot] ?? doc.pickup.preferredTimeSlot) : "-"})</p>
          {doc.pickup?.instructions && <p><span className="font-medium">Instructions:</span> {doc.pickup.instructions}</p>}
          <p><span className="font-medium">Operator:</span> {doc.operatorName ?? "Not assigned"}</p>
          <p><span className="font-medium">Payment:</span> {doc.paymentStatus}</p>
          {doc.rejection?.reason && <p><span className="font-medium">Rejection reason:</span> {doc.rejection.reason}</p>}
          {doc.cancellation?.reason && <p><span className="font-medium">Cancellation reason:</span> {doc.cancellation.reason}</p>}
        </CardContent></Card>

        <Card><CardHeader><CardTitle className="text-base">Items & estimate</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
          {doc.items?.map((it, idx) => (
            <div key={idx} className="flex justify-between gap-3 border-b border-slate-100 py-1">
              <span>{it.categoryName} — {it.estimatedWeightKg} kg @ {formatBdtFromMinor(it.unitPricePerKgMinor)}/kg</span>
              <span className="font-medium">{formatBdtFromMinor(it.estimatedFeeMinor)}</span>
            </div>
          ))}
          <div className="flex justify-between gap-3 pt-1 font-semibold"><span>Total ({doc.estimatedWeightKg} kg)</span><span>{formatBdtFromMinor(doc.estimatedFeeMinor)}</span></div>
        </CardContent></Card>
      </div>

      
      <Card>
        <CardHeader><CardTitle className="text-base">Recycling summary</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm text-slate-700">
          {doc.items.some((it) => it.recycling?.status === "PROCESSED" || it.actualWeightKg != null) ? (
            <>
              {doc.items.map((it, idx) => (
                <div key={idx} className="border-b border-slate-100 py-1">
                  <div className="flex justify-between gap-3"><span className="font-medium">{it.categoryName}</span><span>{it.recycling?.status ?? "PENDING"}</span></div>
                  {it.actualWeightKg != null && <p className="text-xs text-slate-500">Actual: {it.actualWeightKg} kg</p>}
                  {it.recycling?.status === "PROCESSED" && <p className="text-xs text-slate-500">Recyclable: {it.recycling.recyclableWeightKg ?? 0} kg | Non-recyclable: {it.recycling.nonRecyclableWeightKg ?? 0} kg{it.recycling.recyclingCenterName ? ` | Center: ${it.recycling.recyclingCenterName}` : ""}</p>}
                </div>
              ))}
              <p className="pt-1 text-xs text-slate-600">Totals: recyclable {doc.recyclingTotals?.recyclableWeightKg ?? 0} kg, non-recyclable {doc.recyclingTotals?.nonRecyclableWeightKg ?? 0} kg.</p>
            </>
          ) : <p className="text-slate-600">No recycling record yet.</p>}
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle className="text-base">Status timeline</CardTitle></CardHeader><CardContent>
        {doc.statusHistory?.length ? <ol className="space-y-3">{doc.statusHistory.map((h, i) => (<li key={i} className="border-l-2 border-emerald-200 pl-3"><p className="text-sm font-medium text-slate-900">{h.status}</p><p className="text-xs text-slate-500">{fmt(h.at)}{h.byRole ? ` • ${h.byRole}` : ""}</p>{h.note && <p className="text-xs text-slate-600">{h.note}</p>}</li>))}</ol> : <p className="text-sm text-slate-600">No history yet.</p>}
      </CardContent></Card>
    </div>
  );
}
