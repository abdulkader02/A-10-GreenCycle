import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBdtFromMinor } from "@/lib/format-money";
import type { PublicCategory } from "@/lib/public-api";

type Props = {
  category: PublicCategory;
  showLearnMore?: boolean;
  onLearnMore?: (category: PublicCategory) => void;
};

export function CategoryCard({ category, showLearnMore = false, onLearnMore }: Props) {
  return (
    <Card className="flex h-full flex-col overflow-hidden transition-transform duration-200 hover:-translate-y-0.5">
      <div className="h-40 bg-emerald-50 sm:h-48">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={category.imageUrl}
          alt={category.name}
          className="h-full w-full object-cover"
          loading="lazy"
        />
      </div>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">{category.name}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col text-sm text-slate-600">
        <p className="line-clamp-2">{category.description}</p>
        <p className="mt-2 font-medium text-emerald-800">{formatBdtFromMinor(category.pricePerKgMinor)} / kg</p>
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          {showLearnMore ? (
            <Button type="button" variant="outline" size="sm" onClick={() => onLearnMore?.(category)}>
              Learn more
            </Button>
          ) : null}
          <Link
            href="/dashboard/request-pickup"
            className="inline-flex h-10 items-center justify-center rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
          >
            Request Pickup
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
