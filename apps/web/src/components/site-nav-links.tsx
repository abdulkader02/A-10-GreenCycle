"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavLink = { href: string; label: string };

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteNavLinks({
  links,
  variant,
}: {
  links: NavLink[];
  variant: "desktop" | "mobile";
}) {
  const pathname = usePathname();

  return (
    <>
      {links.map((l) => {
        const active = isActive(pathname, l.href);
        if (variant === "desktop") {
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "border-b-2 border-emerald-600 text-sm font-semibold text-emerald-800 transition-colors hover:text-emerald-700"
                  : "text-sm font-medium text-slate-700 transition-colors hover:text-emerald-700"
              }
            >
              {l.label}
            </Link>
          );
        }

        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "rounded-md border-b-2 border-emerald-600 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 hover:text-emerald-800"
                : "rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-emerald-50 hover:text-emerald-800"
            }
          >
            {l.label}
          </Link>
        );
      })}
    </>
  );
}
