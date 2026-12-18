import { requireRole } from "@/lib/auth-guard";
import { OperatorDashboardClient } from "./operator-dashboard-client";

export default async function OperatorDashboardPage() {
  const session = await requireRole("operator");
  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-600">Welcome, {session.user.name}.</p>
      <OperatorDashboardClient />
    </div>
  );
}
