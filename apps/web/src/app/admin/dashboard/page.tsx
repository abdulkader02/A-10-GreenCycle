import { requireRole } from "@/lib/auth-guard";
import { AdminDashboardClient } from "./admin-dashboard-client";

export default async function AdminDashboardPage() {
  const session = await requireRole("admin");
  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-600">Welcome, {session.user.name}.</p>
      <AdminDashboardClient />
    </div>
  );
}
