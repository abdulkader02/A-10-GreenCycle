"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut, UserCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

type Role = "customer" | "operator" | "admin";

const dashboardByRole: Record<Role, string> = {
  customer: "/dashboard",
  operator: "/operator/dashboard",
  admin: "/admin/dashboard",
};

const profileByRole: Partial<Record<Role, string>> = {
  customer: "/dashboard/profile",
  operator: "/operator/profile",
  admin: "/admin/profile",
};

export function SiteNavbarUserMenu({ name, role }: { name: string; role: Role }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dashboardHref = dashboardByRole[role];
  const profileHref = profileByRole[role];

  useEffect(() => {
    function onDocMouseDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  async function handleLogout() {
    setBusy(true);
    try {
      await authClient.signOut();
      router.replace("/");
      router.refresh();
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <UserCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        <span className="max-w-[10rem] truncate">{name}</span>
        <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
      </button>

      {open ? (
        <div role="menu" aria-label="Profile menu" className="absolute left-0 z-20 mt-2 w-56 rounded-lg border border-emerald-100 bg-white p-2 shadow-lg md:left-auto md:right-0">
          <p className="px-3 py-2 text-xs text-slate-500">Signed in as <span className="font-medium text-slate-700 capitalize">{role}</span></p>
          <Link role="menuitem" href={dashboardHref} className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-emerald-50" onClick={() => setOpen(false)}>
            Dashboard
          </Link>
          {profileHref ? (
            <Link role="menuitem" href={profileHref} className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-emerald-50" onClick={() => setOpen(false)}>
              Profile
            </Link>
          ) : null}
          <button
            role="menuitem"
            type="button"
            onClick={() => void handleLogout()}
            disabled={busy}
            className="mt-1 flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {busy ? "Logging out..." : "Logout"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
