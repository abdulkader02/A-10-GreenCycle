"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ClipboardList, LayoutDashboard, MapPinned, PlusCircle, Recycle, Shapes, UserCircle2 } from "lucide-react";
import { NotificationBadge } from "@/components/notification-badge";

type NavIconName = "dashboard" | "profile" | "categories" | "areas" | "centers" | "request" | "requests" | "notifications" | "payments" | "recycling";

export type DashboardNavItem = {
  href: string;
  label: string;
  icon: NavIconName;
};

function isActive(pathname: string, href: string, overviewHrefs: string[]) {
  if (overviewHrefs.includes(href)) return pathname === href;
  return pathname === href || pathname.startsWith(href + "/");
}

function NavIcon({ name }: { name: NavIconName }) {
  if (name === "profile") return <UserCircle2 className="h-4 w-4" aria-hidden="true" />;
  if (name === "categories") return <Shapes className="h-4 w-4" aria-hidden="true" />;
  if (name === "areas") return <MapPinned className="h-4 w-4" aria-hidden="true" />;
  if (name === "centers") return <Recycle className="h-4 w-4" aria-hidden="true" />;
  if (name === "request") return <PlusCircle className="h-4 w-4" aria-hidden="true" />;
  if (name === "requests") return <ClipboardList className="h-4 w-4" aria-hidden="true" />;
  if (name === "notifications") return <Bell className="h-4 w-4" aria-hidden="true" />;
  if (name === "payments") return <span className="inline-flex h-4 w-4 items-center justify-center text-[11px] font-bold" aria-hidden="true">৳</span>;
  if (name === "recycling") return <Recycle className="h-4 w-4" aria-hidden="true" />;
  return <LayoutDashboard className="h-4 w-4" aria-hidden="true" />;
}

export function DashboardNavLinks({
  items,
  overviewHrefs,
  mobile = false,
}: {
  items: DashboardNavItem[];
  overviewHrefs: string[];
  mobile?: boolean;
}) {
  const pathname = usePathname() || "";

  return (
    <div className={mobile ? "space-y-1 border-t border-emerald-100 px-2 py-2" : "hidden space-y-1 md:block"}>
      {!mobile ? <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Workspace</p> : null}
      {items.map((item) => {
        const active = isActive(pathname, item.href, overviewHrefs);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors " +
              (active
                ? "bg-emerald-100 text-emerald-900"
                : "text-slate-700 hover:bg-emerald-50 hover:text-emerald-800")
            }
          >
            <NavIcon name={item.icon} />
            <span className="flex-1">{item.label}</span>
            {item.icon === "notifications" ? <NotificationBadge /> : null}
          </Link>
        );
      })}
    </div>
  );
}
