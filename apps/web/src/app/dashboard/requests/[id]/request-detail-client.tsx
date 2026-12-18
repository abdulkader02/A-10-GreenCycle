"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { TIME_SLOT_LABELS, type TimeSlot } from "@greencycle/shared";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { getCheckoutErrorMessage } from "@/lib/payment-errors";
import { formatBdtFromMinor } from "@/lib/format-money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Recycling = { status?: string; recyclableWeightKg?: number; nonRecyclableWeightKg?: number; recyclingCenterName?: string; notes?: string };
type Item = { categoryName: string; estimatedWeightKg: number; estimatedFeeMinor: number; unitPricePerKgMinor: number; actualWeightKg?: number; actualFeeMinor?: number; description?: string; wasteImageUrl?: string; recycling?: Recycling };
type History = { status: string; at: string; byRole?: string; note?: string };
type PaymentQuote = { bdtAmountMinor: number; rate: number; usdAmountMinor: number; currency: "usd" };
type RequestDoc = {
  _id?: string; id?: string; requestNumber: string; status: string; paymentStatus: string;
  estimatedWeightKg: number; estimatedFeeMinor: number; finalFeeMinor?: number | null; currency: string;
  pickup: { areaName: string; city?: string; address: string; preferredDate: string; preferredTimeSlot: TimeSlot; instructions?: string };
  items: Item[]; statusHistory: History[]; createdAt: string;
  paymentQuote?: PaymentQuote | null;
  recyclingTotals?: { recyclableWeightKg?: number; nonRecyclableWeightKg?: number };
};
type OneResponse = { success: true; data: RequestDoc };
type CheckoutResponse = { success: true; data: { checkoutUrl: string; sessionId: string; reused: boolean } };
type VerifyResponse = { success: true; data: { requestId: string; requestStatus: string; paymentStatus: string } };

function fmtDate(v: string) { const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleString(); }
function fmtDateOnly(v: string) { const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(); }
const CANCELLABLE = new Set(["REQUESTED", "APPROVED", "SCHEDULED"]);

