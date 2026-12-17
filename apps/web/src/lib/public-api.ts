import "server-only";
import { getWebEnv } from "./env";

export type PublicCategory = {
  id: string;
  name: string;
  description: string;
  acceptedExamples: string[];
  imageUrl: string;
  pricePerKgMinor: number | null;
  currency?: string;
};

export type CategoriesResult =
  | { ok: true; categories: PublicCategory[] }
  | { ok: false; error: string };

export async function getPublicCategories(): Promise<CategoriesResult> {
  try {
    const base = getWebEnv().NEXT_PUBLIC_API_URL.replace(/\/+$/, "");
    const res = await fetch(`${base}/api/categories`, { cache: "no-store" });
    if (!res.ok) {
      return { ok: false, error: "Could not load categories right now. Please try again later." };
    }
    const payload = (await res.json()) as { success?: boolean; data?: PublicCategory[] };
    if (!payload?.success || !Array.isArray(payload.data)) {
      return { ok: false, error: "Could not load categories right now. Please try again later." };
    }
    return { ok: true, categories: payload.data };
  } catch {
    return { ok: false, error: "Categories are unavailable because the server could not be reached." };
  }
}
