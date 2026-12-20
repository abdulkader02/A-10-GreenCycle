import "server-only";
import type { Role } from "@greencycle/shared";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { isRole, ROLE_HOME_PATHS } from "./auth-redirect";
import { withMongoRetry } from "./auth-runtime";

export async function getServerSession() {
  return withMongoRetry(async () => getAuth().api.getSession({ headers: await headers() }));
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
    redirect("/access-denied");
  }

  return session;
}
