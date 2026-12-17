import Link from "next/link";
import { ArrowRight, CheckCircle2, Leaf, Recycle, ShieldCheck, Truck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBdtFromMinor } from "@/lib/format-money";
import { getPublicCategories } from "@/lib/public-api";

const HOW_IT_WORKS = [
  { title: "Submit request", description: "Choose waste categories, add pickup details, and submit your collection request.", icon: Leaf },
  { title: "Admin approves", description: "An admin reviews the request and approves it for collection.", icon: ShieldCheck },
  { title: "Operator collects", description: "An assigned operator visits and collects the waste at the scheduled time.", icon: Truck },
  { title: "Customer pays", description: "After collection is confirmed, you review the final fee and complete payment.", icon: Wallet },
  { title: "Sorted & recycled", description: "Collected items are sorted so recyclable materials can be processed responsibly.", icon: Recycle },
];

const WHY_CHOOSE_US = [
  { title: "Simple scheduling", description: "Request pickup with clear steps and track progress from one place." },
  { title: "Transparent pricing", description: "Category prices are shown per kilogram and final fees are based on collected weight." },
  { title: "Role-based workflow", description: "Customers, operators, and admins each get the tools they need." },
  { title: "Recycling-focused", description: "Collection records support sorting and recycling outcomes after pickup." },
];

const AWARENESS_FACTS = [
  {
    fact: "Recycling helps reduce the amount of waste sent to landfills and incinerators.",
    sourceName: "U.S. EPA, Recycling Basics and Benefits",
    sourceUrl: "https://www.epa.gov/recycle/recycling-basics-and-benefits",
  },
  {
    fact: "Recycling conserves natural resources such as timber, water, and minerals by reducing the need for new raw materials.",
    sourceName: "U.S. EPA, Recycling Basics and Benefits",
    sourceUrl: "https://www.epa.gov/recycle/recycling-basics-and-benefits",
  },
  {
    fact: "Food and liquid can contaminate recyclables, so containers should be empty, clean, and dry before recycling.",
    sourceName: "U.S. EPA, How Do I Recycle Common Recyclables",
    sourceUrl: "https://www.epa.gov/recycle/how-do-i-recycle-common-recyclables",
  },
];

const PREP_TIPS = [
  "Keep recyclable items clean and dry before pickup.",
  "Separate different waste types when possible.",
  "Place sharp or broken items safely in a rigid container.",
  "Check accepted examples for each category before submitting.",
];

const FAQS = [
  { q: "How is the pickup price calculated?", a: "Each category has a price per kilogram. The final amount is based on actual collected weight after pickup." },
  { q: "Can I request multiple waste categories?", a: "Yes. A pickup request can include multiple categories with estimated weights." },
  { q: "Do I need an account?", a: "Yes. Customers create an account to submit and track pickup requests." },
];

function RequestPickupCta({ label = "Request Pickup" }: { label?: string }) {
  return (
    <Link
      href="/dashboard/request-pickup"
      className="inline-flex h-10 items-center justify-center rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
    >
      {label}
    </Link>
  );
}

