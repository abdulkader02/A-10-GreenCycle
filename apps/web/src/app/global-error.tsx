"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  console.error(error);
  return (
    <html lang="en">
      <body className="min-h-screen bg-emerald-50/30 px-4 py-16 text-slate-900 antialiased">
        <main className="mx-auto flex min-h-[60vh] max-w-md items-center justify-center">
          <div className="w-full rounded-2xl border border-red-100 bg-white p-8 text-center shadow-sm">
            <p className="text-sm font-semibold uppercase tracking-wide text-red-700">Application error</p>
            <h1 className="mt-2 text-2xl font-bold">Something went wrong</h1>
            <p className="mt-3 text-sm text-slate-600">An unexpected error occurred. Please try again.</p>
            <button type="button" onClick={reset} className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-800">
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
