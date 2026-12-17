import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-emerald-50/30 px-4 py-16">
      <div className="w-full max-w-md rounded-2xl border border-emerald-100 bg-white p-8 text-center shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">404</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Page not found</h1>
        <p className="mt-3 text-sm text-slate-600">The page you’re looking for doesn’t exist or may have moved.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/"><Button type="button">Go home</Button></Link>
          <Link href="/waste-categories"><Button type="button" variant="outline">View categories</Button></Link>
        </div>
      </div>
    </main>
  );
}
