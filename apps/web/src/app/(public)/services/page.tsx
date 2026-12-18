import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Recycle, Scale, Truck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBdtFromMinor } from "@/lib/format-money";
import { getPublicCategories } from "@/lib/public-api";

export const metadata: Metadata = {
  title: "Services | GreenCycle",
  description: "Waste pickup and recycling coordination services from GreenCycle.",
};

const SERVICES = [
  { title: "Scheduled Pickup", description: "Submit a pickup request with your waste categories, address, and preferred time slot.", icon: CalendarClock },
  { title: "Collection by Operators", description: "Assigned operators collect waste and record actual weights for transparent pricing.", icon: Truck },
  { title: "Weight-Based Pricing", description: "Prices are based on category rates per kilogram, with final fees calculated from actual collected weight.", icon: Scale },
  { title: "Sorting & Recycling", description: "Collected items are sorted into recyclable and non-recyclable outcomes for responsible handling.", icon: Recycle },
];

export default async function ServicesPage() {
  const result = await getPublicCategories();

  return (
    <main>
      <section className="border-b border-emerald-100 bg-emerald-50/40">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Services</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Collection and recycling, made clear</h1>
          <p className="mt-3 max-w-2xl text-slate-600">GreenCycle connects customers, operators, and admins in one workflow for waste pickup and recycling tracking.</p>
          <div className="mt-6">
            <Link href="/dashboard/request-pickup" className="inline-flex h-10 items-center justify-center rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2">
              Request Pickup
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <h2 className="text-2xl font-bold text-slate-900">What we offer</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map((s) => {
            const Icon = s.icon;
            return (
              <Card key={s.title} className="transition-shadow duration-200 hover:shadow-md">
                <CardContent className="p-5">
                  <Icon className="h-6 w-6 text-emerald-600" aria-hidden="true" />
                  <h3 className="mt-3 font-semibold text-slate-900">{s.title}</h3>
                  <p className="mt-2 text-sm text-slate-600">{s.description}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="border-y border-emerald-100 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Categories we handle</h2>
              <p className="mt-2 text-slate-600">Live active categories from the GreenCycle catalog.</p>
            </div>
            <Link href="/waste-categories" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">View all categories â†’</Link>
          </div>
          <div className="mt-8">
            {!result.ok ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700" role="alert">{result.error}</div>
            ) : result.categories.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-600">No active categories are available right now.</div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {result.categories.map((cat) => (
                  <Card key={cat.id}>
                    <CardHeader className="pb-2"><CardTitle className="text-base">{cat.name}</CardTitle></CardHeader>
                    <CardContent className="text-sm text-slate-600">
                      <p className="line-clamp-2">{cat.description}</p>
                      <p className="mt-2 font-medium text-emerald-800">{formatBdtFromMinor(cat.pricePerKgMinor)} / kg</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-6 sm:p-8">
          <h2 className="text-2xl font-bold text-slate-900">Recycling education</h2>
          <p className="mt-3 max-w-3xl text-slate-600">Good recycling starts before pickup. Separating materials, keeping recyclables clean and dry, and following category guidance helps operators sort waste accurately and improves recycling outcomes.</p>
          <ul className="mt-4 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
            <li>â€¢ Separate waste by category when possible.</li>
            <li>â€¢ Keep paper and cardboard dry.</li>
            <li>â€¢ Rinse containers when safe to do so.</li>
            <li>â€¢ Check accepted examples before requesting pickup.</li>
          </ul>
        </div>
      </section>
    </main>
  );
}

