import "server-only";
import { headers } from "next/headers";
import { getWebEnv } from "./env";
import { getAuth } from "./auth";
import { withMongoRetry } from "./auth-runtime";

export async function adminApiFetch<T>(path: string): Promise<T> {
  const base = getWebEnv().NEXT_PUBLIC_API_URL.replace(/\/+$/, "");
  const tokenResult = await withMongoRetry(async () => getAuth().api.getToken({ headers: await headers() }));
  const token = (tokenResult as { token?: string } | null)?.token;
  if (!token) throw new Error("Missing admin token");

  const res = await fetch(`${base}${path.startsWith("/") ? path : `/${path}`}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const payload = (await res.json().catch(() => null)) as { success?: boolean; data?: T; error?: { message?: string } } | null;
  if (!res.ok || !payload?.success) {
    throw new Error(payload?.error?.message || "Request failed");
  }
  return payload.data as T;
}
