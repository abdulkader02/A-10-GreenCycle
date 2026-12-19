"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OperatorRow } from "./page";
import {
  activateOperatorAction,
  createOperatorAction,
  deactivateOperatorAction,
  deleteOperatorAction,
  getOperatorRequestsAction,
  getOperatorUsageAction,
  updateOperatorAction,
  type ActionResult,
} from "./actions";

type ReqRow = { id: string; requestNumber: string; status: string; paymentStatus: string; customerName: string; preferredDate: string | null; createdAt: string | null; finalFeeMinor: number };

export function OperatorsClient({ initialOperators, loadError }: { initialOperators: OperatorRow[]; loadError: string | null }) {
  const router = useRouter();
  const [operators, setOperators] = useState(initialOperators);
  useEffect(() => { setOperators(initialOperators); }, [initialOperators]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(loadError);

  const [showCreate, setShowCreate] = useState(false);
  const [createState, setCreateState] = useState<ActionResult>({ ok: false, message: "" });
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [creating, startCreate] = useTransition();

  const [selected, setSelected] = useState<OperatorRow | null>(null);
  const [requests, setRequests] = useState<ReqRow[]>([]);
  const [usage, setUsage] = useState<{ used: boolean; assignedRequestCount: number; paymentCount: number } | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [editState, setEditState] = useState<ActionResult>({ ok: false, message: "" });
  const [savingEdit, startEdit] = useTransition();
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ kind: "activate" | "deactivate" | "delete"; op: OperatorRow } | null>(null);

  const createPrevFocus = useRef<HTMLElement | null>(null);
  const createFirstFieldRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!showCreate) return;
    createPrevFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setTimeout(() => createFirstFieldRef.current?.focus(), 0);
    function onKeyDown(e: KeyboardEvent) { if (e.key === "Escape" && !creating) setShowCreate(false); }
    window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("keydown", onKeyDown); createPrevFocus.current?.focus(); };
  }, [showCreate, creating]);

  const detailPrevFocus = useRef<HTMLElement | null>(null);
  const detailFirstFieldRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!selected) return;
    detailPrevFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setTimeout(() => detailFirstFieldRef.current?.focus(), 0);
    function onKeyDown(e: KeyboardEvent) { if (e.key === "Escape" && !savingEdit && !confirmAction) setSelected(null); }
    window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("keydown", onKeyDown); detailPrevFocus.current?.focus(); };
  }, [selected, savingEdit, confirmAction]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return operators.filter((op) => {
      if (statusFilter === "active" && op.banned) return false;
      if (statusFilter === "inactive" && !op.banned) return false;
      if (!q) return true;
      return [op.name, op.email, op.phone ?? ""].some((v) => v.toLowerCase().includes(q));
    });
  }, [operators, search, statusFilter]);

  async function openDetail(op: OperatorRow) {
    setSelected(op); setRequests([]); setUsage(null); setEditState({ ok: false, message: "" }); setError(null);
    setDetailBusy(true);
    try {
      const [reqs, usageRes] = await Promise.all([getOperatorRequestsAction(op.id), getOperatorUsageAction(op.id)]);
      setRequests(reqs as ReqRow[]);
      setUsage(usageRes);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load operator details.");
    } finally {
      setDetailBusy(false);
    }
  }

  function onCreate(formData: FormData) {
    setError(null); setNotice(null); setTempPassword(null);
    startCreate(async () => {
      const res = await createOperatorAction({ ok: false, message: "" }, formData);
      setCreateState(res);
      if (res.ok) {
        setNotice("Operator created. Copy the temporary password now; it will not be shown again.");
        setTempPassword(res.tempPassword ?? null);
        setShowCreate(false);
        router.refresh();
      }
    });
  }

  function onEdit(formData: FormData) {
    setError(null); setNotice(null);
    startEdit(async () => {
      const res = await updateOperatorAction({ ok: false, message: "" }, formData);
      setEditState(res);
      if (res.ok) { setNotice("Operator updated."); setSelected(null); router.refresh(); }
    });
  }

  function requestAction(kind: "activate" | "deactivate" | "delete", op: OperatorRow) {
    setConfirmAction({ kind, op });
  }

  async function doAction() {
    if (!confirmAction) return;
    const { kind, op } = confirmAction;
    setActionBusy(kind); setError(null); setNotice(null);
    try {
      const res = kind === "activate" ? await activateOperatorAction(op.id) : kind === "deactivate" ? await deactivateOperatorAction(op.id) : await deleteOperatorAction(op.id);
      if (res.ok) { setNotice(res.message); setSelected(null); setConfirmAction(null); router.refresh(); }
      else { setError(res.message); setConfirmAction(null); }
    } finally {
      setActionBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {notice ? <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">Operator accounts</CardTitle>
          <Button onClick={() => { setShowCreate((v) => !v); setCreateState({ ok: false, message: "" }); }}> {showCreate ? "Close" : "Create operator"} </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="flex-1 space-y-1"><Label htmlFor="op-search">Search</Label><Input id="op-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email, phone" /></div>
            <div className="w-full md:w-48 space-y-1">
              <Label htmlFor="op-status">Status</Label>
              <select id="op-status" className="flex h-10 w-full rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}>
                <option value="all">All</option><option value="active">Active</option><option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {showCreate ? (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Create operator">
              <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto border-slate-200">
                <CardHeader><CardTitle className="text-base">Create operator</CardTitle></CardHeader>
                <CardContent>
                  <form action={onCreate} className="space-y-3">
                    {createState.message && !createState.ok ? <p className="text-sm text-red-600">{createState.message}</p> : null}
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="space-y-1"><Label htmlFor="c-name">Name</Label><Input ref={createFirstFieldRef} id="c-name" name="name" required minLength={2} maxLength={100} /></div>
                      <div className="space-y-1"><Label htmlFor="c-email">Email</Label><Input id="c-email" name="email" type="email" required /></div>
                      <div className="space-y-1"><Label htmlFor="c-phone">Phone</Label><Input id="c-phone" name="phone" required placeholder="+8801XXXXXXXXX" /></div>
                      <div className="space-y-1"><Label htmlFor="c-pass">Temporary password</Label><Input id="c-pass" name="password" type="text" required minLength={8} maxLength={128} /></div>
                    </div>
                    <p className="text-xs text-slate-500">The temporary password will be shown once after creation. It is not stored in plain text.</p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" disabled={creating}>{creating ? "Creating..." : "Create operator"}</Button>
                      <Button type="button" variant="outline" disabled={creating} onClick={() => setShowCreate(false)}>Cancel</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </div>
          ) : null}

          {tempPassword ? (
            <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <p className="font-medium">Temporary password (show once)</p>
              <p className="mt-1 font-mono break-all">{tempPassword}</p>
              <p className="mt-2 text-xs">Copy it now. This value is not saved and will disappear on refresh.</p>
            </div>
          ) : null}

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-600"><tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Assigned</th><th className="px-3 py-2">Actions</th></tr></thead>
              <tbody>
                {filtered.map((op) => (
                  <tr key={op.id} className="border-b border-slate-100">
                    <td className="px-3 py-3"><p className="font-medium text-slate-900">{op.name}</p><p className="text-xs text-slate-500">{op.phone || "No phone"}</p></td>
                    <td className="px-3 py-3 text-slate-700">{op.email}</td>
                    <td className="px-3 py-3"><span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${op.banned ? "bg-slate-100 text-slate-700" : "bg-emerald-100 text-emerald-800"}`}>{op.banned ? "Inactive" : "Active"}</span></td>
                    <td className="px-3 py-3 text-slate-700">{op.stats.assignedTotal}</td>
                    <td className="px-3 py-3"><Button size="sm" variant="outline" className="gap-1.5" onClick={() => void openDetail(op)}><Eye className="h-4 w-4" aria-hidden="true" />View</Button></td>
                  </tr>
                ))}
                {filtered.length === 0 ? <tr><td className="px-3 py-6 text-sm text-slate-500" colSpan={5}>No operators found.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {selected ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label={`Operator details: ${selected.name}`}> 
          <Card className="w-full max-w-4xl max-h-[90vh] overflow-y-auto border-slate-200">
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <CardTitle className="text-base">Operator details: {selected.name}</CardTitle>
              <Button variant="outline" size="sm" disabled={savingEdit} onClick={() => setSelected(null)}>Close</Button>
            </CardHeader>
            <CardContent className="space-y-5">
            {detailBusy ? <div className="h-20 animate-pulse rounded-md bg-slate-100" /> : null}
            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-md border border-slate-200 p-3 text-sm"><p className="text-slate-500">Assigned total</p><p className="text-lg font-semibold text-slate-900">{selected.stats.assignedTotal}</p></div>
              <div className="rounded-md border border-slate-200 p-3 text-sm"><p className="text-slate-500">Active assigned</p><p className="text-lg font-semibold text-slate-900">{selected.stats.activeAssigned}</p></div>
              <div className="rounded-md border border-slate-200 p-3 text-sm"><p className="text-slate-500">Completed</p><p className="text-lg font-semibold text-slate-900">{selected.stats.completedAssigned}</p></div>
            </div>

            <form action={onEdit} className="space-y-3 rounded-lg border border-slate-200 p-4">
              <h3 className="font-medium text-slate-900">Update operator</h3>
              {editState.message ? <p className={`text-sm ${editState.ok ? "text-emerald-700" : "text-red-600"}`}>{editState.message}</p> : null}
              <input type="hidden" name="userId" value={selected.id} />
              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-1"><Label htmlFor="e-name">Name</Label><Input ref={detailFirstFieldRef} id="e-name" name="name" defaultValue={selected.name} required minLength={2} maxLength={100} /></div>
                <div className="space-y-1"><Label htmlFor="e-phone">Phone</Label><Input id="e-phone" name="phone" defaultValue={selected.phone ?? ""} /></div>
                <div className="space-y-1"><Label htmlFor="e-image">Image URL (optional)</Label><Input id="e-image" name="image" defaultValue={selected.image ?? ""} placeholder="https://i.ibb.co/..." /></div>
              </div>
              <p className="text-xs text-slate-500">Email/role/password cannot be changed here.</p>
              <div className="flex flex-wrap gap-2"><Button type="submit" disabled={savingEdit}>{savingEdit ? "Saving..." : "Save changes"}</Button><Button type="button" variant="outline" disabled={savingEdit} onClick={() => setSelected(null)}>Cancel</Button></div>
            </form>

            <div className="flex flex-wrap gap-2">
              {selected.banned ? (
                <Button variant="outline" disabled={actionBusy !== null} onClick={() => requestAction("activate", selected)}>{actionBusy === "activate" ? "Working..." : "Reactivate"}</Button>
              ) : (
                <Button variant="outline" disabled={actionBusy !== null} onClick={() => requestAction("deactivate", selected)}>{actionBusy === "deactivate" ? "Working..." : "Deactivate"}</Button>
              )}
              <Button variant="ghost" className="text-red-700 hover:bg-red-50 hover:text-red-800" disabled={actionBusy !== null || (usage?.used === true)} onClick={() => requestAction("delete", selected)}>
                {actionBusy === "delete" ? "Deleting..." : "Delete"}
              </Button>
              {usage?.used ? <p className="self-center text-xs text-amber-700">Delete blocked: operator has assigned requests/payment records. Deactivate instead.</p> : null}
            </div>

            <div>
              <h3 className="font-medium text-slate-900">Assigned requests</h3>
              {requests.length === 0 ? <p className="mt-2 text-sm text-slate-500">No assigned requests found.</p> : (
                <div className="mt-2 overflow-x-auto">
                  <table className="min-w-full text-left text-sm"><thead className="border-b border-slate-200 text-slate-600"><tr><th className="px-2 py-2">Request</th><th className="px-2 py-2">Customer</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Payment</th><th className="px-2 py-2">Preferred date</th></tr></thead>
                    <tbody>{requests.map((r) => (<tr key={r.id} className="border-b border-slate-100"><td className="px-2 py-2 font-medium text-slate-900">{r.requestNumber}</td><td className="px-2 py-2">{r.customerName}</td><td className="px-2 py-2">{r.status}</td><td className="px-2 py-2">{r.paymentStatus}</td><td className="px-2 py-2">{r.preferredDate || "—"}</td></tr>))}</tbody>
                  </table>
                </div>
              )}
            </div>
          </CardContent>
          </Card>
        </div>
      ) : null}

      <ConfirmDialog
        open={!!confirmAction}
        title={confirmAction?.kind === "delete" ? "Delete operator" : confirmAction?.kind === "deactivate" ? "Deactivate operator" : "Reactivate operator"}
        description={confirmAction?.kind === "delete" ? "Delete this operator? This cannot be undone." : confirmAction?.kind === "deactivate" ? "Deactivate this operator? They will be signed out and blocked." : "Reactivate this operator?"}
        confirmLabel={confirmAction?.kind === "delete" ? "Delete" : confirmAction?.kind === "deactivate" ? "Deactivate" : "Reactivate"}
        confirmVariant={confirmAction?.kind === "activate" ? "default" : "destructive"}
        busy={actionBusy !== null}
        onConfirm={() => void doAction()}
        onCancel={() => { if (actionBusy === null) setConfirmAction(null); }}
      />
    </div>
  );
}





