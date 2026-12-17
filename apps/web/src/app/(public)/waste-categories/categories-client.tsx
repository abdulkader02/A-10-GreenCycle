"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CategoryDetailsModal } from "@/components/public/category-details-modal";
import { formatBdtFromMinor } from "@/lib/format-money";
import type { PublicCategory } from "@/lib/public-api";

export function CategoriesClient({ categories }: { categories: PublicCategory[] }) {
  const [selected, setSelected] = useState<PublicCategory | null>(null);

  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((cat) => (
          <Card key={cat.id} className="overflow-hidden transition-transform duration-200 hover:-translate-y-0.5">
            <div className="aspect-[4/3] bg-emerald-50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cat.imageUrl} alt={cat.name} className="h-full w-full object-cover" loading="lazy" />
            </div>
            <CardHeader className="pb-2">
              <CardTitle className="text-lg">{cat.name}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-600">
              <p className="line-clamp-3">{cat.description}</p>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Accepted examples</p>
                <p className="mt-1 text-sm text-slate-700">{cat.acceptedExamples?.length ? cat.acceptedExamples.join(", ") : "No examples listed."}</p>
              </div>
              <p className="font-medium text-emerald-800">{formatBdtFromMinor(cat.pricePerKgMinor)} / kg</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="button" variant="outline" size="sm" onClick={() => setSelected(cat)}>Learn more</Button>
                <Button type="button" size="sm" disabled aria-disabled="true" title="Coming soon in Stage 7">Request Pickup (Coming soon)</Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <CategoryDetailsModal category={selected} onClose={() => setSelected(null)} />
    </>
  );
}
