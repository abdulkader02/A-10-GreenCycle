"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Area = { id: string; name: string; city: string; description?: string; isActive: boolean; usageCount?: number };
type ListResponse = { success: true; data: Area[]; meta: { page: number; limit: number; total: number; totalPages: number } };
type OneResponse = { success: true; data: Area };
type FormState = { name: string; city: string; description: string; isActive: boolean };
const emptyForm: FormState = { name: "", city: "", description: "", isActive: true };

function validate(form: FormState) {
  const errors: Record<string, string> = {};
  if (form.name.trim().length < 2 || form.name.trim().length > 80) errors.name = "Name must be 2-80 characters.";
  if (form.city.trim().length < 2 || form.city.trim().length > 80) errors.city = "City must be 2-80 characters.";
  if (form.description.trim().length > 500) errors.description = "Description must be 500 characters or less.";
  return errors;
}

export default function AdminAreasPage() {
  const [items, setItems] = useState<Area[]>([]);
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
  const [editing, setEditing] = useState<Area | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<Area | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [offerDeactivate, setOfferDeactivate] = useState(false);

  const modalPreviousFocus = useRef<HTMLElement | null>(null);
  const modalFirstFieldRef = useRef<HTMLInputElement | null>(null);
  const formBusy = saving;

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
    setLoading(true); setError(null);
    try {
      const res = await apiFetch<ListResponse>(`/api/admin/areas?${query}`);
      setItems(res.data); setMeta(res.meta);
    } catch (e) { setError(e instanceof ApiClientError ? e.message : "Failed to load service areas."); }
    finally { setLoading(false); }
  }, [query]);
  useEffect(() => { void load(); }, [load]);

  function openCreate() { setMode("create"); setEditing(null); setForm(emptyForm); setFormErrors({}); setNotice(null); setFormOpen(true); }
  function openEdit(item: Area) { setMode("edit"); setEditing(item); setForm({ name: item.name, city: item.city, description: item.description || "", isActive: item.isActive }); setFormErrors({}); setNotice(null); setFormOpen(true); }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault(); setNotice(null);
    const errors = validate(form); setFormErrors(errors); if (Object.keys(errors).length > 0) return;
    setSaving(true);
    try {
      const payload = { name: form.name.trim(), city: form.city.trim(), description: form.description.trim(), isActive: form.isActive };
      if (mode === "create") { await apiFetch<OneResponse>("/api/admin/areas", { method: "POST", body: payload }); setNotice("Service area created."); }
      else if (editing) { await apiFetch<OneResponse>(`/api/admin/areas/${editing.id}`, { method: "PATCH", body: payload }); setNotice("Service area updated."); }
      setFormOpen(false); setEditing(null); setForm(emptyForm); await load();
    } catch (e) { setFormErrors({ form: e instanceof ApiClientError ? e.message : "Save failed." }); }
    finally { setSaving(false); }
  }

  async function doDelete() {
    if (!confirmDelete || deleteBusy) return;
    setDeleteBusy(true); setDeleteError(null);
    try { await apiFetch<unknown>(`/api/admin/areas/${confirmDelete.id}`, { method: "DELETE" }); setConfirmDelete(null); setOfferDeactivate(false); setNotice("Service area deleted."); await load(); }
    catch (e) {
      if (e instanceof ApiClientError && e.status === 409) { setDeleteError(e.message || "Service area is used by requests and cannot be deleted. Deactivate it instead."); setOfferDeactivate(true); }
      else setDeleteError(e instanceof ApiClientError ? e.message : "Delete failed.");
    } finally { setDeleteBusy(false); }
  }
  async function doDeactivate(item: Area) {
    setDeleteBusy(true); setDeleteError(null);
    try { await apiFetch<OneResponse>(`/api/admin/areas/${item.id}`, { method: "PATCH", body: { isActive: false } }); setConfirmDelete(null); setOfferDeactivate(false); setNotice("Service area deactivated."); await load(); }
    catch (e) { setDeleteError(e instanceof ApiClientError ? e.message : "Deactivate failed."); }
    finally { setDeleteBusy(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Service areas</h1>
          <p className="mt-1 text-sm text-slate-600">Manage pickup service areas and active status.</p>
        </div>
        <Button onClick={openCreate}>Add area</Button>
      </div>

      {notice ? <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      <Card>
        <CardHeader><CardTitle className="text-base">Areas</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="flex-1 space-y-1"><Label htmlFor="area-search">Search</Label><Input id="area-search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search name, city, description" /></div>
            <div className="w-full md:w-48 space-y-1">
              <Label htmlFor="area-active">Status</Label>
              <select id="area-active" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={activeFilter} onChange={(e) => { setPage(1); setActiveFilter(e.target.value as "all" | "active" | "inactive"); }}>
                <option value="all">All</option><option value="active">Active</option><option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="flex gap-2"><Button variant="outline" onClick={() => { setPage(1); setSearch(searchInput); }}>Apply</Button><Button variant="ghost" onClick={() => { setSearchInput(""); setSearch(""); setActiveFilter("all"); setPage(1); }}>Reset</Button></div>
          </div>

          {loading ? (<div className="space-y-3" aria-label="Loading areas">{[1,2,3].map((i) => <div key={i} className="h-14 animate-pulse rounded-md bg-slate-100" />)}</div>) : items.length === 0 ? (
            <div className="rounded-md border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-600">No service areas found.</div>
          ) : (
            <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="border-b border-slate-200 text-slate-600"><tr><th className="px-3 py-2 font-medium">Name</th><th className="px-3 py-2 font-medium">City</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Actions</th></tr></thead><tbody>
              {items.map((item) => (<tr key={item.id} className="border-b border-slate-100 align-top">
                <td className="px-3 py-3"><p className="font-medium text-slate-900">{item.name}</p>{item.description ? <p className="max-w-md truncate text-xs text-slate-500">{item.description}</p> : null}</td>
                <td className="px-3 py-3 text-slate-700">{item.city}</td>
                <td className="px-3 py-3"><span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${item.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{item.isActive ? "Active" : "Inactive"}</span></td>
                <td className="px-3 py-3"><div className="flex flex-nowrap items-center gap-2"><Button size="sm" variant="outline" className="gap-1.5" onClick={() => openEdit(item)}><Pencil className="h-4 w-4" aria-hidden="true" />Edit</Button><Button size="sm" variant="ghost" className="gap-1.5 text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => { setConfirmDelete(item); setDeleteError(null); setOfferDeactivate(false); }}><Trash2 className="h-4 w-4" aria-hidden="true" />Delete</Button></div></td>
              </tr>))}
            </tbody></table></div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">Total: {meta.total} | Page {meta.page} of {Math.max(meta.totalPages, 1)}</p>
            <div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button><Button variant="outline" size="sm" disabled={loading || (meta.totalPages > 0 && page >= meta.totalPages)} onClick={() => setPage((p) => p + 1)}>Next</Button></div>
          </div>
        </CardContent>
      </Card>

      {formOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label={mode === "create" ? "Add service area" : "Edit service area"}>
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto border-slate-200">
            <CardHeader><CardTitle className="text-base">{mode === "create" ? "Add service area" : "Edit service area"}</CardTitle></CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={submitForm}>
                {formErrors.form ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formErrors.form}</div> : null}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1"><Label htmlFor="area-name">Name *</Label><Input ref={modalFirstFieldRef} id="area-name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} maxLength={80} required />{formErrors.name ? <p className="text-xs text-red-600">{formErrors.name}</p> : null}</div>
                  <div className="space-y-1"><Label htmlFor="area-city">City *</Label><Input id="area-city" value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} maxLength={80} required />{formErrors.city ? <p className="text-xs text-red-600">{formErrors.city}</p> : null}</div>
                </div>
                <div className="space-y-1"><Label htmlFor="area-desc">Description</Label><textarea id="area-desc" className="min-h-24 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} maxLength={500} />{formErrors.description ? <p className="text-xs text-red-600">{formErrors.description}</p> : null}</div>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))} />Active (visible for pickup selection)</label>
                <div className="flex flex-wrap gap-2"><Button type="submit" disabled={saving}>{saving ? "Saving..." : mode === "create" ? "Create area" : "Save changes"}</Button><Button type="button" variant="outline" disabled={formBusy} onClick={() => { setFormOpen(false); setEditing(null); setFormErrors({}); }}>Cancel</Button></div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {confirmDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4"><div className="w-full max-w-md rounded-xl bg-white p-6 shadow-lg">
          <h2 className="text-lg font-semibold text-slate-900">Delete service area</h2>
          <p className="mt-2 text-sm text-slate-600">Delete <span className="font-medium">{confirmDelete.name}</span>? This cannot be undone.</p>
          {deleteError ? <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{deleteError}</div> : null}
          <div className="mt-5 flex flex-wrap gap-2"><Button variant="outline" onClick={() => { setConfirmDelete(null); setDeleteError(null); setOfferDeactivate(false); }} disabled={deleteBusy}>Cancel</Button>{offerDeactivate ? <Button onClick={() => void doDeactivate(confirmDelete)} disabled={deleteBusy}>{deleteBusy ? "Working..." : "Deactivate instead"}</Button> : <Button className="bg-red-600 hover:bg-red-700" onClick={() => void doDelete()} disabled={deleteBusy}>{deleteBusy ? "Deleting..." : "Delete"}</Button>}</div>
        </div></div>
      ) : null}
    </div>
  );
}



