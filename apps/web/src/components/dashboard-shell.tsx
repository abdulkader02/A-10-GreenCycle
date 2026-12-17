import { Leaf } from "lucide-react";
import { SignOutButton } from "@/features/auth/components/sign-out-button";

interface DashboardShellProps {
  roleLabel: string;
  user: {
    name: string;
    email: string;
    phone?: string | null;
  };
  children: React.ReactNode;
}

export function DashboardShell({ roleLabel, user, children }: DashboardShellProps) {
  return (
    <div className="min-h-screen bg-emerald-50/30">
      <header className="border-b border-emerald-100 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2 text-emerald-700">
            <Leaf className="h-5 w-5" aria-hidden="true" />
            <span className="text-sm font-semibold uppercase tracking-wider">GreenCycle</span>
            <span className="ml-2 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
              {roleLabel}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-sm font-medium text-slate-900">{user.name}</p>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
