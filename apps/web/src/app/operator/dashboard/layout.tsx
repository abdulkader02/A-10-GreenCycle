import { DashboardShell } from "@/components/dashboard-shell";
import { requireRole } from "@/lib/auth-guard";

export default async function OperatorDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireRole("operator");

  return (
    <DashboardShell
      roleLabel="Operator"
      user={{ name: session.user.name, email: session.user.email }}
    >
      {children}
    </DashboardShell>
  );
}