export default async function HomePage() {
  const result = await getPublicCategories();

  return (
    <main>
      <section className="border-b border-emerald-100 bg-gradient-to-b from-emerald-50 to-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:items-center lg:py-20">
          <div className="space-y-6">
            <p className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-800">Smart waste collection</p>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
              Make waste pickup and recycling easier with GreenCycle
            </h1>
            <p className="max-w-xl text-base text-slate-600">
              Schedule pickups, track collection progress, and support responsible recycling through one simple platform.
            </p>
            <div className="flex flex-wrap gap-3">
              <RequestPickupCta />
              <Link href="/waste-categories">
                <Button variant="outline" type="button">View categories <ArrowRight className="h-4 w-4" aria-hidden="true" /></Button>
              </Link>
            </div>
            <p className="text-xs text-slate-500">Create an account to submit pickup requests and track progress.</p>
          </div>

          <div className="relative">
            <div className="overflow-hidden rounded-2xl border border-emerald-100 bg-white p-6 shadow-sm">
              <svg viewBox="0 0 480 360" role="img" aria-label="Illustration of recycling and pickup" className="h-auto w-full">
                <defs>
                  <linearGradient id="g1" x1="0" x2="1" y1="0" y2="1">
                    <stop offset="0%" stopColor="#dcfce7" />
                    <stop offset="100%" stopColor="#a7f3d0" />
                  </linearGradient>
                </defs>
                <rect x="0" y="0" width="480" height="360" rx="24" fill="url(#g1)" />
                <circle cx="360" cy="90" r="52" fill="#86efac" opacity="0.8" />
                <circle cx="110" cy="270" r="70" fill="#bbf7d0" opacity="0.9" />
                <path d="M240 95l28 48h-56l28-48z" fill="#15803d" opacity="0.9" />
                <path d="M170 235l35-60 35 60h-70z" fill="#16a34a" opacity="0.75" />
                <path d="M275 235l35-60 35 60h-70z" fill="#22c55e" opacity="0.75" />
                <rect x="150" y="245" width="180" height="58" rx="12" fill="#14532d" opacity="0.9" />
                <rect x="168" y="258" width="42" height="32" rx="6" fill="#ecfdf5" />
                <circle cx="190" cy="313" r="18" fill="#052e16" />
                <circle cx="290" cy="313" r="18" fill="#052e16" />
                <circle cx="190" cy="313" r="7" fill="#d1fae5" />
                <circle cx="290" cy="313" r="7" fill="#d1fae5" />
                <text x="240" y="188" textAnchor="middle" fontSize="20" fill="#166534" fontFamily="Arial, sans-serif">Reduce • Reuse • Recycle</text>
              </svg>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Live categories</p>
          <h2 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">Waste categories</h2>
          <p className="mt-2 text-slate-600">Browse active categories managed by GreenCycle. Prices are shown per kilogram.</p>
        </div>
        <div className="mt-8">
          {!result.ok ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-700">{result.error}</div>
          ) : result.categories.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-600">No active categories are available right now.</div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.categories.slice(0, 6).map((cat) => (
                <Card key={cat.id} className="overflow-hidden transition-transform duration-200 hover:-translate-y-0.5">
                  <div className="aspect-[4/3] bg-emerald-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={cat.imageUrl} alt={cat.name} className="h-full w-full object-cover" loading="lazy" />
                  </div>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg">{cat.name}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm text-slate-600">
                    <p className="line-clamp-2">{cat.description}</p>
                    <p className="font-medium text-emerald-800">{formatBdtFromMinor(cat.pricePerKgMinor)} / kg</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
        <div className="mt-6">
          <Link href="/waste-categories" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">See all categories →</Link>
        </div>
      </section>

      <section className="bg-emerald-50/50 border-y border-emerald-100">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Why choose us</p>
            <h2 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">Built for clear, responsible collection</h2>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {WHY_CHOOSE_US.map((item) => (
              <Card key={item.title} className="transition-shadow duration-200 hover:shadow-md">
                <CardContent className="p-5">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                  <h3 className="mt-3 font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-2 text-sm text-slate-600">{item.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">How it works</p>
          <h2 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">Five simple steps</h2>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-5">
          {HOW_IT_WORKS.map((step, index) => {
            const Icon = step.icon;
            return (
              <div key={step.title} className="rounded-xl border border-emerald-100 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-700">Step {index + 1}</span>
                  <Icon className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                </div>
                <h3 className="mt-3 font-semibold text-slate-900">{step.title}</h3>
                <p className="mt-2 text-sm text-slate-600">{step.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-wide text-emerald-300">Recycling awareness</p>
            <h2 className="mt-2 text-2xl font-bold sm:text-3xl">Small sorting habits make a real difference</h2>
            <p className="mt-2 text-slate-300">Practical, verifiable actions that help recycling work better.</p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {AWARENESS_FACTS.map((item) => (
              <div key={item.sourceUrl + item.fact} className="flex gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <Recycle className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" aria-hidden="true" />
                <div className="text-sm text-slate-200">
                  <p>{item.fact}</p>
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block text-xs text-emerald-300 underline underline-offset-2 hover:text-emerald-200"
                  >
                    Source: {item.sourceName}
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Pickup preparation</p>
            <h2 className="mt-2 text-2xl font-bold text-slate-900">Pickup preparation tips</h2>
            <ul className="mt-6 space-y-3">
              {PREP_TIPS.map((tip) => (
                <li key={tip} className="flex gap-3 text-sm text-slate-700">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">FAQ</p>
            <h2 className="mt-2 text-2xl font-bold text-slate-900">Frequently asked questions</h2>
            <div className="mt-6 space-y-3">
              {FAQS.map((item) => (
                <details key={item.q} className="rounded-lg border border-emerald-100 bg-white p-4">
                  <summary className="cursor-pointer list-none font-medium text-slate-900 [&::-webkit-details-marker]:hidden">{item.q}</summary>
                  <p className="mt-2 text-sm text-slate-600">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-emerald-100 bg-emerald-50/40">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-4 px-4 py-12 sm:px-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Ready to schedule a pickup?</h2>
            <p className="mt-1 text-sm text-slate-600">Sign in as a customer to submit and track your pickup request.</p>
          </div>
          <RequestPickupCta label="Request Pickup" />
        </div>
      </section>
    </main>
  );
}
