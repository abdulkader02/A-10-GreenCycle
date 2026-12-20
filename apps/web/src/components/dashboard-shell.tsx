import Link from "next/link";
import { ArrowLeft, Leaf, Menu, Shield, Truck } from "lucide-react";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { DashboardNavLinks, type DashboardNavItem } from "@/components/dashboard-nav";

type DashboardRole = "customer" | "operator" | "admin";

interface DashboardShellProps {
  role: DashboardRole;
  user: {
    name: string;
    email: string;
    phone?: string | null;
  };
  children: React.ReactNode;
}

const NAV_ITEMS: Record<DashboardRole, DashboardNavItem[]> = {
  customer: [
    { href: "/dashboard", label: "Overview", icon: "dashboard" },
    { href: "/dashboard/request-pickup", label: "Request Pickup", icon: "request" },
    { href: "/dashboard/requests", label: "My Requests", icon: "requests" },
    { href: "/dashboard/payments", label: "Payments", icon: "payments" },
    { href: "/dashboard/notifications", label: "Notifications", icon: "notifications" },
    { href: "/dashboard/profile", label: "Profile", icon: "profile" },
  ],
  operator: [
    { href: "/operator/dashboard", label: "Overview", icon: "dashboard" },
    { href: "/operator/requests", label: "Assigned Requests", icon: "requests" },
    { href: "/operator/recycling", label: "Recycling", icon: "recycling" },
    { href: "/operator/notifications", label: "Notifications", icon: "notifications" },
    { href: "/operator/profile", label: "Profile", icon: "profile" },
  ],
  admin: [
    { href: "/admin/dashboard", label: "Overview", icon: "dashboard" },
    { href: "/admin/requests", label: "Requests", icon: "requests" },
    { href: "/admin/categories", label: "Categories", icon: "categories" },
    { href: "/admin/areas", label: "Service Areas", icon: "areas" },
    { href: "/admin/recycling-centers", label: "Recycling Centers", icon: "centers" },
    { href: "/admin/operators", label: "Operators", icon: "profile" },
    { href: "/admin/notifications", label: "Notifications", icon: "notifications" },
    { href: "/admin/profile", label: "Profile", icon: "request" },
  ],
};

const OVERVIEW_HREFS = ["/dashboard", "/operator/dashboard", "/admin/dashboard"];

function RoleIcon({ role }: { role: DashboardRole }) {
  if (role === "admin") return <Shield className="h-4 w-4" aria-hidden="true" />;
  if (role === "operator") return <Truck className="h-4 w-4" aria-hidden="true" />;
  return <Leaf className="h-4 w-4" aria-hidden="true" />;
}

const ROLE_LABEL: Record<DashboardRole, string> = {
  customer: "Customer",
  operator: "Operator",
  admin: "Admin",
};

export function DashboardShell({ role, user, children }: DashboardShellProps) {
  const items = NAV_ITEMS[role];
  const home = items[0]?.href ?? "/";

  return (
    <div className="min-h-screen bg-emerald-50/30 text-slate-900">
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:text-emerald-800 focus:shadow"
      >
        Skip to content
      </a>

      <div className="mx-auto flex min-h-screen max-w-7xl flex-col md:flex-row">
        <aside className="border-b border-emerald-100 bg-white md:w-72 md:shrink-0 md:border-b-0 md:border-r">
          <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-6 md:px-5">
            <Link href={home} className="flex items-center gap-2 text-emerald-700">
              <Leaf className="h-5 w-5" aria-hidden="true" />
              <div>
                <span className="block text-sm font-semibold uppercase tracking-wider">GreenCycle</span>
                <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                  <RoleIcon role={role} />
                  {ROLE_LABEL[role]}
                </span>
              </div>
            </Link>
            <div className="md:hidden">
              <SignOutButton />
            </div>
          </div>

          <nav aria-label={`${ROLE_LABEL[role]} navigation`} className="px-3 pb-4 sm:px-4 md:px-4">
            <details className="group rounded-lg border border-emerald-100 bg-emerald-50/40 md:hidden" open={false}>
              <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-sm font-medium text-slate-700">
                <span className="flex items-center gap-2">
                  <Menu className="h-4 w-4" aria-hidden="true" />
                  Menu
                </span>
                <span className="text-xs text-slate-500 group-open:hidden">Open</span>
                <span className="hidden text-xs text-slate-500 group-open:inline">Close</span>
              </summary>
              <DashboardNavLinks items={items} overviewHrefs={OVERVIEW_HREFS} mobile />
            </details>

            <DashboardNavLinks items={items} overviewHrefs={OVERVIEW_HREFS} />
          </nav>

          <div className="hidden border-t border-emerald-100 px-5 py-4 md:block">
            <p className="text-sm font-medium text-slate-900">{user.name}</p>
            <p className="break-all text-xs text-slate-500">{user.email}</p>
            {user.phone ? <p className="mt-1 text-xs text-slate-500">{user.phone}</p> : null}
            <div className="mt-4">
              <SignOutButton />
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="border-b border-emerald-100 bg-white/90 px-4 py-4 backdrop-blur sm:px-6 md:px-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <Link
                href="/"
                aria-label="Go back to home"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-emerald-200 bg-white text-emerald-700 transition-colors hover:bg-emerald-50 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
              <div className="min-w-0 flex-1 text-right">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{ROLE_LABEL[role]} dashboard</p>
                <p className="text-sm text-slate-600">Signed in as {user.name}</p>
                <span className="mt-2 hidden rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600 md:inline-block">{user.email}</span>
              </div>
            </div>
          </header>

          <main id="dashboard-main" className="flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-8">
            <div className="mx-auto max-w-5xl">{children}</div>
          </main>
        </div>
      </div>
    </div>
  );
}
