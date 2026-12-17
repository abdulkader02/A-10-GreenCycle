import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | GreenCycle",
  description: "GreenCycle privacy policy (draft).",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <p className="inline-flex rounded-md border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">DRAFT — REVIEW BEFORE PUBLISHING</p>
      <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">Privacy Policy</h1>
      <p className="mt-3 text-sm text-slate-500">Last updated: December 2026 (draft)</p>

      <div className="mt-8 space-y-6 text-slate-700 leading-7">
        <section>
          <h2 className="text-lg font-semibold text-slate-900">1. Information we collect</h2>
          <p className="mt-2 text-sm">We may collect account information you provide (such as name, email, phone number, and profile image), pickup request details (address, area, waste categories, weights, notes, and images), and payment/transaction records needed to process requests.</p>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-slate-900">2. How we use information</h2>
          <p className="mt-2 text-sm">We use information to create and manage accounts, process pickup requests, schedule collections, calculate fees, record payments, provide support, and improve service operations.</p>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-slate-900">3. Sharing</h2>
          <p className="mt-2 text-sm">Information is shared only as needed to operate the service (for example, with assigned operators for pickup fulfillment and with payment/image providers used by the platform). We do not sell personal information.</p>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-slate-900">4. Data security</h2>
          <p className="mt-2 text-sm">We take reasonable technical and organizational measures to protect data. No method of transmission or storage is completely secure.</p>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-slate-900">5. Your choices</h2>
          <p className="mt-2 text-sm">You may update your profile information from your account. For account or data questions, contact the platform administrator using the configured contact details.</p>
        </section>
        <section>
          <h2 className="text-lg font-semibold text-slate-900">6. Changes to this draft</h2>
          <p className="mt-2 text-sm">This draft policy may be updated before publishing. A reviewed version should replace this draft before public launch.</p>
        </section>
      </div>
    </main>
  );
}
