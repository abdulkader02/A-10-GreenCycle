import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms | GreenCycle",
  description: "GreenCycle terms of service (draft).",
};

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <p className="inline-flex rounded-md border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">DRAFT — REVIEW BEFORE PUBLISHING</p>
      <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">Terms of Service</h1>
      <p className="mt-3 text-sm text-slate-500">Last updated: December 2026 (draft)</p>

      <div className="mt-8 space-y-6 text-slate-700 leading-7">
        <section>
          <h2 className="text-lg font-semibold text-slate-900">1. Using GreenCycle</h2>
          <p className="mt-2 text-sm">By using GreenCycle, you agree to provide accurate information and use the platform for lawful waste collection and recycling requests.</p>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-slate-900">2. Accounts</h2>
          <p className="mt-2 text-sm">You are responsible for maintaining the confidentiality of your account credentials. Operators and administrators are provisioned by authorized platform administrators.</p>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-slate-900">3. Pickup requests and pricing</h2>
          <p className="mt-2 text-sm">Pickup requests are subject to review, scheduling, and collection availability. Estimated fees may differ from final fees, which are calculated from actual collected weight and applicable category prices.</p>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-slate-900">4. Payments</h2>
          <p className="mt-2 text-sm">When payment is required, you must pay the confirmed final amount through the available payment method. Payment status is confirmed by platform records.</p>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-slate-900">5. Acceptable use</h2>
          <p className="mt-2 text-sm">Do not misuse the service, submit false requests, upload unlawful content, or attempt to access accounts or data without authorization.</p>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-slate-900">6. Changes to this draft</h2>
          <p className="mt-2 text-sm">These draft terms may be updated before publishing. A reviewed version should replace this draft before public launch.</p>
        </section>
      </div>
    </main>
  );
}
