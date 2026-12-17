import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "About | GreenCycle",
  description: "Learn about GreenCycle's mission for smarter waste collection and recycling.",
};

export default function AboutPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">About</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">About GreenCycle</h1>
      <div className="mt-6 space-y-5 text-slate-700 leading-7">
        <p>
          GreenCycle is a smart waste collection and recycling platform designed to make pickup requests, collection operations, and recycling tracking easier to manage.
        </p>
        <p>
          Our goal is to connect customers, operators, and administrators in one transparent workflow. Customers can request pickups, operators can collect and record waste responsibly, and administrators can manage categories, areas, and operations.
        </p>
        <p>
          By organizing waste collection and supporting proper sorting, GreenCycle helps communities take practical steps toward cleaner neighborhoods and better recycling outcomes.
        </p>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-5">
          <h2 className="font-semibold text-slate-900">Mission</h2>
          <p className="mt-2 text-sm text-slate-600">Make waste pickup simple, transparent, and recycling-focused.</p>
        </div>
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-5">
          <h2 className="font-semibold text-slate-900">Community</h2>
          <p className="mt-2 text-sm text-slate-600">Support households and teams with clear collection workflows.</p>
        </div>
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-5">
          <h2 className="font-semibold text-slate-900">Responsibility</h2>
          <p className="mt-2 text-sm text-slate-600">Encourage sorting and responsible handling of collected materials.</p>
        </div>
      </div>
    </main>
  );
}
