/* eslint-disable @next/next/no-img-element */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Category = {
  id: string;
  name: string;
  description: string;
  acceptedExamples: string[];
  imageUrl: string;
  imageId?: string | null;
  pricePerKgMinor: number;
  isActive: boolean;
  usageCount?: number;
  createdAt?: string;
  updatedAt?: string;
};

type ListResponse = { success: true; data: Category[]; meta: { page: number; limit: number; total: number; totalPages: number } };
type OneResponse = { success: true; data: Category };
type UploadResponse = { success: true; data: { url: string; deleteUrl?: string } };

type FormState = {
  name: string;
  description: string;
  acceptedExamples: string;
  imageUrl: string;
  imageId: string;
  priceBdt: string;
  isActive: boolean;
};

const emptyForm: FormState = { name: "", description: "", acceptedExamples: "", imageUrl: "", imageId: "", priceBdt: "", isActive: true };

function toBdt(minor: number) {
  return (minor / 100).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}
function parseBdtToMinor(value: string): number | null {
  const v = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  const [taka, paisa = ""] = v.split(".");
  const minor = Number(taka) * 100 + Number((paisa + "00").slice(0, 2));
  if (!Number.isInteger(minor) || minor <= 0) return null;
  return minor;
}
function validate(form: FormState, mode: "create" | "edit") {
  const errors: Record<string, string> = {};
  const name = form.name.trim();
  const description = form.description.trim();
  const examples = form.acceptedExamples.split(",").map((s) => s.trim()).filter(Boolean);
  if (name.length < 2 || name.length > 80) errors.name = "Name must be 2-80 characters.";
  if (description.length < 10 || description.length > 1000) errors.description = "Description must be 10-1000 characters.";
  if (examples.length < 1) errors.acceptedExamples = "At least one accepted example is required.";
  if (examples.length > 20) errors.acceptedExamples = "Maximum 20 accepted examples.";
  if (examples.some((e) => e.length > 80)) errors.acceptedExamples = "Each example must be 80 characters or less.";
  const minor = parseBdtToMinor(form.priceBdt);
  if (minor === null) errors.priceBdt = "Enter a valid BDT amount (e.g. 15 or 15.50).";
  else if (minor > 100_000_000) errors.priceBdt = "Price is too large.";
  if (mode === "create" && !form.imageUrl) errors.imageUrl = "Category image is required.";
  if (form.imageUrl && !form.imageUrl.startsWith("https://i.ibb.co/")) errors.imageUrl = "Image must be an uploaded ImgBB URL.";
  return { errors, examples, minor };
}

