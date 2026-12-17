import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth-guard";

export const metadata: Metadata = {
  title: "Admin dashboard — GreenCycle",
};

export default async function AdminDashboardPage() {
  const session = await requireRole("admin");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Admin dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">Welcome, {session.user.name}.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Account ready</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          <p>
            Your administrator account is active. Catalogue management, operators, request
            approvals, and analytics will appear here as their phases are completed.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
