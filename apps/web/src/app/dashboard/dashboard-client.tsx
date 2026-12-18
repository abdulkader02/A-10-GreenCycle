"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatBdtFromMinor } from "@/lib/format-money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type StatusOverview = { status: string; count: number };
type Recent = { _id: string; requestNumber: string; status: string; paymentStatus: string; estimatedFeeMinor: number; finalFeeMinor?: number; createdAt: string; pickup?: { preferredDate?: string; areaName?: string } };
type DashboardData = {
  cards: { totalRequests: number; pendingRequests: number; scheduledPickups: number; completedCollections: number; totalWasteCollectedKg: number; totalAmountPaidMinor: number };
  recentRequests: Recent[];
  statusOverview: StatusOverview[];
};

function fmtDate(v?: string) { if (!v) return "-"; const d = new Date(v); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(); }

export function CustomerDashboardClient() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch<{ success: true; data: DashboardData }>("/api/customer/dashboard");
      setData(res.data);
    } catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to load dashboard."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  if (loading) return <div className="space-y-4">{[1,2,3].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-slate-100" />)}</div>;
  if (error) return <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error} <Button variant="outline" className="ml-2" onClick={() => void load()}>Retry</Button></div>;
  if (!data) return null;

  const { cards } = data;
  const hasStatusData = data.statusOverview.some((s) => s.count > 0);
  const statusChart = data.statusOverview.filter((s) => s.count > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Customer dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">Your pickup requests and payment summary.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[
          ["Total Requests", String(cards.totalRequests)],
          ["Pending Requests", String(cards.pendingRequests)],
          ["Scheduled Pickups", String(cards.scheduledPickups)],
          ["Completed Collections", String(cards.completedCollections)],
          ["Total Waste Collected", `${cards.totalWasteCollectedKg} kg`],
          ["Total Amount Paid", formatBdtFromMinor(cards.totalAmountPaidMinor)],
        ].map(([label, value]) => (
          <Card key={label}><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-slate-600">{label}</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold text-slate-900">{value}</p></CardContent></Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Request status overview</CardTitle></CardHeader>
          <CardContent>
            {!hasStatusData ? (
              <p className="text-sm text-slate-600">No requests yet. Your status chart will appear after you create a pickup request.</p>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={statusChart} margin={{ left: 8, right: 8, top: 8, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="status" interval={0} angle={-25} textAnchor="end" height={60} tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#059669" radius={[4,4,0,0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Recent requests</CardTitle></CardHeader>
          <CardContent>
            {data.recentRequests.length === 0 ? (
              <p className="text-sm text-slate-600">No requests yet. <Link className="text-emerald-700 underline underline-offset-2" href="/dashboard/request-pickup">Request a pickup</Link>.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead><tr className="border-b border-slate-200 text-left text-slate-600"><th className="py-2 pr-3 font-medium">Request</th><th className="py-2 pr-3 font-medium">Status</th><th className="py-2 pr-3 font-medium">Payment</th><th className="py-2 font-medium">Date</th></tr></thead>
                  <tbody>
                    {data.recentRequests.map((r) => (
                      <tr key={r._id} className="border-b border-slate-100">
                        <td className="py-2 pr-3"><Link className="text-emerald-700 underline underline-offset-2" href={`/dashboard/requests/${r._id}`}>{r.requestNumber}</Link></td>
                        <td className="py-2 pr-3">{r.status}</td>
                        <td className="py-2 pr-3">{r.paymentStatus}</td>
                        <td className="py-2">{fmtDate(r.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
