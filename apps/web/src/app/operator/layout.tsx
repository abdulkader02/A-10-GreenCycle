import { DashboardShell } from "@/components/dashboard-shell";
import { requireRole } from "@/lib/auth-guard";

export default async function OperatorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireRole("operator");

  return (
    <DashboardShell
      role="operator"
      user={{ name: session.user.name, email: session.user.email }}
    >
      {children}
    </DashboardShell>
  );
}
