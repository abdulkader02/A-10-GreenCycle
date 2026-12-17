import { DashboardShell } from "@/components/dashboard-shell";
import { requireRole } from "@/lib/auth-guard";

export default async function AdminDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireRole("admin");

  return (
    <DashboardShell
      roleLabel="Admin"
      user={{ name: session.user.name, email: session.user.email }}
    >
      {children}
    </DashboardShell>
  );
}
