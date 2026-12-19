"use client";

import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { ActionLink } from "@/components/action-link";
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
  stripePaymentIntentId?: string;
  stripeCheckoutSessionId?: string;
  paidAt?: string;
  createdAt: string;
};
type ListResponse = { success: true; data: Payment[]; meta: { page: number; limit: number; total: number; totalPages: number } };

function fmtDate(v?: string) { if (!v) return "-"; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleString(); }

export function PaymentsClient() {
  const [items, setItems] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      setLoading(true); setError(null);
      try {
        const res = await apiFetch<ListResponse>("/api/customer/payments?page=1&limit=20");
        setItems(res.data);
      } catch (e) {
        setError(e instanceof ApiClientError ? e.message : "Failed to load payments.");
      } finally { setLoading(false); }
    })();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Payments</h1>
        <p className="mt-1 text-sm text-slate-600">Your Stripe checkout payment history (BDT).</p>
      </div>

      {error && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <Card>
        <CardHeader><CardTitle className="text-base">Payment history</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">{[1,2,3].map((i) => <div key={i} className="h-12 animate-pulse rounded-md bg-slate-100" />)}</div>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate-600">No payments yet. When a request is awaiting payment, you can pay from the request details page.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-600">
                    <th className="py-2 pr-3 font-medium">Request number</th>
                    <th className="py-2 pr-3 font-medium">Transaction ID</th>
                    <th className="py-2 pr-3 font-medium">Amount (BDT)</th>
                    <th className="py-2 pr-3 font-medium">Charged (USD)</th>
                    <th className="py-2 pr-3 font-medium">Payment method</th>
                    <th className="py-2 pr-3 font-medium">Payment date</th>
                    <th className="py-2 pr-3 font-medium">Payment status</th>
                    <th className="py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((p) => {
                    const transactionId = p.stripePaymentIntentId ?? p.stripeCheckoutSessionId ?? p._id;
                    return (
                      <tr key={p._id} className="border-b border-slate-100">
                        <td className="py-2 pr-3">{p.requestNumber}</td>
                        <td className="py-2 pr-3 break-all">{transactionId}</td>
                        <td className="py-2 pr-3">{formatBdtFromMinor(p.bdtAmountMinor)}</td>
                        <td className="py-2 pr-3">{(p.usdAmountMinor / 100).toFixed(2)} {p.currency.toUpperCase()}</td>
                        <td className="py-2 pr-3">{p.paymentMethod ?? p.gateway}</td>
                        <td className="py-2 pr-3">{fmtDate(p.paidAt ?? p.createdAt)}</td>
                        <td className="py-2 pr-3">{p.status}</td>
                        <td className="py-2">
                          <ActionLink href={`/dashboard/payments/${p._id}`} label="View" icon={Eye} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
