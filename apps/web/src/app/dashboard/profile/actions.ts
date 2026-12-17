"use server";

import { revalidatePath } from "next/cache";
import { updateOwnProfile, type ProfileActionState } from "@/lib/profile-actions";

export async function updateCustomerProfileAction(_prev: ProfileActionState, formData: FormData): Promise<ProfileActionState> {
  const name = String(formData.get("name") ?? "");
  const phone = String(formData.get("phone") ?? "");
  const image = String(formData.get("image") ?? "");
  const result = await updateOwnProfile({ name, phone: phone || undefined, image: image || undefined });
  if (result.ok) revalidatePath("/dashboard/profile");
  return result;
}
