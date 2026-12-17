"use server";

import { revalidatePath } from "next/cache";
import { registerSchema, updateProfileSchema } from "@greencycle/shared";
import { getServerSession } from "@/lib/auth-guard";
import { getIdentityAdminService } from "@/lib/identity-service";
import { adminApiFetch } from "@/lib/admin-api";

export type ActionResult = { ok: boolean; message: string; tempPassword?: string };

async function requireAdmin() {
  const session = await getServerSession();
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!session?.user?.id || role !== "admin") {
    throw new Error("Forbidden");
  }
  return session;
}

function pickProfile(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if ("name" in src) out.name = src.name;
  if ("phone" in src) out.phone = src.phone;
  if ("image" in src) out.image = src.image;
  return out;
}

export async function createOperatorAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    await requireAdmin();
    const raw = {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      password: String(formData.get("password") ?? ""),
    };
    // Never log raw/password.
    const parsed = registerSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid operator data." };
    }

    await getIdentityAdminService().createUser({
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
      phone: parsed.data.phone,
      role: "operator",
    });
    revalidatePath("/admin/operators");
    // Show password once to admin UI state only; never log/store it.
    return { ok: true, message: "Operator created.", tempPassword: parsed.data.password };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not create operator.";
    if (msg.includes("already exists")) return { ok: false, message: "A user with this email already exists." };
    return { ok: false, message: "Could not create operator." };
  }
}

export async function updateOperatorAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    await requireAdmin();
    const userId = String(formData.get("userId") ?? "");
    const picked = pickProfile({
      name: String(formData.get("name") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      image: String(formData.get("image") ?? ""),
    });
    const parsed = updateProfileSchema.safeParse(picked);
    if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid profile data." };
    await getIdentityAdminService().updateProfile(userId, parsed.data);
    revalidatePath("/admin/operators");
    return { ok: true, message: "Operator updated." };
  } catch {
    return { ok: false, message: "Could not update operator." };
  }
}

export async function deactivateOperatorAction(userId: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    await getIdentityAdminService().deactivateOperator(userId);
    revalidatePath("/admin/operators");
    return { ok: true, message: "Operator deactivated." };
  } catch {
    return { ok: false, message: "Could not deactivate operator." };
  }
}

export async function activateOperatorAction(userId: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    await getIdentityAdminService().activateOperator(userId);
    revalidatePath("/admin/operators");
    return { ok: true, message: "Operator reactivated." };
  } catch {
    return { ok: false, message: "Could not reactivate operator." };
  }
}

export async function deleteOperatorAction(userId: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    // Usage check in Express is the source of truth. Re-check immediately before delete.
    // RACE WINDOW: a request/payment can be created between this check and identity delete.
    // Stage 9/10 must not assume this window is closed; enforce stronger guard/transaction if needed.
    const usage = await adminApiFetch<{ used: boolean; assignedRequestCount: number; paymentCount: number }>(
      `/api/admin/operators/${encodeURIComponent(userId)}/usage`,
    );
    if (usage.used) {
      return { ok: false, message: `Cannot delete operator: ${usage.assignedRequestCount} assigned request(s), ${usage.paymentCount} related payment record(s). Deactivate instead.` };
    }
    await getIdentityAdminService().deleteOperator(userId);
    revalidatePath("/admin/operators");
    return { ok: true, message: "Operator deleted." };
  } catch {
    return { ok: false, message: "Could not delete operator." };
  }
}

export async function getOperatorUsageAction(userId: string) {
  await requireAdmin();
  return adminApiFetch<{ used: boolean; assignedRequestCount: number; paymentCount: number }>(`/api/admin/operators/${encodeURIComponent(userId)}/usage`);
}

export async function getOperatorRequestsAction(userId: string) {
  await requireAdmin();
  return adminApiFetch<Array<{ id: string; requestNumber: string; status: string; paymentStatus: string; customerName: string; preferredDate: string | null; createdAt: string | null; finalFeeMinor: number }>>(
    `/api/admin/operators/${encodeURIComponent(userId)}/requests?limit=20&page=1`,
  );
}

export async function listOperatorsForAdmin() {
  await requireAdmin();
  return adminApiFetch<Array<{ id: string; name: string; email: string; phone: string | null; image: string | null; banned: boolean; createdAt: string | null; stats: { assignedTotal: number; activeAssigned: number; completedAssigned: number } }>>(
    "/api/admin/operators?limit=100&page=1&sortBy=createdAt&sortOrder=desc",
  );
}
