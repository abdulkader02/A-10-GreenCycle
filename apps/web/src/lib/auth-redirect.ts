import { ROLES, type Role } from "@greencycle/shared";

export const ROLE_HOME_PATHS: Record<Role, string> = {
  customer: "/dashboard",
  operator: "/operator/dashboard",
  admin: "/admin/dashboard",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function roleHomePath(role: string | null | undefined): string {
  return isRole(role) ? ROLE_HOME_PATHS[role] : "/login";
}

/**
 * Accepts only same-origin relative paths; rejects protocol-relative URLs,
 * backslashes, and control characters to prevent open redirects.
 */
export function safeNextPath(next: string | null | undefined, fallback: string): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 512) return fallback;
  if (!next.startsWith("/") || next.startsWith("//")) return fallback;
  if (next.includes("\\") || /[\u0000-\u001f]/.test(next)) return fallback;
  return next;
}

export function completeProfileHref(nextPath: string): string {
  return `/complete-profile?next=${encodeURIComponent(nextPath)}`;
}
