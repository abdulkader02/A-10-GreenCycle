import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Recycle, Scale, Truck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { AWARENESS_FACTS, HOW_IT_WORKS } from "@/lib/public-content";

export const metadata: Metadata = {
  title: "Services | GreenCycle",
  description: "Waste pickup and recycling coordination services from GreenCycle.",
};

const CTA_CLASS =
  "inline-flex h-10 items-center justify-center rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2";

const SERVICES = [
  {
    title: "Scheduled Pickup",
    description: "Submit a pickup request with your waste categories, address, and preferred time slot.",
    icon: CalendarClock,
  },
  {
    title: "Collection by Operators",
    description: "Assigned operators collect waste and record actual weights for transparent pricing.",
    icon: Truck,
  },
  {
    title: "Weight-Based Pricing",
    description: "Prices are based on category rates per kilogram, with final fees calculated from actual collected weight.",
    icon: Scale,
  },
  {
    title: "Sorting & Recycling",
    description: "Collected items are sorted into recyclable and non-recyclable outcomes for responsible handling.",
    icon: Recycle,
  },
] as const;

export default function ServicesPage() {
  return (
    <main>
      <section className="border-b border-emerald-100 bg-emerald-50/40">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Services</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Our services</h1>
          <p className="mt-3 max-w-2xl text-slate-600">
            GreenCycle helps households and communities schedule waste pickup, track collection, and support responsible recycling through a clear, role-based workflow.
          </p>
          <div className="mt-6">
            <Link href="/dashboard/request-pickup" className={CTA_CLASS}>
              Request Pickup
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold text-slate-900">What we offer</h2>
          <p className="mt-2 text-slate-600">Practical services for pickup, collection, pricing, and recycling coordination.</p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map((s) => {
            const Icon = s.icon;
            return (
              <Card key={s.title} className="flex h-full flex-col transition-shadow duration-200 hover:shadow-md">
                <CardContent className="flex flex-1 flex-col p-5">
                  <Icon className="h-6 w-6 text-emerald-600" aria-hidden="true" />
                  <h3 className="mt-3 font-semibold text-slate-900">{s.title}</h3>
                  <p className="mt-2 text-sm text-slate-600">{s.description}</p>
                  <div className="mt-auto pt-4">
                    <Link href="/dashboard/request-pickup" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
                      Request pickup →
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="border-y border-emerald-100 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">How collection works</p>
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
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Impact</p>
          <h2 className="mt-2 text-2xl font-bold text-slate-900">Why recycling matters</h2>
          <p className="mt-2 text-slate-600">Sourced facts from the U.S. EPA.</p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {AWARENESS_FACTS.map((item) => (
            <div key={item.sourceUrl + item.fact} className="flex gap-3 rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
              <Recycle className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <div className="text-sm text-slate-700">
                <p>{item.fact}</p>
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-xs font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                >
                  Source: {item.sourceName}
                </a>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-8 rounded-xl border border-dashed border-slate-200 bg-white px-4 py-4">
          <Link href="/waste-categories" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
            Browse waste categories →
          </Link>
        </div>
      </section>

      <section className="border-t border-emerald-100 bg-emerald-50/40">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-4 px-4 py-12 sm:px-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Ready to schedule a pickup?</h2>
            <p className="mt-1 text-sm text-slate-600">Sign in as a customer to submit and track your pickup request.</p>
          </div>
          <Link href="/dashboard/request-pickup" className={CTA_CLASS}>
            Request Pickup
          </Link>
        </div>
      </section>
    </main>
  );
}
