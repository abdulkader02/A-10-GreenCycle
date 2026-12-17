import "server-only";
import type { Role } from "@greencycle/shared";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { isRole, ROLE_HOME_PATHS, roleHomePath } from "./auth-redirect";

export async function getServerSession() {
  return auth.api.getSession({ headers: await headers() });
}

/**
 * Authoritative UX guard for role dashboard layouts. Express still verifies the JWT
 * and DB role on every API call; this only decides which page to render/redirect.
 */
export async function requireRole(role: Role) {
  const session = await getServerSession();
  if (!session) {
    redirect(`/login?next=${encodeURIComponent(ROLE_HOME_PATHS[role])}`);
  }

  const actualRole = session.user.role;
  if (!isRole(actualRole)) {
    redirect("/login");
  }
  if (actualRole !== role) {
    redirect(roleHomePath(actualRole));
  }

  return session;
}
