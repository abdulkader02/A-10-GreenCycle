"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { TIME_SLOT_LABELS, TIME_SLOTS, UPLOAD_PURPOSES, type TimeSlot } from "@greencycle/shared";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { formatBdtFromMinor } from "@/lib/format-money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Recycling = { status: "PENDING" | "PROCESSED"; recyclableWeightKg?: number; nonRecyclableWeightKg?: number; recyclingCenterName?: string; notes?: string; processedAt?: string };
type Item = { _id?: string; id?: string; categoryName: string; estimatedWeightKg: number; estimatedFeeMinor: number; unitPricePerKgMinor: number; actualWeightKg?: number; actualFeeMinor?: number; description?: string; recycling?: Recycling };
type History = { status: string; at: string; byRole?: string; note?: string };
type Doc = { _id?: string; id?: string; requestNumber: string; status: string; paymentStatus: string; estimatedWeightKg: number; estimatedFeeMinor: number; actualWeightKg?: number; finalFeeMinor?: number; customer?: { name?: string; email?: string; phone?: string }; pickup: { areaName?: string; city?: string; address: string; preferredDate: string; preferredTimeSlot: TimeSlot; instructions?: string }; schedule?: { date?: string; timeSlot?: TimeSlot }; collection?: { collectedAt?: string; notes?: string; proofImageUrl?: string }; items: Item[]; statusHistory: History[]; createdAt: string; recyclingTotals?: { recyclableWeightKg?: number; nonRecyclableWeightKg?: number } };
type One = { success: true; data: Doc };
type UploadResponse = { success: true; data: { url: string } };
type Center = { _id: string; name: string; isActive?: boolean };
type CentersResponse = { success: true; data: Center[] };
type RecyclingResponse = { success: true; data: { request: Doc; allProcessed: boolean } };

const PROOF_PURPOSE = UPLOAD_PURPOSES.find((p) => p === "collection-proof") ?? "collection-proof";

function fmt(v?: string) { if (!v) return "-"; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleString(); }
function fmtDate(v?: string) { if (!v) return "-"; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(); }
function itemIdOf(it: Item) { return String(it.id ?? it._id ?? ""); }
function todayLocalIsoDate() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }

