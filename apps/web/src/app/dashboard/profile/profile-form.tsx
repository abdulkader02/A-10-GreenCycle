/* eslint-disable @next/next/no-img-element */
"use client";

import { useActionState, useRef, useState } from "react";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateCustomerProfileAction } from "./actions";

type Props = { name: string; email: string; phone: string; image: string };

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials = parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
  return initials || "?";
}

export function ProfileForm({ name, email, phone, image }: Props) {
  const [state, formAction, pending] = useActionState(updateCustomerProfileAction, { ok: false, message: "" });
  const [imageUrl, setImageUrl] = useState(image);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function onFile(file: File | null) {
    if (!file) return;
    setFileName(file.name);
    setUploadError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setUploadError("Only JPG, PNG, or WEBP images are allowed."); return; }
    if (file.size > 5 * 1024 * 1024) { setUploadError("Image must be 5MB or smaller."); return; }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("purpose", "profile-image");
      fd.append("file", file);
      const res = await apiFetch<{ success: true; data: { url: string } }>("/api/uploads/image", { method: "POST", body: fd });
      setImageUrl(res.data.url);
    } catch (e) {
      setUploadError(e instanceof ApiClientError ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Profile details</CardTitle></CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-4">
          {state.message ? (
            <div className={`rounded-md border px-3 py-2 text-sm ${state.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{state.message}</div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="photo">Profile photo (optional)</Label>
            <div className="flex items-center gap-4">
              {imageUrl ? (
                <img src={imageUrl} alt="Profile preview" className="h-24 w-24 rounded-full border border-slate-200 object-cover" />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded-full bg-emerald-100 text-xl font-semibold text-emerald-800" aria-label="No profile photo">
                  {getInitials(name)}
                </div>
              )}
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  id="photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
                  disabled={uploading}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                    Upload image
                  </Button>
                  {fileName ? <span className="text-sm text-slate-600">{fileName}</span> : null}
                </div>
                <p className="text-xs text-slate-500">JPG, PNG, or WEBP, max 5 MB.</p>
                {uploading ? <p className="text-xs text-emerald-700">Uploading image...</p> : null}
                {uploadError ? <p className="text-xs text-red-600">{uploadError}</p> : null}
              </div>
            </div>
            <input type="hidden" name="image" value={imageUrl} />
          </div>

          <div className="space-y-1">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" defaultValue={name} required minLength={2} maxLength={100} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="email">Email (cannot be changed)</Label>
            <Input id="email" value={email} readOnly disabled className="bg-slate-50" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" name="phone" defaultValue={phone} placeholder="+8801XXXXXXXXX" />
          </div>
          <Button type="submit" disabled={pending || uploading}>{pending ? "Saving..." : "Save profile"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
