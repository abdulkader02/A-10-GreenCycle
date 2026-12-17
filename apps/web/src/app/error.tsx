"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-2xl border border-red-100 bg-white p-8 text-center shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-red-700">Something went wrong</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">We couldn’t load this page</h1>
        <p className="mt-3 text-sm text-slate-600">An unexpected error occurred. You can try again.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button type="button" onClick={reset}>Try again</Button>
          <Button type="button" variant="outline" onClick={() => (window.location.href = "/")}>Go home</Button>
        </div>
      </div>
    </main>
  );
}
