import "server-only";
import { updateProfileSchema } from "@greencycle/shared";
import { getServerSession } from "./auth-guard";
import { getIdentityAdminService } from "./identity-service";

export type ProfileActionState = { ok: boolean; message: string };

function pickProfileFields(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if ("name" in src) out.name = src.name;
  if ("phone" in src) out.phone = src.phone;
  if ("image" in src) out.image = src.image;
  return out;
}

export async function updateOwnProfile(input: unknown): Promise<ProfileActionState> {
  const session = await getServerSession();
  if (!session?.user?.id) return { ok: false, message: "You must be signed in." };

  const picked = pickProfileFields(input);
  const parsed = updateProfileSchema.safeParse(picked);
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message ?? "Invalid profile data.";
    return { ok: false, message: first };
  }

  try {
    await getIdentityAdminService().updateProfile(session.user.id, parsed.data);
    return { ok: true, message: "Profile updated." };
  } catch {
    return { ok: false, message: "Could not update profile. Please try again." };
  }
}
