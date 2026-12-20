"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { TIME_SLOT_LABELS, TIME_SLOTS, UPLOAD_PURPOSES, type TimeSlot } from "@greencycle/shared";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatBdtFromMinor } from "@/lib/format-money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Category = { id: string; name: string; description?: string; imageUrl?: string; pricePerKgMinor: number };
type Area = { id: string; name: string; city: string };
type ListResponse<T> = { success: true; data: T[]; meta?: unknown };
type UploadResponse = { success: true; data: { url: string; deleteUrl?: string } };
type CreateResponse = { success: true; data: { id?: string; _id?: string; requestNumber: string; estimatedFeeMinor: number } };

type ItemForm = { categoryId: string; estimatedWeightKg: string; description: string; wasteImageUrl: string; uploading: boolean; error?: string };

const WASTE_IMAGE_PURPOSE = UPLOAD_PURPOSES.find((p) => p === "waste-image") ?? "waste-image";

function todayLocalIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function countDecimals(value: string) {
  const trimmed = value.trim();
  const dot = trimmed.indexOf(".");
  if (dot < 0) return 0;
  return trimmed.length - dot - 1;
}

const MAX_DECIMALS = 3;

const STEPS = [
  { n: 1 as const, label: "Categories" },
  { n: 2 as const, label: "Quantities" },
  { n: 3 as const, label: "Pickup" },
  { n: 4 as const, label: "Review" },
  { n: 5 as const, label: "Submit" },
];

