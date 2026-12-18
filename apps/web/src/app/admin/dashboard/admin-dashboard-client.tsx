"use client";

import { useEffect, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatBdtFromMinor } from "@/lib/format-money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type AdminDashboardData = {
  cards: { totalCustomers: number; totalOperators: number; totalCollectionRequests: number; pendingRequests: number; scheduledPickups: number; completedRequests: number; totalWasteCollectedKg: number; totalRecycledWasteKg: number; totalRevenueMinor: number };
  monthlyCollectionRequests: Array<{ month: string; count: number }>;
  monthlyRevenue: Array<{ month: string; amountMinor: number }>;
  wasteCategoryDistribution: Array<{ categoryId: string; categoryName: string; weightKg: number; itemCount: number }>;
  recycledVsNonRecycled: { recyclableWeightKg: number; nonRecyclableWeightKg: number };
  statusDistribution: Array<{ status: string; count: number }>;
  monthlyWasteCollectionStats: Array<{ month: string; requestCount: number; actualWeightKg: number; recyclableWeightKg: number; nonRecyclableWeightKg: number }>;
  areaWiseStats: Array<{ areaId: string; areaName: string; city: string; requestCount: number; actualWeightKg: number; paidRevenueMinor: number }>;
  recyclingCenterPerformance: Array<{ recyclingCenterId: string | null; recyclingCenterName: string; processedItemCount: number; recyclableWeightKg: number; nonRecyclableWeightKg: number; totalProcessedWeightKg: number }>;
};

const COLORS = ["#059669", "#0f766e", "#2563eb", "#d97706", "#dc2626", "#7c3aed", "#0891b2", "#475569", "#65a30d"];

function Empty({ message }: { message: string }) { return <p className="text-sm text-slate-600">{message}</p>; }

