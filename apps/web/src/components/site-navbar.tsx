import Link from "next/link";
import { Leaf, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getServerSession } from "@/lib/auth-guard";
import { isRole } from "@/lib/auth-redirect";
import { SiteNavbarUserMenu } from "./site-navbar-user-menu";

const links = [
  { href: "/", label: "Home" },
  { href: "/waste-categories", label: "Waste Categories" },
  { href: "/services", label: "Services" },
  { href: "/chat", label: "Assistant" },
  { href: "/about", label: "About" },
];

export async function SiteNavbar() {
  const session = await getServerSession();
  const role = session && isRole(session.user.role) ? session.user.role : null;
  const name = session?.user?.name?.trim() || "Account";

  return (
    <header className="sticky top-0 z-40 border-b border-emerald-100 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-emerald-700">
          <Leaf className="h-6 w-6" aria-hidden="true" />
          <span className="text-base font-semibold tracking-wide">GreenCycle</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="text-sm font-medium text-slate-700 transition-colors hover:text-emerald-700">
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {role ? (
            <SiteNavbarUserMenu name={name} role={role} />
          ) : (
            <>
              <Link href="/login"><Button variant="ghost" size="sm">Login</Button></Link>
              <Link href="/register"><Button size="sm">Register</Button></Link>
            </>
          )}
        </div>

        <details className="relative md:hidden">
          <summary className="list-none rounded-md border border-emerald-200 p-2 text-slate-700 hover:bg-emerald-50 [&::-webkit-details-marker]:hidden" aria-label="Open menu">
            <Menu className="h-5 w-5" aria-hidden="true" />
          </summary>
          <div className="absolute right-0 mt-2 w-64 rounded-lg border border-emerald-100 bg-white p-3 shadow-lg">
            <nav aria-label="Mobile" className="flex flex-col gap-1">
              {links.map((l) => (
                <Link key={l.href} href={l.href} className="rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-emerald-50 hover:text-emerald-800">
                  {l.label}
                </Link>
              ))}
              <div className="mt-2 border-t border-slate-100 pt-3">
                {role ? (
                  <SiteNavbarUserMenu name={name} role={role} />
                ) : (
                  <div className="flex flex-col gap-2">
                    <Link href="/login" className="rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-emerald-50">Login</Link>
                    <Link href="/register" className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800">Register</Link>
                  </div>
                )}
              </div>
            </nav>
          </div>
        </details>
      </div>
    </header>
  );
}