export function RequestPickupForm() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [items, setItems] = useState<ItemForm[]>([]);

  const [categorySearch, setCategorySearch] = useState("");
  const [categoryPage, setCategoryPage] = useState(1);
  const CATEGORIES_PER_PAGE = 10;

  const [areaId, setAreaId] = useState("");
  const [address, setAddress] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredTimeSlot, setPreferredTimeSlot] = useState<TimeSlot | "">("");
  const [instructions, setInstructions] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<{ requestNumber: string } | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [catRes, areaRes] = await Promise.all([
          apiFetch<ListResponse<Category>>("/api/categories?limit=100&isActive=true"),
          apiFetch<ListResponse<Area>>("/api/service-areas?limit=100&isActive=true"),
        ]);
        if (!mounted) return;
        setCategories(catRes.data);
        setAreas(areaRes.data);
      } catch (e) {
        if (!mounted) return;
        setLoadError(e instanceof ApiClientError ? e.message : "Failed to load form data.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  const selectedIds = useMemo(() => new Set(items.map((it) => it.categoryId)), [items]);

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, categorySearch]);

  const totalCategoryPages = Math.max(1, Math.ceil(filteredCategories.length / CATEGORIES_PER_PAGE));
  const safeCategoryPage = Math.min(categoryPage, totalCategoryPages);
  const visibleCategories = filteredCategories.slice((safeCategoryPage - 1) * CATEGORIES_PER_PAGE, safeCategoryPage * CATEGORIES_PER_PAGE);

  function isValidWeight(value: string) {
    const w = Number(value);
    return Number.isFinite(w) && w > 0 && countDecimals(value) <= MAX_DECIMALS;
  }

  const weighedCount = useMemo(() => items.filter((it) => isValidWeight(it.estimatedWeightKg)).length, [items]);

  const preliminary = useMemo(() => {
    let feeMinor = 0;
    let weightKg = 0;
    const lines = items.map((it) => {
      const cat = categories.find((c) => c.id === it.categoryId);
      const w = Number(it.estimatedWeightKg);
      const valid = Number.isFinite(w) && w > 0;
      const lineFee = valid && cat ? Math.round(w * cat.pricePerKgMinor) : 0;
      if (valid) weightKg += w;
      feeMinor += lineFee;
      return { name: cat?.name ?? "Item", weightKg: valid ? w : 0, perKgMinor: cat?.pricePerKgMinor ?? 0, estMinor: lineFee };
    });
    return { lines, feeMinor, weightKg: Math.round(weightKg * 100) / 100 };
  }, [items, categories]);

  function toggleCategory(categoryId: string) {
    setItems((prev) => {
      if (prev.some((it) => it.categoryId === categoryId)) {
        return prev.filter((it) => it.categoryId !== categoryId);
      }
      return [...prev, { categoryId, estimatedWeightKg: "", description: "", wasteImageUrl: "", uploading: false }];
    });
  }

  function updateItem(categoryId: string, patch: Partial<ItemForm>) {
    setItems((prev) => prev.map((it) => (it.categoryId === categoryId ? { ...it, ...patch } : it)));
  }

  async function uploadItemImage(categoryId: string, file: File | null) {
    if (!file) return;
    updateItem(categoryId, { uploading: true, error: undefined });
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("purpose", WASTE_IMAGE_PURPOSE);
      const res = await apiFetch<UploadResponse>("/api/uploads/image", { method: "POST", body: form });
      updateItem(categoryId, { wasteImageUrl: res.data.url, uploading: false });
    } catch (e) {
      updateItem(categoryId, { uploading: false, error: e instanceof ApiClientError ? e.message : "Image upload failed." });
    }
  }

  function validateStep1(): string | null {
    if (items.length === 0) return "Add at least one item";
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it) return `Item ${i + 1}: select a category`;
      if (!it.categoryId) return `Item ${i + 1}: select a category`;
    }
    return null;
  }

  function validateStep2(): string | null {
    if (items.length === 0) return "Add at least one item";
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it) return `Item ${i + 1}: select a category`;
      if (!it.categoryId) return `Item ${i + 1}: select a category`;
      const w = Number(it.estimatedWeightKg);
      if (!Number.isFinite(w) || w <= 0) return `Item ${i + 1}: enter a valid weight (kg)`;
      if (countDecimals(it.estimatedWeightKg) > MAX_DECIMALS) return `Item ${i + 1}: weight can have at most 3 decimals`;
    }
    return null;
  }

  function validateStep3(): string | null {
    if (!areaId) return "Select a service area";
    if (!address.trim()) return "Address is required";
    if (address.trim().length < 10) return "Address must be at least 10 characters.";
    if (address.trim().length > 300) return "Address must be at most 300 characters.";
    if (!preferredDate) return "Preferred date is required";
    if (preferredDate < todayLocalIsoDate()) return "Preferred date cannot be in the past";
    if (!TIME_SLOTS.includes(preferredTimeSlot as TimeSlot)) return "Select a valid time slot";
    return null;
  }

  function goNextFromStep1() {
    const err = validateStep1();
    if (err) { setSubmitError(err); return; }
    setSubmitError(null);
    setStep(2);
  }

  function goNextFromStep2() {
    if (items.some((it) => it.uploading)) { setSubmitError("Please wait for image uploads to finish."); return; }
    const err = validateStep2();
    if (err) { setSubmitError(err); return; }
    setSubmitError(null);
    setStep(3);
  }

  function goNextFromStep3() {
    const err = validateStep3();
    if (err) { setSubmitError(err); return; }
    setSubmitError(null);
    setStep(4);
  }

  function goNextFromStep4() {
    const err = validateStep1() ?? validateStep2() ?? validateStep3();
    if (err) { setSubmitError(err); return; }
    if (items.some((it) => it.uploading)) { setSubmitError("Please wait for image uploads to finish."); return; }
    setSubmitError(null);
    setStep(5);
  }

  function goToStep(target: 1 | 2 | 3 | 4 | 5) {
    if (target === step) return;
    if (target < step) { setSubmitError(null); setStep(target); return; }
    if (step === 1 && target === 2) { goNextFromStep1(); return; }
    if (step === 2 && target === 3) { goNextFromStep2(); return; }
    if (step === 3 && target === 4) { goNextFromStep3(); return; }
    if (step === 4 && target === 5) { goNextFromStep4(); return; }
    // No skipping forward past validation.
  }

  async function submit() {
    if (submitting || submitSuccess) return;
    const err = validateStep1() ?? validateStep2() ?? validateStep3();
    if (err) { setSubmitError(err); return; }
    if (items.some((it) => it.uploading)) { setSubmitError("Please wait for image uploads to finish."); return; }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const body = {
        items: items.map((it) => ({
          categoryId: it.categoryId,
          estimatedWeightKg: Number(it.estimatedWeightKg),
          ...(it.description.trim() ? { description: it.description.trim() } : {}),
          ...(it.wasteImageUrl ? { wasteImageUrl: it.wasteImageUrl } : {}),
        })),
        areaId,
        address: address.trim(),
        preferredDate,
        preferredTimeSlot,
        ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
      };
      const res = await apiFetch<CreateResponse>("/api/customer/requests", { method: "POST", body });
      const requestId = res.data.id ?? res.data._id;
      if (!requestId) { setSubmitError("Request created but no id was returned."); setSubmitting(false); return; }
      setSubmitSuccess({ requestNumber: res.data.requestNumber });
      router.push(`/dashboard/requests/${requestId}?created=1`);
    } catch (e) {
      setSubmitError(e instanceof ApiClientError ? e.message : "Failed to submit request.");
      setSubmitting(false);
    }
  }

  if (loading) return <div className="space-y-3">{[1,2,3].map((i) => <div key={i} className="h-16 animate-pulse rounded-md bg-slate-100" />)}</div>;
  if (loadError) return <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</div>;

  const selectedItems = items.map((it) => {
    const cat = categories.find((c) => c.id === it.categoryId);
    return { ...it, category: cat };
  });

  const anyUploading = items.some((it) => it.uploading);

  return (
    <div className="space-y-4">
      <nav aria-label="Request steps" className="flex flex-wrap gap-2 text-sm">
        {STEPS.map((s) => {
          const completed = step > s.n;
          const current = step === s.n;
          return (
            <button
              key={s.n}
              type="button"
              onClick={() => goToStep(s.n)}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 ${current ? "bg-emerald-600 text-white" : completed ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
              aria-current={current ? "step" : undefined}
            >
              <span className="font-medium">{completed ? "✓" : `0${s.n}`}</span>
              <span>{s.label}</span>
            </button>
          );
        })}
      </nav>

      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Categories</CardTitle>
            <p className="text-sm text-slate-600">Select one or more waste categories for this pickup request.</p>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-1">
              <Label htmlFor="category-search">Search categories</Label>
              <Input
                id="category-search"
                value={categorySearch}
                onChange={(e) => { setCategorySearch(e.target.value); setCategoryPage(1); }}
                placeholder="Search by category name"
                className="w-full"
              />
            </div>

            {filteredCategories.length === 0 ? (
              <p className="text-sm text-slate-600">No categories match your search.</p>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  {visibleCategories.map((c) => {
                    const selected = selectedIds.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleCategory(c.id)}
                        className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${selected ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500" : "border-slate-200 bg-white hover:border-emerald-200 hover:bg-slate-50"}`}
                        aria-pressed={selected}
                      >
                        <span className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs font-bold ${selected ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white text-transparent"}`} aria-hidden="true">✓</span>
                        {c.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={c.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-md border border-slate-200 object-cover" />
                        ) : (
                          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-500" aria-hidden="true">
                            {(c.name || "?").slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-slate-900">{c.name}</span>
                          {c.description ? <span className="mt-0.5 block line-clamp-2 text-xs text-slate-600">{c.description}</span> : null}
                          <span className="mt-1 block text-xs font-medium text-emerald-700">{formatBdtFromMinor(c.pricePerKgMinor)}/kg</span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-slate-600">Page {safeCategoryPage} of {totalCategoryPages}</p>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" onClick={() => setCategoryPage((p) => Math.max(1, p - 1))} disabled={safeCategoryPage <= 1}>Previous</Button>
                    <Button type="button" variant="outline" onClick={() => setCategoryPage((p) => Math.min(totalCategoryPages, p + 1))} disabled={safeCategoryPage >= totalCategoryPages}>Next</Button>
                  </div>
                </div>
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <p className="text-sm text-slate-600">{items.length} categor{items.length === 1 ? "y" : "ies"} selected</p>
              <Button type="button" onClick={goNextFromStep1} disabled={items.length === 0}>Continue</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Quantities</CardTitle>
            <p className="text-sm text-slate-600">Enter an estimated weight for each selected category. Description and photo are optional.</p>
          </CardHeader>
          <CardContent className="space-y-4">
            {selectedItems.length === 0 ? (
              <p className="text-sm text-slate-600">No categories selected. Go back and select at least one category.</p>
            ) : (
              <div className="space-y-3">
                {selectedItems.map((it, idx) => (
                  <div key={it.categoryId} className="rounded-md border border-slate-200 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{it.category?.name ?? `Item ${idx + 1}`}</p>
                        <p className="text-xs text-slate-500">{formatBdtFromMinor(it.category?.pricePerKgMinor ?? 0)}/kg</p>
                      </div>
                      <Button type="button" variant="ghost" size="sm" onClick={() => toggleCategory(it.categoryId)}>Remove</Button>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor={`w-${it.categoryId}`}>Estimated weight (kg)</Label>
                        <Input id={`w-${it.categoryId}`} type="number" min="0.01" step="0.01" value={it.estimatedWeightKg} onChange={(e) => updateItem(it.categoryId, { estimatedWeightKg: e.target.value })} placeholder="e.g. 2.50" />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`desc-${it.categoryId}`}>Description (optional)</Label>
                        <Input id={`desc-${it.categoryId}`} value={it.description} onChange={(e) => updateItem(it.categoryId, { description: e.target.value })} placeholder="Optional notes for this item" />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor={`img-${it.categoryId}`}>Add photo (optional)</Label>
                        <Input id={`img-${it.categoryId}`} type="file" accept="image/jpeg,image/png,image/webp" disabled={it.uploading} onChange={(e) => void uploadItemImage(it.categoryId, e.target.files?.[0] ?? null)} />
                        {it.uploading && <p className="text-xs text-slate-500">Uploading...</p>}
                        {it.wasteImageUrl && <p className="text-xs text-emerald-700">Photo uploaded.</p>}
                        {it.error && <p className="text-xs text-red-600">{it.error}</p>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <p className="text-sm text-slate-600">{items.length} categor{items.length === 1 ? "y" : "ies"} · {weighedCount} weighed</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => { setSubmitError(null); setStep(1); }}>Back</Button>
                <Button type="button" onClick={goNextFromStep2} disabled={items.length === 0 || anyUploading || !items.every((it) => isValidWeight(it.estimatedWeightKg))}>Continue</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Pickup</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="address">Pickup address</Label>
                <Input id="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House, road, area..." maxLength={300} />
                <p className="text-xs text-slate-500">{address.length} / 300</p>
              </div>
              <div className="space-y-1">
                <Label htmlFor="area">Service area</Label>
                <select id="area" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
                  <option value="">Select area</option>
                  {areas.map((a) => <option key={a.id} value={a.id}>{a.name}{a.city ? `, ${a.city}` : ""}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="preferredDate">Preferred pickup date</Label>
                <Input id="preferredDate" type="date" min={todayLocalIsoDate()} value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="slot">Preferred time slot</Label>
                <select id="slot" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={preferredTimeSlot} onChange={(e) => setPreferredTimeSlot(e.target.value as TimeSlot | "")}>
                  <option value="">Select time slot</option>
                  {TIME_SLOTS.map((s) => <option key={s} value={s}>{TIME_SLOT_LABELS[s]}</option>)}
                </select>
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="instructions">Additional instructions (optional)</Label>
                <textarea id="instructions" className="flex min-h-[96px] w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Gate code, call before arrival, etc." />
              </div>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => { setSubmitError(null); setStep(2); }}>Back</Button>
              <Button type="button" onClick={goNextFromStep3}>Continue</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 4 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Review</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Preliminary — the server calculates the official estimate.
            </div>
            <div className="space-y-2 text-sm">
              {preliminary.lines.map((l, i) => (
                <div key={i} className="flex justify-between gap-3 border-b border-slate-100 py-1">
                  <span>{l.name} — {l.weightKg} kg @ {formatBdtFromMinor(l.perKgMinor)}/kg</span>
                  <span className="font-medium">{formatBdtFromMinor(l.estMinor)}</span>
                </div>
              ))}
              <div className="flex justify-between gap-3 pt-1 font-semibold">
                <span>Preliminary total ({preliminary.weightKg} kg)</span>
                <span>{formatBdtFromMinor(preliminary.feeMinor)}</span>
              </div>
            </div>
            <div className="space-y-1 text-sm text-slate-700">
              <p><span className="font-medium">Address:</span> {address}</p>
              <p><span className="font-medium">Area:</span> {areas.find((a) => a.id === areaId)?.name ?? areaId}</p>
              <p><span className="font-medium">Preferred date:</span> {preferredDate}</p>
              <p><span className="font-medium">Time slot:</span> {preferredTimeSlot ? TIME_SLOT_LABELS[preferredTimeSlot] : ""}</p>
              {instructions.trim() ? <p><span className="font-medium">Instructions:</span> {instructions}</p> : null}
            </div>
            {submitError && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{submitError}</div>}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => { setSubmitError(null); setStep(3); }} disabled={submitting}>Back</Button>
              <Button type="button" onClick={goNextFromStep4} disabled={submitting || anyUploading}>Continue</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 5 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Submit</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-600">Review is complete. Submit your request to send it for admin review.</p>
            {submitSuccess ? (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
                Request submitted. Request number: {submitSuccess.requestNumber}. Redirecting to request details...
              </div>
            ) : null}
            {submitError && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{submitError}</div>}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => { setSubmitError(null); setStep(4); }} disabled={submitting || !!submitSuccess}>Back</Button>
              <Button type="button" onClick={() => void submit()} disabled={submitting || !!submitSuccess || anyUploading}>{submitting ? "Submitting..." : "Submit request"}</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {submitError && step !== 4 && step !== 5 && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{submitError}</div>}
    </div>
  );
}