export function AdminDashboardClient() {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch<{ success: true; data: AdminDashboardData }>("/api/admin/dashboard");
      setData(res.data);
    } catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to load dashboard."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  if (loading) return <div className="space-y-4">{[1,2,3,4].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-slate-100" />)}</div>;
  if (error) return <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error} <Button variant="outline" className="ml-2" onClick={() => void load()}>Retry</Button></div>;
  if (!data) return null;

  const { cards } = data;
  const statusData = data.statusDistribution.filter((s) => s.count > 0);
  const hasMonthlyReq = data.monthlyCollectionRequests.some((m) => m.count > 0);
  const hasRevenue = data.monthlyRevenue.some((m) => m.amountMinor > 0);
  const hasCategories = data.wasteCategoryDistribution.length > 0;
  const recycledTotal = data.recycledVsNonRecycled.recyclableWeightKg + data.recycledVsNonRecycled.nonRecyclableWeightKg;
  const recycledPie = [
    { name: "Recyclable", value: data.recycledVsNonRecycled.recyclableWeightKg },
    { name: "Non-recyclable", value: data.recycledVsNonRecycled.nonRecyclableWeightKg },
  ].filter((x) => x.value > 0);
  const hasWasteMonthly = data.monthlyWasteCollectionStats.some((m) => m.requestCount > 0 || m.actualWeightKg > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Admin dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">Live platform metrics from MongoDB aggregations.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Total Customers", String(cards.totalCustomers)],
          ["Total Operators", String(cards.totalOperators)],
          ["Total Collection Requests", String(cards.totalCollectionRequests)],
          ["Pending Requests", String(cards.pendingRequests)],
          ["Scheduled Pickups", String(cards.scheduledPickups)],
          ["Completed Requests", String(cards.completedRequests)],
          ["Total Waste Collected", `${cards.totalWasteCollectedKg} kg`],
          ["Total Recycled Waste", `${cards.totalRecycledWasteKg} kg`],
          ["Total Revenue (PAID, paidAt)", formatBdtFromMinor(cards.totalRevenueMinor)],
        ].map(([label, value]) => (
          <Card key={label}><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-slate-600">{label}</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold text-slate-900">{value}</p></CardContent></Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Monthly collection requests (last 12 months)</CardTitle></CardHeader>
          <CardContent>{!hasMonthlyReq ? <Empty message="No requests yet. Monthly request counts will appear here." /> : (
            <div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.monthlyCollectionRequests}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" name="Requests" fill="#059669" radius={[4,4,0,0]} /></BarChart></ResponsiveContainer></div>
          )}</CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Monthly revenue (PAID with paidAt)</CardTitle></CardHeader>
          <CardContent>{!hasRevenue ? <Empty message="No paid revenue yet. Revenue appears only for PAID payments with a valid paidAt." /> : (
            <div className="h-72"><ResponsiveContainer width="100%" height="100%"><LineChart data={data.monthlyRevenue}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" tick={{ fontSize: 11 }} /><YAxis /><Tooltip formatter={(v) => formatBdtFromMinor(typeof v === "number" ? v : 0)} /><Line type="monotone" dataKey="amountMinor" name="Revenue (BDT minor)" stroke="#0f766e" /></LineChart></ResponsiveContainer></div>
          )}</CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Waste category distribution (kg)</CardTitle></CardHeader>
          <CardContent>{!hasCategories ? <Empty message="No collected waste category data yet." /> : (
            <div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.wasteCategoryDistribution} margin={{ bottom: 24 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="categoryName" interval={0} angle={-20} textAnchor="end" height={60} tick={{ fontSize: 11 }} /><YAxis /><Tooltip /><Bar dataKey="weightKg" name="Weight (kg)" fill="#2563eb" radius={[4,4,0,0]} /></BarChart></ResponsiveContainer></div>
          )}</CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Recycled vs non-recycled (kg)</CardTitle></CardHeader>
          <CardContent>{recycledTotal === 0 ? <Empty message="No processed recycling data yet." /> : (
            <div className="h-72"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={recycledPie} dataKey="value" nameKey="name" outerRadius={100} label>{recycledPie.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /><Legend /></PieChart></ResponsiveContainer></div>
          )}</CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Request status distribution</CardTitle></CardHeader>
          <CardContent>{statusData.length === 0 ? <Empty message="No requests yet." /> : (
            <div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={statusData} margin={{ bottom: 24 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="status" interval={0} angle={-25} textAnchor="end" height={60} tick={{ fontSize: 10 }} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" name="Count" fill="#7c3aed" radius={[4,4,0,0]} /></BarChart></ResponsiveContainer></div>
          )}</CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Monthly waste collection stats (last 12 months)</CardTitle></CardHeader>
          <CardContent>{!hasWasteMonthly ? <Empty message="No collected waste stats yet." /> : (
            <div className="h-72"><ResponsiveContainer width="100%" height="100%"><LineChart data={data.monthlyWasteCollectionStats}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" tick={{ fontSize: 11 }} /><YAxis /><Tooltip /><Legend /><Line type="monotone" dataKey="actualWeightKg" name="Collected (kg)" stroke="#059669" /><Line type="monotone" dataKey="recyclableWeightKg" name="Recyclable (kg)" stroke="#2563eb" /><Line type="monotone" dataKey="nonRecyclableWeightKg" name="Non-recyclable (kg)" stroke="#d97706" /></LineChart></ResponsiveContainer></div>
          )}</CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Area-wise collection statistics</CardTitle></CardHeader>
          <CardContent>
            {data.areaWiseStats.length === 0 ? <Empty message="No area data yet." /> : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead><tr className="border-b border-slate-200 text-left text-slate-600"><th className="py-2 pr-3 font-medium">Area</th><th className="py-2 pr-3 font-medium">City</th><th className="py-2 pr-3 font-medium">Requests</th><th className="py-2 pr-3 font-medium">Collected (kg)</th><th className="py-2 font-medium">Paid revenue</th></tr></thead>
                  <tbody>{data.areaWiseStats.map((a) => (<tr key={a.areaId} className="border-b border-slate-100"><td className="py-2 pr-3">{a.areaName}</td><td className="py-2 pr-3">{a.city || "-"}</td><td className="py-2 pr-3">{a.requestCount}</td><td className="py-2 pr-3">{a.actualWeightKg}</td><td className="py-2">{formatBdtFromMinor(a.paidRevenueMinor)}</td></tr>))}</tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Recycling center performance</CardTitle></CardHeader>
          <CardContent>
            {data.recyclingCenterPerformance.length === 0 ? <Empty message="No processed recycling records yet." /> : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead><tr className="border-b border-slate-200 text-left text-slate-600"><th className="py-2 pr-3 font-medium">Center</th><th className="py-2 pr-3 font-medium">Processed items</th><th className="py-2 pr-3 font-medium">Recyclable (kg)</th><th className="py-2 pr-3 font-medium">Non-recyclable (kg)</th><th className="py-2 font-medium">Total (kg)</th></tr></thead>
                  <tbody>{data.recyclingCenterPerformance.map((c, i) => (<tr key={c.recyclingCenterId ?? `u-${i}`} className="border-b border-slate-100"><td className="py-2 pr-3">{c.recyclingCenterName}</td><td className="py-2 pr-3">{c.processedItemCount}</td><td className="py-2 pr-3">{c.recyclableWeightKg}</td><td className="py-2 pr-3">{c.nonRecyclableWeightKg}</td><td className="py-2">{c.totalProcessedWeightKg}</td></tr>))}</tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
