import type { Metadata } from "next";
import { getPublicCategories } from "@/lib/public-api";
import { CategoriesClient } from "./categories-client";
import { CategoriesRetry } from "./categories-retry";

export const metadata: Metadata = {
  title: "Waste Categories | GreenCycle",
  description: "Browse active waste categories, accepted examples, and collection prices.",
};

export default async function WasteCategoriesPage() {
  const result = await getPublicCategories();

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Waste categories</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">What we collect</h1>
        <p className="mt-3 text-slate-600">Active categories are loaded live from the GreenCycle system. Select a category to see details and accepted examples.</p>
      </div>

      <div className="mt-8">
        {!result.ok ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700 space-y-3" role="alert">
            <p>{result.error}</p>
            <CategoriesRetry />
          </div>
        ) : result.categories.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 px-4 py-10 text-center text-sm text-slate-600">
            No active categories are available right now. Please check back later.
          </div>
        ) : (
          <CategoriesClient categories={result.categories} />
        )}
      </div>
    </main>
  );
}