export function RequestDetailClient({ id }: { id: string }) {
  const searchParams = useSearchParams();
  const created = searchParams.get("created") === "1";
  const paymentReturn = searchParams.get("payment");
  const sessionId = searchParams.get("session_id");
  const [doc, setDoc] = useState<RequestDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(created ? "Request submitted. The saved estimate below was calculated by the server." : null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [showPayConfirm, setShowPayConfirm] = useState(false);
  const [reason, setReason] = useState("");
  const [payBusy, setPayBusy] = useState(false);
  const verifiedRef = useRef(false);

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

  useEffect(() => {
    if (!sessionId || verifiedRef.current) return;
    if (paymentReturn !== "success" && paymentReturn !== "cancelled") return;
    verifiedRef.current = true;
    void (async () => {
      try {
        const res = await apiFetch<VerifyResponse>("/api/payments/verify", { method: "POST", body: { sessionId } });
        if (res.data.paymentStatus === "PAID") setNotice("Payment verified. Your request is now paid.");
        else if (paymentReturn === "cancelled") setNotice("Checkout was cancelled. You can try again when ready.");
        else setNotice("Payment is not confirmed yet. If you completed checkout, refresh in a moment.");
        await load();
      } catch (e) {
        setError(e instanceof ApiClientError ? e.message : "Failed to verify payment.");
      }
    })();
  }, [sessionId, paymentReturn, load]);

  async function doPay() {
    if (!doc) return;
    setPayBusy(true); setError(null);
    try {
      const res = await apiFetch<CheckoutResponse>("/api/payments/checkout", { method: "POST", body: { requestId: id } });
      window.location.href = res.data.checkoutUrl;
    } catch (e) {
      if (e instanceof ApiClientError) {
        setError(getCheckoutErrorMessage(e.code, e.message));
      } else {
        setError("Failed to start checkout.");
      }
      setPayBusy(false);
    }
  }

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
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{doc.status}</span>
          {CANCELLABLE.has(doc.status) && <Button variant="outline" onClick={() => setShowCancel(true)}>Cancel request</Button>}
        </div>
      </div>

      {notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {doc.status === "AWAITING_PAYMENT" && doc.paymentStatus !== "PAID" && doc.paymentQuote && (
        <Card className="border-emerald-200">
          <CardHeader><CardTitle className="text-base">Payment (USD charge)</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm text-slate-700">
            <p><span className="font-medium">Amount (BDT):</span> {formatBdtFromMinor(doc.paymentQuote.bdtAmountMinor)}</p>
            <p><span className="font-medium">Exchange rate:</span> 1 BDT = {doc.paymentQuote.rate} USD (fixed config)</p>
            <p><span className="font-medium">You will be charged:</span> {(doc.paymentQuote.usdAmountMinor / 100).toFixed(2)} USD ({doc.paymentQuote.usdAmountMinor} cents)</p>
            <p className="text-xs text-slate-500">Card charge is processed in USD by Stripe. The BDT amount and rate are shown before payment.</p>
            {doc.paymentQuote.usdAmountMinor < 50 ? (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                This pickup fee is too small to pay by card yet. Please contact support.
              </p>
            ) : (
              <Button onClick={() => setShowPayConfirm(true)} disabled={payBusy} className="bg-emerald-700 text-white hover:bg-emerald-800">
                {payBusy ? "Redirecting..." : "Pay now"}
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={!!showPayConfirm && !!doc?.paymentQuote && (doc.paymentQuote.usdAmountMinor ?? 0) >= 50}
        title="Confirm payment"
        description="Review the amount before continuing to Stripe. You will be redirected to Stripe Checkout."
        confirmLabel="Continue to Stripe"
        cancelLabel="Back"
        busy={payBusy}
        onCancel={() => setShowPayConfirm(false)}
        onConfirm={() => void doPay()}
      >
        {doc?.paymentQuote ? (
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 space-y-1">
            <p><span className="font-medium">Amount (BDT):</span> {formatBdtFromMinor(doc.paymentQuote.bdtAmountMinor)}</p>
            <p><span className="font-medium">You will be charged:</span> {(doc.paymentQuote.usdAmountMinor / 100).toFixed(2)} USD ({doc.paymentQuote.usdAmountMinor} cents)</p>
          </div>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={showCancel}
        title="Cancel request"
        description="Are you sure you want to cancel this request? This cannot be undone."
        confirmLabel="Confirm cancel"
        cancelLabel="Keep request"
        confirmVariant="destructive"
        busy={cancelBusy}
        onCancel={() => setShowCancel(false)}
        onConfirm={() => void doCancel()}
      >
        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-700">Reason (optional)</span>
          <textarea className="min-h-[80px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        </label>
      </ConfirmDialog>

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
                <span>{it.categoryName} - {it.estimatedWeightKg} kg @ {formatBdtFromMinor(it.unitPricePerKgMinor)}/kg</span>
                <span className="font-medium">{formatBdtFromMinor(it.estimatedFeeMinor)}</span>
              </div>
            ))}
            <div className="flex justify-between gap-3 pt-1 font-semibold">
              <span>Total ({doc.estimatedWeightKg} kg)</span>
              <span>{formatBdtFromMinor(doc.estimatedFeeMinor)}</span>
            </div>
            {typeof doc.finalFeeMinor === "number" && (
              <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-semibold text-emerald-800">
                <span>Confirmed final fee</span>
                <span>{formatBdtFromMinor(doc.finalFeeMinor)}</span>
              </div>
            )}
            <p className="text-xs text-slate-500">Estimate is saved by the server (BDT). Final fee is confirmed after collection.</p>
            <p className="text-xs text-slate-500"><Link className="text-emerald-700 underline" href="/dashboard/payments">View payment history</Link></p>
          </CardContent>
        </Card>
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
                  {it.recycling?.status === "PROCESSED" && (
                    <p className="text-xs text-slate-500">Recyclable: {it.recycling.recyclableWeightKg ?? 0} kg | Non-recyclable: {it.recycling.nonRecyclableWeightKg ?? 0} kg{it.recycling.recyclingCenterName ? ` | Center: ${it.recycling.recyclingCenterName}` : ""}</p>
                  )}
                  {it.recycling?.notes && <p className="text-xs text-slate-500">Notes: {it.recycling.notes}</p>}
                </div>
              ))}
              <p className="pt-1 text-xs text-slate-600">Totals: recyclable {doc.recyclingTotals?.recyclableWeightKg ?? 0} kg, non-recyclable {doc.recyclingTotals?.nonRecyclableWeightKg ?? 0} kg.</p>
            </>
          ) : (
            <p className="text-slate-600">No recycling record yet.</p>
          )}
        </CardContent>
      </Card>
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
