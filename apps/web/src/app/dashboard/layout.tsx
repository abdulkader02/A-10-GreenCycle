import { DashboardShell } from "@/components/dashboard-shell";
import { requireRole } from "@/lib/auth-guard";

export default async function CustomerDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireRole("customer");
  const phone = (session.user as { phone?: string | null }).phone;

  return (
    <DashboardShell
      roleLabel="Customer"
      user={{ name: session.user.name, email: session.user.email, phone }}
    >
      {children}
    </DashboardShell>
  );
}
