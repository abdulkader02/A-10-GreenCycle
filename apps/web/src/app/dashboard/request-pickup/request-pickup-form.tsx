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

type Category = { id: string; name: string; pricePerKgMinor: number; isActive: boolean };
type Area = { id: string; name: string; city: string; isActive: boolean };
type ListResponse<T> = { success: true; data: T[]; meta?: unknown };
type UploadResponse = { success: true; data: { url: string; deleteUrl?: string } };
type CreateResponse = { success: true; data: { id: string; requestNumber: string; estimatedFeeMinor: number } };

type ItemForm = { categoryId: string; estimatedWeightKg: string; description: string; wasteImageUrl: string; uploading: boolean; error?: string };

const WASTE_IMAGE_PURPOSE = UPLOAD_PURPOSES.find((p) => p === "waste-image") ?? "waste-image";

function todayLocalIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function round2(n: number) { return Math.round(n * 100) / 100; }

export function RequestPickupForm() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [categories, setCategories] = useState<Category[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [items, setItems] = useState<ItemForm[]>([{ categoryId: "", estimatedWeightKg: "", description: "", wasteImageUrl: "", uploading: false }]);
  const [areaId, setAreaId] = useState("");
  const [address, setAddress] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredTimeSlot, setPreferredTimeSlot] = useState<TimeSlot | "">("");
  const [instructions, setInstructions] = useState("");

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [catRes, areaRes] = await Promise.all([
          apiFetch<ListResponse<Category>>("/api/categories?limit=100&isActive=true"),
          apiFetch<ListResponse<Area>>("/api/service-areas?limit=100&isActive=true"),
        ]);
        if (!mounted) return;
        setCategories(catRes.data.filter((c) => c.isActive));
        setAreas(areaRes.data.filter((a) => a.isActive));
      } catch (e) {
        if (!mounted) return;
        setLoadError(e instanceof ApiClientError ? e.message : "Failed to load form data.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  const selectedCategories = useMemo(() => {
    const map = new Map<string, Category>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const preliminary = useMemo(() => {
    let weight = 0;
    let feeMinor = 0;
    const lines = items.map((it) => {
      const cat = selectedCategories.get(it.categoryId);
      const w = Number(it.estimatedWeightKg);
      const validW = Number.isFinite(w) && w > 0 ? round2(w) : 0;
      const perKg = cat?.pricePerKgMinor ?? 0;
      const est = Math.round(validW * perKg);
      weight += validW;
      feeMinor += est;
      return { name: cat?.name ?? "Category", weightKg: validW, perKgMinor: perKg, estMinor: est };
    });
    return { weightKg: round2(weight), feeMinor, lines };
  }, [items, selectedCategories]);

  function updateItem(index: number, patch: Partial<ItemForm>) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }
  function addItem() {
    if (items.length >= 10) return;
    setItems((prev) => [...prev, { categoryId: "", estimatedWeightKg: "", description: "", wasteImageUrl: "", uploading: false }]);
  }
  function removeItem(index: number) {
    setItems((prev) => prev.length === 1 ? prev : prev.filter((_, i) => i !== index));
  }

  async function uploadItemImage(index: number, file: File | null) {
    if (!file) return;
    updateItem(index, { error: undefined });
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { updateItem(index, { error: "Only JPG, PNG, or WEBP images are allowed." }); return; }
    if (file.size > 5 * 1024 * 1024) { updateItem(index, { error: "Image must be 5MB or smaller." }); return; }
    updateItem(index, { uploading: true });
    try {
      const fd = new FormData();
      fd.append("purpose", WASTE_IMAGE_PURPOSE); // exact UPLOAD_PURPOSES value
      fd.append("file", file);
      const res = await apiFetch<UploadResponse>("/api/uploads/image", { method: "POST", body: fd });
      updateItem(index, { wasteImageUrl: res.data.url, uploading: false });
    } catch (e) {
      updateItem(index, { uploading: false, error: e instanceof ApiClientError ? e.message : "Image upload failed." });
    }
  }

  function validateStep1(): string | null {
    if (items.length < 1) return "Add at least one waste item.";
    const seen = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it) return "Invalid item.";
      if (!it.categoryId) return `Item ${i + 1}: select a category.`;
      if (seen.has(it.categoryId)) return "Each category can be used only once per request.";
      seen.add(it.categoryId);
      const w = Number(it.estimatedWeightKg);
      if (!Number.isFinite(w) || w <= 0 || w > 500) return `Item ${i + 1}: enter a valid weight (kg).`;
      if (Math.round(w * 1000) !== w * 1000) return `Item ${i + 1}: weight can have at most 3 decimal places.`;
      if (it.description.length > 500) return `Item ${i + 1}: description is too long.`;
    }
    return null;
  }
  function validateStep2(): string | null {
    if (!areaId) return "Select a service area.";
    if (address.trim().length < 10 || address.trim().length > 300) return "Address must be 10-300 characters.";
    if (!preferredDate) return "Select a preferred pickup date.";
    if (preferredDate < todayLocalIsoDate()) return "Preferred date cannot be in the past.";
    if (!preferredTimeSlot) return "Select a preferred time slot.";
    if (instructions.length > 500) return "Instructions must be 500 characters or less.";
    return null;
  }

  async function submit() {
    setSubmitError(null);
    const e1 = validateStep1();
    const e2 = validateStep2();
    if (e1 || e2) { setSubmitError(e1 || e2); return; }
    setSubmitting(true);
    try {
      const payload = {
        items: items.map((it) => ({
          categoryId: it.categoryId,
          estimatedWeightKg: round2(Number(it.estimatedWeightKg)),
          ...(it.description.trim() ? { description: it.description.trim() } : {}),
          ...(it.wasteImageUrl ? { wasteImageUrl: it.wasteImageUrl } : {}),
        })),
        areaId,
        address: address.trim(),
        preferredDate,
        preferredTimeSlot,
        ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
      };
      const res = await apiFetch<CreateResponse>("/api/customer/requests", { method: "POST", body: payload });
      router.push(`/dashboard/requests/${res.data.id}?created=1`);
      router.refresh();
    } catch (e) {
      setSubmitError(e instanceof ApiClientError ? e.message : "Failed to submit request.");
      setSubmitting(false);
    }
  }

  if (loading) return <div className="space-y-3">{[1,2,3].map((i) => <div key={i} className="h-16 animate-pulse rounded-md bg-slate-100" />)}</div>;
  if (loadError) return <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm">
        {[1,2,3].map((n) => (
          <button key={n} type="button" onClick={() => setStep(n as 1|2|3)} className={`rounded-full px-3 py-1 ${step === n ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"}`}>
            {n}. {n === 1 ? "Items" : n === 2 ? "Pickup details" : "Review"}
          </button>
        ))}
      </div>

      {step === 1 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Waste items</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {items.map((it, idx) => (
              <div key={idx} className="rounded-md border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-slate-800">Item {idx + 1}</p>
                  {items.length > 1 && <Button type="button" variant="ghost" onClick={() => removeItem(idx)}>Remove</Button>}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor={`cat-${idx}`}>Category</Label>
                    <select id={`cat-${idx}`} className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={it.categoryId} onChange={(e) => updateItem(idx, { categoryId: e.target.value })}>
                      <option value="">Select category</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({formatBdtFromMinor(c.pricePerKgMinor)}/kg)</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`w-${idx}`}>Estimated weight (kg)</Label>
                    <Input id={`w-${idx}`} type="number" min="0.01" step="0.01" value={it.estimatedWeightKg} onChange={(e) => updateItem(idx, { estimatedWeightKg: e.target.value })} placeholder="e.g. 2.50" />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`desc-${idx}`}>Description (optional)</Label>
                  <Input id={`desc-${idx}`} value={it.description} onChange={(e) => updateItem(idx, { description: e.target.value })} placeholder="e.g. clean plastic bottles" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`img-${idx}`}>Waste image (optional)</Label>
                  <Input id={`img-${idx}`} type="file" accept="image/jpeg,image/png,image/webp" disabled={it.uploading} onChange={(e) => void uploadItemImage(idx, e.target.files?.[0] ?? null)} />
                  {it.uploading && <p className="text-xs text-slate-500">Uploading...</p>}
                  {it.wasteImageUrl && <p className="text-xs text-emerald-700 break-all">Image uploaded.</p>}
                  {it.error && <p className="text-xs text-red-600">{it.error}</p>}
                </div>
              </div>
            ))}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={addItem} disabled={items.length >= 10}>Add item</Button>
              <Button type="button" onClick={() => { const err = validateStep1(); if (err) setSubmitError(err); else { setSubmitError(null); setStep(2); } }}>Next</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Pickup details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="area">Service area</Label>
                <select id="area" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
                  <option value="">Select area</option>
                  {areas.map((a) => <option key={a.id} value={a.id}>{a.name}{a.city ? `, ${a.city}` : ""}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="date">Preferred date</Label>
                <Input id="date" type="date" min={todayLocalIsoDate()} value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="address">Pickup address</Label>
              <textarea id="address" className="min-h-[90px] w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House, road, area details" />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="slot">Preferred time slot</Label>
                <select id="slot" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={preferredTimeSlot} onChange={(e) => setPreferredTimeSlot(e.target.value as TimeSlot | "")}>
                  <option value="">Select time slot</option>
                  {TIME_SLOTS.map((s) => <option key={s} value={s}>{TIME_SLOT_LABELS[s]}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="instructions">Instructions (optional)</Label>
                <Input id="instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Gate code, call before arrival, etc." />
              </div>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setStep(1)}>Back</Button>
              <Button type="button" onClick={() => { const err = validateStep2(); if (err) setSubmitError(err); else { setSubmitError(null); setStep(3); } }}>Review</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Review & confirm</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Preliminary estimate (client-side display only). The server calculates and saves the official estimate after submission.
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
            <div className="text-sm text-slate-700 space-y-1">
              <p><span className="font-medium">Area:</span> {areas.find((a) => a.id === areaId)?.name ?? areaId}</p>
              <p><span className="font-medium">Address:</span> {address}</p>
              <p><span className="font-medium">Preferred:</span> {preferredDate} ({preferredTimeSlot ? TIME_SLOT_LABELS[preferredTimeSlot] : ""})</p>
            </div>
            {submitError && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{submitError}</div>}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setStep(2)} disabled={submitting}>Back</Button>
              <Button type="button" onClick={() => void submit()} disabled={submitting}>{submitting ? "Submitting..." : "Submit request"}</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {submitError && step !== 3 && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{submitError}</div>}
    </div>
  );
}
