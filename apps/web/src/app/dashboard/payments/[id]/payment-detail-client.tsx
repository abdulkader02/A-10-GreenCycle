"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatBdtFromMinor } from "@/lib/format-money";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Payment = {
  _id: string;
  requestId: string;
  requestNumber: string;
  bdtAmountMinor: number;
  usdAmountMinor: number;
  exchangeRateBdtToUsd: number;
  currency: string;
  status: string;
  gateway: string;
  paymentMethod?: string;
  stripeCheckoutSessionId?: string;
  stripePaymentIntentId?: string;
  failureReason?: string;
  paidAt?: string;
  createdAt: string;
};
type OneResponse = { success: true; data: Payment };

function fmtDate(v?: string) { if (!v) return "-"; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleString(); }

export function PaymentDetailClient({ id }: { id: string }) {
  const [doc, setDoc] = useState<Payment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      setLoading(true); setError(null);
      try {
        const res = await apiFetch<OneResponse>(`/api/customer/payments/${id}`);
        setDoc(res.data);
      } catch (e) {
        setError(e instanceof ApiClientError ? e.message : "Failed to load payment.");
      } finally { setLoading(false); }
    })();
  }, [id]);

  if (loading) return <div className="space-y-3">{[1,2,3].map((i) => <div key={i} className="h-14 animate-pulse rounded-md bg-slate-100" />)}</div>;
  if (error) return <div className="space-y-3"><div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div><Link href="/dashboard/payments" className="text-emerald-700 underline">Back to payments</Link></div>;
  if (!doc) return null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/payments" className="text-sm text-emerald-700 underline underline-offset-2">Back to payments</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">Payment {doc.requestNumber}</h1>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">Payment details</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm text-slate-700">
          <p><span className="font-medium">Request number:</span> <Link className="text-emerald-700 underline" href={`/dashboard/requests/${doc.requestId}`}>{doc.requestNumber}</Link></p>
          <p className="break-all"><span className="font-medium">Transaction ID:</span> {doc.stripePaymentIntentId ?? doc.stripeCheckoutSessionId ?? doc._id}</p>
          <p><span className="font-medium">Amount (BDT):</span> {formatBdtFromMinor(doc.bdtAmountMinor)}</p>
          <p><span className="font-medium">Exchange rate:</span> 1 BDT = {doc.exchangeRateBdtToUsd} USD (saved at checkout)</p>
          <p><span className="font-medium">Charged (USD):</span> {(doc.usdAmountMinor / 100).toFixed(2)} USD ({doc.usdAmountMinor} cents)</p>
          <p><span className="font-medium">Payment method:</span> {doc.paymentMethod ?? doc.gateway}</p>
          <p><span className="font-medium">Payment date:</span> {fmtDate(doc.paidAt ?? doc.createdAt)}</p>
          <p><span className="font-medium">Payment status:</span> {doc.status}</p>
          <p><span className="font-medium">Gateway:</span> {doc.gateway}</p>
          {doc.failureReason && <p><span className="font-medium">Failure reason:</span> {doc.failureReason}</p>}
          {doc.stripeCheckoutSessionId && <p className="break-all"><span className="font-medium">Checkout session ID:</span> {doc.stripeCheckoutSessionId}</p>}
          {doc.stripePaymentIntentId && <p className="break-all"><span className="font-medium">Stripe payment intent ID:</span> {doc.stripePaymentIntentId}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
