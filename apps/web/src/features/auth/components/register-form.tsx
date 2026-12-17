"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { registerSchema, type RegisterInput } from "@greencycle/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { safeNextPath } from "@/lib/auth-redirect";
import { getAuthErrorMessage } from "../error-messages";
import { GoogleSignInButton } from "./google-sign-in-button";

export function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const nextPath = rawNext ? safeNextPath(rawNext, "") : "";
  const [rootError, setRootError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", phone: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setRootError("");
    try {
      const result = await authClient.signUp.email({
        name: values.name,
        email: values.email,
        phone: values.phone,
        password: values.password,
      });

      if (result.error) {
        setRootError(
          getAuthErrorMessage(result.error, "Unable to create your account. Please try again."),
        );
        return;
      }

      router.replace(safeNextPath(nextPath, "/dashboard"));
      router.refresh();
    } catch {
      setRootError("Unable to reach the server. Please check your connection and try again.");
    }
  });

  const loginHref = nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login";

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Create your account</h1>
        <p className="text-sm text-slate-600">
          Join GreenCycle to schedule waste pickups and track recycling.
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
          <Label htmlFor="register-name">Full name</Label>
          <Input
            id="register-name"
            type="text"
            autoComplete="name"
            placeholder="Ayesha Rahman"
            aria-invalid={errors.name ? "true" : undefined}
            aria-describedby={errors.name ? "register-name-error" : undefined}
            disabled={isSubmitting}
            {...register("name")}
          />
          {errors.name ? (
            <p id="register-name-error" className="text-sm text-red-600">
              {errors.name.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="register-email">Email</Label>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={errors.email ? "true" : undefined}
            aria-describedby={errors.email ? "register-email-error" : undefined}
            disabled={isSubmitting}
            {...register("email")}
          />
          {errors.email ? (
            <p id="register-email-error" className="text-sm text-red-600">
              {errors.email.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="register-phone">Phone number</Label>
          <Input
            id="register-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+8801712345678"
            aria-invalid={errors.phone ? "true" : undefined}
            aria-describedby={
              errors.phone ? "register-phone-error" : "register-phone-hint"
            }
            disabled={isSubmitting}
            {...register("phone")}
          />
          {errors.phone ? (
            <p id="register-phone-error" className="text-sm text-red-600">
              {errors.phone.message}
            </p>
          ) : (
            <p id="register-phone-hint" className="text-xs text-slate-500">
              Used by the collection team to coordinate your pickup.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="register-password">Password</Label>
          <Input
            id="register-password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            aria-invalid={errors.password ? "true" : undefined}
            aria-describedby={
              errors.password ? "register-password-error" : "register-password-hint"
            }
            disabled={isSubmitting}
            {...register("password")}
          />
          {errors.password ? (
            <p id="register-password-error" className="text-sm text-red-600">
              {errors.password.message}
            </p>
          ) : (
            <p id="register-password-hint" className="text-xs text-slate-500">
              Use 8-128 characters. You will be signed in as a customer.
            </p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Creating account..." : "Create account"}
        </Button>
      </form>

      <div className="relative text-center text-xs uppercase tracking-wide text-slate-500">
        <span className="bg-white px-2">or</span>
        <span className="absolute left-0 top-1/2 -z-10 h-px w-full bg-emerald-100" aria-hidden="true" />
      </div>

      <GoogleSignInButton disabled={isSubmitting} onError={setRootError} />
      <p className="text-center text-xs text-slate-500">
        Google sign-in creates a customer account. You can add your phone number on the next step.
      </p>

      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link
          href={loginHref}
          className="font-medium text-emerald-700 underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
