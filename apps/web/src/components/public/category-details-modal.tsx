"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { formatBdtFromMinor } from "@/lib/format-money";
import type { PublicCategory } from "@/lib/public-api";

type Props = {
  category: PublicCategory | null;
  onClose: () => void;
};

export function CategoryDetailsModal({ category, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!category) return;
    closeRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [category, onClose]);

  if (!category) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 px-4 py-6" role="dialog" aria-modal="true" aria-label={`${category.name} details`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Category details</p>
            <h2 className="mt-1 text-2xl font-semibold text-slate-900">{category.name}</h2>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600" aria-label="Close details">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="grid gap-6 p-5 md:grid-cols-2">
          <div className="overflow-hidden rounded-xl bg-emerald-50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={category.imageUrl} alt={category.name} className="h-full w-full object-cover" />
          </div>
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Description</h3>
              <p className="mt-1 text-sm text-slate-600">{category.description}</p>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Accepted examples</h3>
              {category.acceptedExamples?.length ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {category.acceptedExamples.map((ex) => (
                    <li key={ex} className="rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-800">{ex}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-slate-600">No examples listed.</p>
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Collection price</h3>
              <p className="mt-1 text-sm text-slate-700">{formatBdtFromMinor(category.pricePerKgMinor)} per kg</p>
            </div>
            <div className="pt-2">
              <Link href="/dashboard/request-pickup" className="inline-flex h-9 items-center justify-center rounded-md bg-emerald-700 px-3 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2">
                Request Pickup
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