export default function AdminCategoriesPage() {
  const [items, setItems] = useState<Category[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | "active" | "inactive">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<Category | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [offerDeactivate, setOfferDeactivate] = useState(false);

  const modalPreviousFocus = useRef<HTMLElement | null>(null);
  const modalFirstFieldRef = useRef<HTMLInputElement | null>(null);
  const formBusy = saving || uploading;

  useEffect(() => {
    if (!formOpen) return;
    modalPreviousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setTimeout(() => modalFirstFieldRef.current?.focus(), 0);
    return () => { modalPreviousFocus.current?.focus(); };
  }, [formOpen]);

  useEffect(() => {
    if (!formOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !formBusy) { setFormOpen(false); setEditing(null); setFormErrors({}); }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formOpen, formBusy]);

  const query = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), limit: "10", sortBy: "createdAt", sortOrder: "desc" });
    if (search.trim()) p.set("search", search.trim());
    if (activeFilter !== "all") p.set("isActive", activeFilter === "active" ? "true" : "false");
    return p.toString();
  }, [page, search, activeFilter]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ListResponse>(`/api/admin/categories?${query}`);
      setItems(res.data);
      setMeta(res.meta);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Failed to load categories.");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { void load(); }, [load]);

  function openCreate() {
    setMode("create"); setEditing(null); setForm(emptyForm); setFormErrors({}); setNotice(null); setFormOpen(true);
  }
  function openEdit(cat: Category) {
    setMode("edit"); setEditing(cat);
    setForm({ name: cat.name, description: cat.description, acceptedExamples: (cat.acceptedExamples || []).join(", "), imageUrl: cat.imageUrl, imageId: cat.imageId || "", priceBdt: toBdt(cat.pricePerKgMinor), isActive: cat.isActive });
    setFormErrors({}); setNotice(null); setFormOpen(true);
  }

  async function handleUpload(file: File | null) {
    if (!file) return;
    setFormErrors((p) => ({ ...p, imageUrl: "" }));
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setFormErrors((p) => ({ ...p, imageUrl: "Only JPG, PNG, or WEBP images are allowed." })); return; }
    if (file.size > 5 * 1024 * 1024) { setFormErrors((p) => ({ ...p, imageUrl: "Image must be 5MB or smaller." })); return; }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("purpose", "category-image");
      fd.append("file", file);
      const res = await apiFetch<UploadResponse>("/api/uploads/image", { method: "POST", body: fd });
      setForm((p) => ({ ...p, imageUrl: res.data.url, imageId: "" }));
    } catch (e) {
      setFormErrors((p) => ({ ...p, imageUrl: e instanceof ApiClientError ? e.message : "Image upload failed." }));
    } finally { setUploading(false); }
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const { errors, examples, minor } = validate(form, mode);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0 || minor === null) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        description: form.description.trim(),
        acceptedExamples: examples,
        imageUrl: form.imageUrl,
        pricePerKgMinor: minor,
        isActive: form.isActive,
      };
      if (form.imageId.trim()) payload.imageId = form.imageId.trim();
      if (mode === "create") {
        await apiFetch<OneResponse>("/api/admin/categories", { method: "POST", body: payload });
        setNotice("Category created.");
      } else if (editing) {
        await apiFetch<OneResponse>(`/api/admin/categories/${editing.id}`, { method: "PATCH", body: payload });
        setNotice("Category updated.");
      }
      setFormOpen(false); setEditing(null); setForm(emptyForm);
      await load();
    } catch (e) {
      setFormErrors({ form: e instanceof ApiClientError ? e.message : "Save failed." });
    } finally { setSaving(false); }
  }

  async function doDelete() {
    if (!confirmDelete || deleteBusy) return;
    setDeleteBusy(true); setDeleteError(null);
    try {
      await apiFetch<unknown>(`/api/admin/categories/${confirmDelete.id}`, { method: "DELETE" });
      setConfirmDelete(null); setOfferDeactivate(false); setNotice("Category deleted.");
      await load();
    } catch (e) {
      if (e instanceof ApiClientError && e.status === 409) {
        setDeleteError(e.message || "Category is used by requests and cannot be deleted. Deactivate it instead.");
        setOfferDeactivate(true);
      } else {
        setDeleteError(e instanceof ApiClientError ? e.message : "Delete failed.");
      }
    } finally { setDeleteBusy(false); }
  }

  async function doDeactivate(cat: Category) {
    setDeleteBusy(true); setDeleteError(null);
    try {
      await apiFetch<OneResponse>(`/api/admin/categories/${cat.id}`, { method: "PATCH", body: { isActive: false } });
      setConfirmDelete(null); setOfferDeactivate(false); setNotice("Category deactivated.");
      await load();
    } catch (e) {
      setDeleteError(e instanceof ApiClientError ? e.message : "Deactivate failed.");
    } finally { setDeleteBusy(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Waste categories</h1>
          <p className="mt-1 text-sm text-slate-600">Manage categories, pricing (BDT), images, and active status.</p>
        </div>
        <Button onClick={openCreate}>Add category</Button>
      </div>

      {notice ? <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Categories</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="flex-1 space-y-1">
              <Label htmlFor="cat-search">Search</Label>
              <Input id="cat-search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search name or description" />
            </div>
            <div className="w-full md:w-48 space-y-1">
              <Label htmlFor="cat-active">Status</Label>
              <select id="cat-active" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={activeFilter} onChange={(e) => { setPage(1); setActiveFilter(e.target.value as "all" | "active" | "inactive"); }}>
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => { setPage(1); setSearch(searchInput); }}>Apply</Button>
              <Button variant="ghost" onClick={() => { setSearchInput(""); setSearch(""); setActiveFilter("all"); setPage(1); }}>Reset</Button>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3" aria-label="Loading categories">
              {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-md bg-slate-100" />)}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-600">No categories found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">Category</th>
                    <th className="px-3 py-2 font-medium">Price (BDT/kg)</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((cat) => (
                    <tr key={cat.id} className="border-b border-slate-100 align-top">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-3">
                          {cat.imageUrl ? <img src={cat.imageUrl} alt={cat.name} className="h-10 w-10 rounded object-cover border border-slate-200" /> : <div className="h-10 w-10 rounded bg-slate-100" />}
                          <div>
                            <p className="font-medium text-slate-900">{cat.name}</p>
                            <p className="max-w-md truncate text-xs text-slate-500">{cat.description}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-700">{toBdt(cat.pricePerKgMinor)}</td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${cat.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{cat.isActive ? "Active" : "Inactive"}</span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-nowrap items-center gap-2">
                          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => openEdit(cat)}><Pencil className="h-4 w-4" aria-hidden="true" />Edit</Button>
                          <Button size="sm" variant="ghost" className="gap-1.5 text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => { setConfirmDelete(cat); setDeleteError(null); setOfferDeactivate(false); }}><Trash2 className="h-4 w-4" aria-hidden="true" />Delete</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">Total: {meta.total} | Page {meta.page} of {Math.max(meta.totalPages, 1)}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
              <Button variant="outline" size="sm" disabled={loading || (meta.totalPages > 0 && page >= meta.totalPages)} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {formOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label={mode === "create" ? "Add category" : "Edit category"}>
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto border-slate-200">
            <CardHeader><CardTitle className="text-base">{mode === "create" ? "Add category" : "Edit category"}</CardTitle></CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={submitForm}>
                {formErrors.form ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formErrors.form}</div> : null}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="cat-name">Name *</Label>
                    <Input ref={modalFirstFieldRef} id="cat-name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} maxLength={80} required />
                    {formErrors.name ? <p className="text-xs text-red-600">{formErrors.name}</p> : null}
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cat-price">Price per kg (BDT) *</Label>
                    <Input id="cat-price" value={form.priceBdt} onChange={(e) => setForm((p) => ({ ...p, priceBdt: e.target.value }))} placeholder="e.g. 15.00" inputMode="decimal" required />
                    <p className="text-xs text-slate-500">Stored as integer poisha (x100).</p>
                    {formErrors.priceBdt ? <p className="text-xs text-red-600">{formErrors.priceBdt}</p> : null}
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cat-desc">Description *</Label>
                  <textarea id="cat-desc" className="min-h-24 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} maxLength={1000} required />
                  {formErrors.description ? <p className="text-xs text-red-600">{formErrors.description}</p> : null}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cat-examples">Accepted examples (comma separated) *</Label>
                  <Input id="cat-examples" value={form.acceptedExamples} onChange={(e) => setForm((p) => ({ ...p, acceptedExamples: e.target.value }))} placeholder="Bottles, containers, bags" required />
                  {formErrors.acceptedExamples ? <p className="text-xs text-red-600">{formErrors.acceptedExamples}</p> : null}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cat-image">Category image {mode === "create" ? "*" : "(optional to replace)"}</Label>
                  <Input id="cat-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void handleUpload(e.target.files?.[0] ?? null)} disabled={uploading} />
                  <p className="text-xs text-slate-500">JPG/PNG/WEBP, max 5MB. Uploaded to ImgBB via server.</p>
                  {uploading ? <p className="text-xs text-emerald-700">Uploading image...</p> : null}
                  {form.imageUrl ? <div className="flex items-center gap-3"><img src={form.imageUrl} alt="Category preview" className="h-16 w-16 rounded border border-slate-200 object-cover" /><span className="break-all text-xs text-slate-500">{form.imageUrl}</span></div> : null}
                  {formErrors.imageUrl ? <p className="text-xs text-red-600">{formErrors.imageUrl}</p> : null}
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))} />
                  Active (visible to public)
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={saving || uploading}>{saving ? "Saving..." : mode === "create" ? "Create category" : "Save changes"}</Button>
                  <Button type="button" variant="outline" disabled={formBusy} onClick={() => { setFormOpen(false); setEditing(null); setFormErrors({}); }}>Cancel</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {confirmDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-lg">
            <h2 className="text-lg font-semibold text-slate-900">Delete category</h2>
            <p className="mt-2 text-sm text-slate-600">Delete <span className="font-medium">{confirmDelete.name}</span>? This cannot be undone.</p>
            {deleteError ? <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{deleteError}</div> : null}
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => { setConfirmDelete(null); setDeleteError(null); setOfferDeactivate(false); }} disabled={deleteBusy}>Cancel</Button>
              {offerDeactivate ? (
                <Button onClick={() => void doDeactivate(confirmDelete)} disabled={deleteBusy}>{deleteBusy ? "Working..." : "Deactivate instead"}</Button>
              ) : (
                <Button className="bg-red-600 hover:bg-red-700" onClick={() => void doDelete()} disabled={deleteBusy}>{deleteBusy ? "Deleting..." : "Delete"}</Button>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}