export function OperatorRequestDetailClient({ id }: { id: string }) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmFeeOpen, setConfirmFeeOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);

  // schedule
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleSlot, setScheduleSlot] = useState<TimeSlot | "">("");

  // collection
  const [collectedAt, setCollectedAt] = useState("");
  const [notes, setNotes] = useState("");
  const [proofImageUrl, setProofImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [weights, setWeights] = useState<Record<string, string>>({});

  // recycling
  const [centers, setCenters] = useState<Center[]>([]);
  const [centersError, setCentersError] = useState<string | null>(null);
  const [recyclingInputs, setRecyclingInputs] = useState<Record<string, { recyclable: string; nonRecyclable: string; centerId: string; notes: string; selected: boolean }>>({});
  const [allProcessedServer, setAllProcessedServer] = useState<boolean>(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch<One>(`/api/operator/requests/${id}`);
      setDoc(res.data);
      const init: Record<string, string> = {};
      const recInit: Record<string, { recyclable: string; nonRecyclable: string; centerId: string; notes: string; selected: boolean }> = {};
      for (const it of res.data.items ?? []) {
        const itemId = itemIdOf(it);
        init[itemId] = it.actualWeightKg != null ? String(it.actualWeightKg) : "";
        recInit[itemId] = {
          recyclable: it.recycling?.recyclableWeightKg != null ? String(it.recycling.recyclableWeightKg) : "",
          nonRecyclable: it.recycling?.nonRecyclableWeightKg != null ? String(it.recycling.nonRecyclableWeightKg) : "",
          centerId: "",
          notes: it.recycling?.notes ?? "",
          selected: it.recycling?.status !== "PROCESSED",
        };
      }
      setWeights(init);
      setRecyclingInputs(recInit);
      const allProcessed = (res.data.items ?? []).length > 0 && (res.data.items ?? []).every((it) => it.recycling?.status === "PROCESSED");
      setAllProcessedServer(allProcessed);
    } catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to load request."); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch<CentersResponse>("/api/recycling-centers");
        setCenters((res.data ?? []).filter((c) => c && c._id && c.name));
      } catch (e) {
        setCentersError(e instanceof ApiClientError ? e.message : "Failed to load recycling centers.");
      }
    })();
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(null); setNotice(null);
    try { await action(); await load(); } catch (e) { setError(e instanceof ApiClientError ? e.message : "Action failed."); }
    finally { setBusy(false); }
  }

  async function uploadProof(file: File | null) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Only JPG, PNG, or WEBP images are allowed."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("Image must be 5MB or smaller."); return; }
    setUploading(true); setError(null);
    try {
      const fd = new FormData();
      fd.append("purpose", PROOF_PURPOSE); // exact UPLOAD_PURPOSES value
      fd.append("file", file);
      const res = await apiFetch<UploadResponse>("/api/uploads/image", { method: "POST", body: fd });
      setProofImageUrl(res.data.url);
      setNotice("Proof image uploaded.");
    } catch (e) { setError(e instanceof ApiClientError ? e.message : "Image upload failed."); }
    finally { setUploading(false); }
  }

  const allProcessed = useMemo(() => {
    if (!doc) return false;
    return (doc.items ?? []).length > 0 && (doc.items ?? []).every((it) => it.recycling?.status === "PROCESSED");
  }, [doc]);

  if (loading) return <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="h-16 animate-pulse rounded bg-slate-100" />)}</div>;
  if (error && !doc) return <div className="space-y-3"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div><Link href="/operator/requests" className="text-emerald-700 underline">Back</Link></div>;
  if (!doc) return null;

  const canSchedule = doc.status === "APPROVED" || doc.status === "SCHEDULED";
  const canCollect = doc.status === "SCHEDULED";
  const canConfirmFee = doc.status === "COLLECTED";
  const canRecycle = doc.status === "PAID";
  const canComplete = doc.status === "PAID" && allProcessedServer && allProcessed;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/operator/requests" className="text-sm text-emerald-700 underline underline-offset-2">Back to assigned requests</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{doc.requestNumber}</h1>
        <p className="mt-1 text-sm text-slate-600">Status: <span className="font-medium">{doc.status}</span> | Payment: {doc.paymentStatus}</p>
      </div>

      {notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle className="text-base">Pickup details</CardTitle></CardHeader><CardContent className="space-y-2 text-sm text-slate-700">
          <p><span className="font-medium">Customer:</span> {doc.customer?.name ?? "-"} ({doc.customer?.phone ?? "-"})</p>
          <p><span className="font-medium">Area:</span> {doc.pickup.areaName ?? "-"}{doc.pickup.city ? `, ${doc.pickup.city}` : ""}</p>
          <p><span className="font-medium">Address:</span> {doc.pickup.address}</p>
          <p><span className="font-medium">Preferred:</span> {fmtDate(doc.pickup.preferredDate)} ({TIME_SLOT_LABELS[doc.pickup.preferredTimeSlot] ?? doc.pickup.preferredTimeSlot})</p>
          {doc.schedule?.date && <p><span className="font-medium">Scheduled:</span> {fmtDate(doc.schedule.date)} ({doc.schedule.timeSlot ? (TIME_SLOT_LABELS[doc.schedule.timeSlot] ?? doc.schedule.timeSlot) : "-"})</p>}
          {doc.pickup.instructions && <p><span className="font-medium">Instructions:</span> {doc.pickup.instructions}</p>}
        </CardContent></Card>

        <Card><CardHeader><CardTitle className="text-base">Items & estimate</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
          {doc.items.map((it) => (
            <div key={itemIdOf(it)} className="border-b border-slate-100 py-1">
              <div className="flex justify-between gap-3"><span>{it.categoryName} — est {it.estimatedWeightKg} kg @ {formatBdtFromMinor(it.unitPricePerKgMinor)}/kg</span><span>{formatBdtFromMinor(it.estimatedFeeMinor)}</span></div>
              {it.actualWeightKg != null && <div className="text-xs text-slate-500">Actual: {it.actualWeightKg} kg ({formatBdtFromMinor(it.actualFeeMinor ?? 0)})</div>}
              <div className="text-xs text-slate-500">Recycling: {it.recycling?.status ?? "PENDING"}{it.recycling?.status === "PROCESSED" ? ` (recyclable ${it.recycling.recyclableWeightKg ?? 0} kg, non-recyclable ${it.recycling.nonRecyclableWeightKg ?? 0} kg)` : ""}</div>
            </div>
          ))}
          <div className="flex justify-between gap-3 pt-1 font-semibold"><span>Estimated total</span><span>{formatBdtFromMinor(doc.estimatedFeeMinor)}</span></div>
          {doc.finalFeeMinor != null && <div className="flex justify-between gap-3 pt-1 font-semibold text-emerald-800"><span>Final fee (server)</span><span>{formatBdtFromMinor(doc.finalFeeMinor)}</span></div>}
          {doc.recyclingTotals && <div className="text-xs text-slate-600">Recycling totals: recyclable {doc.recyclingTotals.recyclableWeightKg ?? 0} kg, non-recyclable {doc.recyclingTotals.nonRecyclableWeightKg ?? 0} kg</div>}
        </CardContent></Card>
      </div>

      {canSchedule && (
        <Card><CardHeader><CardTitle className="text-base">{doc.status === "SCHEDULED" ? "Reschedule pickup" : "Schedule pickup"}</CardTitle></CardHeader><CardContent className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="sch-date">Scheduled date</Label><Input id="sch-date" type="date" min={todayLocalIsoDate()} value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="sch-slot">Time slot</Label>
              <select id="sch-slot" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={scheduleSlot} onChange={(e) => setScheduleSlot(e.target.value as TimeSlot | "")}>
                <option value="">Select slot</option>
                {TIME_SLOTS.map((s) => <option key={s} value={s}>{TIME_SLOT_LABELS[s]}</option>)}
              </select>
            </div>
          </div>
          <Button disabled={busy || !scheduleDate || !scheduleSlot} onClick={() => void run(async () => {
            if (!scheduleDate || !scheduleSlot) return;
            await apiFetch(`/api/operator/requests/${id}/schedule`, { method: "POST", body: { scheduledDate: scheduleDate, timeSlot: scheduleSlot } });
            setNotice(doc.status === "SCHEDULED" ? "Pickup rescheduled." : "Pickup scheduled.");
          })}>{busy ? "Saving..." : (doc.status === "SCHEDULED" ? "Reschedule" : "Confirm schedule")}</Button>
        </CardContent></Card>
      )}

      {canCollect && (
        <Card><CardHeader><CardTitle className="text-base">Record collection</CardTitle></CardHeader><CardContent className="space-y-4">
          <p className="text-sm text-slate-600">Enter actual weight per category (kg, 2 decimals max, 500 kg max). Backend calculates final fee from saved prices.</p>
          <div className="space-y-3">
            {doc.items.map((it) => (
              <div key={itemIdOf(it)} className="grid gap-2 md:grid-cols-2 md:items-end">
                <div className="text-sm"><p className="font-medium text-slate-800">{it.categoryName}</p><p className="text-xs text-slate-500">Saved price: {formatBdtFromMinor(it.unitPricePerKgMinor)}/kg</p></div>
                <div className="space-y-1"><Label htmlFor={`w-${itemIdOf(it)}`}>Actual weight (kg)</Label><Input id={`w-${itemIdOf(it)}`} type="number" min="0.01" max="500" step="0.01" value={weights[itemIdOf(it)] ?? ""} onChange={(e) => setWeights((p) => ({ ...p, [itemIdOf(it)]: e.target.value }))} /></div>
              </div>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="collectedAt">Collected date</Label><Input id="collectedAt" type="date" max={todayLocalIsoDate()} value={collectedAt} onChange={(e) => setCollectedAt(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="proof">Proof image (optional)</Label><Input id="proof" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(e) => void uploadProof(e.target.files?.[0] ?? null)} />{uploading && <p className="text-xs text-slate-500">Uploading...</p>}{proofImageUrl && <p className="text-xs text-emerald-700">Proof uploaded.</p>}</div>
          </div>
          <div className="space-y-1"><Label htmlFor="notes">Notes (optional)</Label><textarea id="notes" className="min-h-[80px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} /></div>
          <Button disabled={busy || !collectedAt} onClick={() => void run(async () => {
            const items = doc.items.map((it) => ({ itemId: itemIdOf(it), actualWeightKg: Number(weights[itemIdOf(it)]) }));
            await apiFetch(`/api/operator/requests/${id}/collection`, { method: "POST", body: { collectedAt, notes: notes.trim() || undefined, proofImageUrl: proofImageUrl || undefined, items } });
            setNotice("Collection recorded. Final fee is calculated by server.");
          })}>{busy ? "Saving..." : "Record collection"}</Button>
        </CardContent></Card>
      )}

      {canConfirmFee && (
        <Card className="border-emerald-200"><CardHeader><CardTitle className="text-base">Confirm final fee</CardTitle></CardHeader><CardContent className="space-y-3">
          <p className="text-sm text-slate-700">Server-calculated final fee (saved): <span className="font-semibold">{formatBdtFromMinor(doc.finalFeeMinor ?? 0)}</span>. Confirming will move request to AWAITING_PAYMENT.</p>
          <Button disabled={busy} onClick={() => setConfirmFeeOpen(true)}>{busy ? "Confirming..." : "Confirm final fee"}</Button>
        </CardContent></Card>
      )}

      {canRecycle && (
        <Card><CardHeader><CardTitle className="text-base">Recycling record</CardTitle></CardHeader><CardContent className="space-y-4">
          <p className="text-sm text-slate-600">For each processed item, recyclable + non-recyclable kg must equal the actual collected weight (2 decimal places). You can submit items in parts.</p>
          {centersError && <p className="text-xs text-amber-700">{centersError}</p>}
          <div className="space-y-4">
            {doc.items.map((it) => {
              const itemId = itemIdOf(it);
              const processed = it.recycling?.status === "PROCESSED";
              const input = recyclingInputs[itemId] ?? { recyclable: "", nonRecyclable: "", centerId: "", notes: "", selected: !processed };
              return (
                <div key={itemId} className="rounded-md border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{it.categoryName}</p>
                      <p className="text-xs text-slate-500">Actual: {it.actualWeightKg ?? "-"} kg</p>
                    </div>
                    <span className={`rounded-full px-2 py-1 text-xs ${processed ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{processed ? "PROCESSED" : "PENDING"}</span>
                  </div>
                  {processed ? (
                    <div className="mt-2 text-xs text-slate-600 space-y-1">
                      <p>Recyclable: {it.recycling?.recyclableWeightKg ?? 0} kg | Non-recyclable: {it.recycling?.nonRecyclableWeightKg ?? 0} kg</p>
                      {it.recycling?.recyclingCenterName && <p>Center: {it.recycling.recyclingCenterName}</p>}
                      {it.recycling?.notes && <p>Notes: {it.recycling.notes}</p>}
                    </div>
                  ) : (
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <label className="flex items-center gap-2 text-xs text-slate-700 md:col-span-2"><input type="checkbox" checked={input.selected} onChange={(e) => setRecyclingInputs((p) => ({ ...p, [itemId]: { ...input, selected: e.target.checked } }))} />Include this item in this save</label>
                      <div className="space-y-1"><Label htmlFor={`rec-${itemId}`}>Recyclable (kg)</Label><Input id={`rec-${itemId}`} type="number" min="0" step="0.01" value={input.recyclable} onChange={(e) => setRecyclingInputs((p) => ({ ...p, [itemId]: { ...input, recyclable: e.target.value } }))} /></div>
                      <div className="space-y-1"><Label htmlFor={`non-${itemId}`}>Non-recyclable (kg)</Label><Input id={`non-${itemId}`} type="number" min="0" step="0.01" value={input.nonRecyclable} onChange={(e) => setRecyclingInputs((p) => ({ ...p, [itemId]: { ...input, nonRecyclable: e.target.value } }))} /></div>
                      <div className="space-y-1"><Label htmlFor={`center-${itemId}`}>Recycling center (optional)</Label>
                        <select id={`center-${itemId}`} className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={input.centerId} onChange={(e) => setRecyclingInputs((p) => ({ ...p, [itemId]: { ...input, centerId: e.target.value } }))}>
                          <option value="">No center</option>
                          {centers.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                        </select>
                      </div>
                      <div className="space-y-1 md:col-span-2"><Label htmlFor={`rnote-${itemId}`}>Notes (optional)</Label><textarea id={`rnote-${itemId}`} className="min-h-[70px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm" maxLength={500} value={input.notes} onChange={(e) => setRecyclingInputs((p) => ({ ...p, [itemId]: { ...input, notes: e.target.value } }))} /></div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <Button disabled={busy} onClick={() => void run(async () => {
            const selected = doc.items.filter((it) => it.recycling?.status !== "PROCESSED" && (recyclingInputs[itemIdOf(it)]?.selected ?? true));
            if (selected.length === 0) throw new Error("Select at least one pending item to record.");
            const items = selected.map((it) => {
              const itemId = itemIdOf(it);
              const inp = recyclingInputs[itemId];
              const recyclable = Number(inp?.recyclable ?? "");
              const nonRecyclable = Number(inp?.nonRecyclable ?? "");
              if (!Number.isFinite(recyclable) || !Number.isFinite(nonRecyclable)) throw new Error("Enter recyclable and non-recyclable weights for selected items.");
              if (recyclable < 0 || nonRecyclable < 0) throw new Error("Weights cannot be negative.");
              const recH = Math.round(recyclable * 100);
              const nonH = Math.round(nonRecyclable * 100);
              const actualH = Math.round(Number(it.actualWeightKg ?? 0) * 100);
              if (Math.round(recyclable * 100) / 100 !== recyclable || Math.round(nonRecyclable * 100) / 100 !== nonRecyclable) throw new Error("Weights must have at most 2 decimal places.");
              if (recH + nonH !== actualH) throw new Error(`Recyclable + non-recyclable must equal actual weight for ${it.categoryName}.`);
              return {
                itemId,
                recyclableWeightKg: recyclable,
                nonRecyclableWeightKg: nonRecyclable,
                ...(inp?.centerId ? { recyclingCenterId: inp.centerId } : {}),
                ...(inp?.notes?.trim() ? { notes: inp.notes.trim() } : {}),
              };
            });
            const res = await apiFetch<RecyclingResponse>(`/api/operator/requests/${id}/recycling`, { method: "POST", body: { items } });
            setAllProcessedServer(res.data.allProcessed === true);
            setNotice(res.data.allProcessed ? "Recycling recorded. All items are processed and the request can be completed." : "Recycling recorded for selected item(s).");
          })}>{busy ? "Saving..." : "Save recycling record"}</Button>

          {canComplete && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-sm text-emerald-900">All recycling items are processed. You can mark this request as completed.</p>
              <div className="mt-2"><Button disabled={busy} onClick={() => setCompleteOpen(true)}>Mark completed</Button></div>
            </div>
          )}
        </CardContent></Card>
      )}

      <Card><CardHeader><CardTitle className="text-base">Status timeline</CardTitle></CardHeader><CardContent>
        {doc.statusHistory?.length ? <ol className="space-y-3">{doc.statusHistory.map((h, i) => (<li key={i} className="border-l-2 border-emerald-200 pl-3"><p className="text-sm font-medium text-slate-900">{h.status}</p><p className="text-xs text-slate-500">{fmt(h.at)}{h.byRole ? ` | ${h.byRole}` : ""}</p>{h.note && <p className="text-xs text-slate-600">{h.note}</p>}</li>))}</ol> : <p className="text-sm text-slate-600">No history yet.</p>}
      </CardContent></Card>

      <ConfirmDialog
        open={confirmFeeOpen}
        title="Confirm final fee"
        description="Confirm the server-calculated final fee and move this request to Awaiting Payment? This action is controlled by the server and cannot be undone."
        confirmLabel="Confirm fee"
        busy={busy}
        onCancel={() => setConfirmFeeOpen(false)}
        onConfirm={() => void run(async () => { await apiFetch(`/api/operator/requests/${id}/confirm-fee`, { method: "POST", body: {} }); setConfirmFeeOpen(false); setNotice("Final fee confirmed. Request is awaiting payment."); await load(); })}
      />
      <ConfirmDialog
        open={completeOpen}
        title="Mark request completed"
        description="Mark this request as completed? This is only allowed when all recycling items are processed."
        confirmLabel="Mark completed"
        busy={busy}
        onCancel={() => setCompleteOpen(false)}
        onConfirm={() => void run(async () => { await apiFetch(`/api/operator/requests/${id}/complete`, { method: "POST", body: {} }); setCompleteOpen(false); setNotice("Request marked as completed."); await load(); })}
      />
    </div>
  );
}
