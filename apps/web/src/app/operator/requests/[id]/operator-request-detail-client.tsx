"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TIME_SLOT_LABELS, TIME_SLOTS, UPLOAD_PURPOSES, type TimeSlot } from "@greencycle/shared";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatBdtFromMinor } from "@/lib/format-money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Item = { _id?: string; id?: string; categoryName: string; estimatedWeightKg: number; estimatedFeeMinor: number; unitPricePerKgMinor: number; actualWeightKg?: number; actualFeeMinor?: number; description?: string };
type History = { status: string; at: string; byRole?: string; note?: string };
type Doc = { _id?: string; id?: string; requestNumber: string; status: string; paymentStatus: string; estimatedWeightKg: number; estimatedFeeMinor: number; actualWeightKg?: number; finalFeeMinor?: number; customer?: { name?: string; email?: string; phone?: string }; pickup: { areaName?: string; city?: string; address: string; preferredDate: string; preferredTimeSlot: TimeSlot; instructions?: string }; schedule?: { date?: string; timeSlot?: TimeSlot }; collection?: { collectedAt?: string; notes?: string; proofImageUrl?: string }; items: Item[]; statusHistory: History[]; createdAt: string };
type One = { success: true; data: Doc };
type UploadResponse = { success: true; data: { url: string } };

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

  // schedule
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleSlot, setScheduleSlot] = useState<TimeSlot | "">("");

  // collection
  const [collectedAt, setCollectedAt] = useState("");
  const [notes, setNotes] = useState("");
  const [proofImageUrl, setProofImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [weights, setWeights] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch<One>(`/api/operator/requests/${id}`);
      setDoc(res.data);
      const init: Record<string, string> = {};
      for (const it of res.data.items ?? []) init[itemIdOf(it)] = it.actualWeightKg != null ? String(it.actualWeightKg) : "";
      setWeights(init);
    } catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to load request."); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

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

  if (loading) return <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="h-16 animate-pulse rounded bg-slate-100" />)}</div>;
  if (error && !doc) return <div className="space-y-3"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div><Link href="/operator/requests" className="text-emerald-700 underline">Back</Link></div>;
  if (!doc) return null;

  const canSchedule = doc.status === "APPROVED" || doc.status === "SCHEDULED";
  const canCollect = doc.status === "SCHEDULED";
  const canConfirmFee = doc.status === "COLLECTED";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/operator/requests" className="text-sm text-emerald-700 underline underline-offset-2">← Back to assigned requests</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{doc.requestNumber}</h1>
        <p className="mt-1 text-sm text-slate-600">Status: <span className="font-medium">{doc.status}</span> • Payment: {doc.paymentStatus}</p>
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
            </div>
          ))}
          <div className="flex justify-between gap-3 pt-1 font-semibold"><span>Estimated total</span><span>{formatBdtFromMinor(doc.estimatedFeeMinor)}</span></div>
          {doc.finalFeeMinor != null && <div className="flex justify-between gap-3 pt-1 font-semibold text-emerald-800"><span>Final fee (server)</span><span>{formatBdtFromMinor(doc.finalFeeMinor)}</span></div>}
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
          <Button disabled={busy} onClick={() => void run(async () => { await apiFetch(`/api/operator/requests/${id}/confirm-fee`, { method: "POST", body: {} }); setNotice("Final fee confirmed. Request is now awaiting payment."); })}>{busy ? "Confirming..." : "Confirm final fee"}</Button>
        </CardContent></Card>
      )}

      <Card><CardHeader><CardTitle className="text-base">Status timeline</CardTitle></CardHeader><CardContent>
        {doc.statusHistory?.length ? <ol className="space-y-3">{doc.statusHistory.map((h, i) => (<li key={i} className="border-l-2 border-emerald-200 pl-3"><p className="text-sm font-medium text-slate-900">{h.status}</p><p className="text-xs text-slate-500">{fmt(h.at)}{h.byRole ? ` • ${h.byRole}` : ""}</p>{h.note && <p className="text-xs text-slate-600">{h.note}</p>}</li>))}</ol> : <p className="text-sm text-slate-600">No history yet.</p>}
      </CardContent></Card>
    </div>
  );
}
