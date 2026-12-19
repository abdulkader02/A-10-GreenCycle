"use client";

import { useState } from "react";
import { CategoryCard } from "@/components/public/category-card";
import { CategoryDetailsModal } from "@/components/public/category-details-modal";
import type { PublicCategory } from "@/lib/public-api";

export function CategoriesClient({ categories }: { categories: PublicCategory[] }) {
  const [selected, setSelected] = useState<PublicCategory | null>(null);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((cat) => (
          <CategoryCard key={cat.id} category={cat} showLearnMore onLearnMore={setSelected} />
        ))}
      </div>
      <CategoryDetailsModal category={selected} onClose={() => setSelected(null)} />
    </>
  );
}
