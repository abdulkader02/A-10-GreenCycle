"use client";

import { useEffect, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type DashboardData = {
  cards: { totalAssignedRequests: number; newAssignedRequests: number; scheduledPickups: number; collectedRequests: number; completedRequests: number; totalCollectedWasteKg: number };
  monthlyCollectionStats: Array<{ month: string; assignedCount: number; collectedCount: number; collectedWeightKg: number }>;
  wasteCategoryDistribution: Array<{ categoryId: string; categoryName: string; weightKg: number; itemCount: number }>;
};

export function OperatorDashboardClient() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch<{ success: true; data: DashboardData }>("/api/operator/dashboard");
      setData(res.data);
    } catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to load dashboard."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  if (loading) return <div className="space-y-4">{[1,2,3].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-slate-100" />)}</div>;
  if (error) return <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error} <Button variant="outline" className="ml-2" onClick={() => void load()}>Retry</Button></div>;
  if (!data) return null;

  const { cards } = data;
  const hasMonthly = data.monthlyCollectionStats.some((m) => m.assignedCount > 0 || m.collectedCount > 0 || m.collectedWeightKg > 0);
  const hasCategories = data.wasteCategoryDistribution.length > 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Operator dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">Your assigned pickups and collection stats.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[
          ["Total Assigned Requests", String(cards.totalAssignedRequests)],
          ["New Assigned Requests", String(cards.newAssignedRequests)],
          ["Scheduled Pickups", String(cards.scheduledPickups)],
          ["Collected Requests", String(cards.collectedRequests)],
          ["Completed Requests", String(cards.completedRequests)],
          ["Total Collected Waste", `${cards.totalCollectedWasteKg} kg`],
        ].map(([label, value]) => (
          <Card key={label}><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-slate-600">{label}</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold text-slate-900">{value}</p></CardContent></Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Monthly collection statistics (last 12 months)</CardTitle></CardHeader>
          <CardContent>
            {!hasMonthly ? <p className="text-sm text-slate-600">No collection data yet. This chart will populate when assigned requests are collected.</p> : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.monthlyCollectionStats} margin={{ left: 8, right: 8, top: 8, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="assignedCount" name="Assigned" stroke="#0f766e" />
                    <Line type="monotone" dataKey="collectedCount" name="Collected" stroke="#059669" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Waste category distribution (kg)</CardTitle></CardHeader>
          <CardContent>
            {!hasCategories ? <p className="text-sm text-slate-600">No collected waste data yet. Category distribution appears after actual weights are recorded.</p> : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.wasteCategoryDistribution} margin={{ left: 8, right: 8, top: 8, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="categoryName" interval={0} angle={-20} textAnchor="end" height={60} tick={{ fontSize: 11 }} />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="weightKg" name="Weight (kg)" fill="#059669" radius={[4,4,0,0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
