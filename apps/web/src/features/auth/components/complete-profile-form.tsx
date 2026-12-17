"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { completeProfilePhoneSchema, type CompleteProfilePhoneInput } from "@greencycle/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { roleHomePath, safeNextPath } from "@/lib/auth-redirect";
import { getAuthErrorMessage } from "../error-messages";

interface CompleteProfileFormProps {
  role: string | null | undefined;
  nextPath: string | null;
}

export function CompleteProfileForm({ role, nextPath }: CompleteProfileFormProps) {
  const router = useRouter();
  const [rootError, setRootError] = useState("");
  const fallback = roleHomePath(role);
  const destination = safeNextPath(nextPath, fallback);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CompleteProfilePhoneInput>({
    resolver: zodResolver(completeProfilePhoneSchema),
    defaultValues: { phone: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setRootError("");
    try {
      const result = await authClient.updateUser({ phone: values.phone });
      if (result.error) {
        setRootError(
          getAuthErrorMessage(result.error, "Unable to save your phone number. Please try again."),
        );
        return;
      }
      router.replace(destination);
      router.refresh();
    } catch {
      setRootError("Unable to reach the server. Please check your connection and try again.");
    }
  });

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Add your phone number
        </h1>
        <p className="text-sm text-slate-600">
          Google doesn&apos;t share a phone number with GreenCycle. Add one so the collection team
          can coordinate your pickups.
        </p>
      </div>

      {rootError ? (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {rootError}
        </div>
      ) : null}

      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="complete-phone">Phone number</Label>
          <Input
            id="complete-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+8801712345678"
            aria-invalid={errors.phone ? "true" : undefined}
            aria-describedby={
              errors.phone ? "complete-phone-error" : "complete-phone-hint"
            }
            disabled={isSubmitting}
            {...register("phone")}
          />
          {errors.phone ? (
            <p id="complete-phone-error" className="text-sm text-red-600">
              {errors.phone.message}
            </p>
          ) : (
            <p id="complete-phone-hint" className="text-xs text-slate-500">
              You&apos;ll need a valid phone number before requesting a pickup.
            </p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : "Save phone number"}
        </Button>
      </form>

      <p className="text-center text-sm text-slate-600">
        <a
          href={destination}
          className="font-medium text-emerald-700 underline-offset-4 hover:underline"
        >
          Skip for now
        </a>
      </p>
    </div>
  );
}
