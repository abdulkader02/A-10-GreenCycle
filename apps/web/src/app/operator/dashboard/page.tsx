import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth-guard";

export const metadata: Metadata = {
  title: "Operator dashboard — GreenCycle",
};

export default async function OperatorDashboardPage() {
  const session = await requireRole("operator");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Operator dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-600">Welcome, {session.user.name}.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Account ready</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          <p>
            Your operator account is active. Assigned pickups, collection recording, and fee
            confirmation will appear here as their phases are completed.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
