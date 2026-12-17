"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { loginSchema, type LoginInput } from "@greencycle/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { completeProfileHref, roleHomePath, safeNextPath } from "@/lib/auth-redirect";
import { getAuthErrorMessage } from "../error-messages";
import { GoogleSignInButton } from "./google-sign-in-button";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const nextPath = rawNext ? safeNextPath(rawNext, "") : "";
  const [rootError, setRootError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setRootError("");
    try {
      const result = await authClient.signIn.email({
        email: values.email,
        password: values.password,
      });

      if (result.error) {
        setRootError(getAuthErrorMessage(result.error, "Unable to sign in. Please try again."));
        return;
      }

      const session = await authClient.getSession();
      const user = session.data?.user as
        | { role?: string | null; phone?: string | null }
        | undefined;
      const fallback = roleHomePath(user?.role);
      const destination = safeNextPath(nextPath, fallback);
      const target = !user?.phone ? completeProfileHref(destination) : destination;

      router.replace(target);
      router.refresh();
    } catch {
      setRootError("Unable to reach the server. Please check your connection and try again.");
    }
  });

  const registerHref = nextPath ? `/register?next=${encodeURIComponent(nextPath)}` : "/register";

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h1>
        <p className="text-sm text-slate-600">Sign in to manage your pickups and recycling.</p>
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
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={errors.email ? "true" : undefined}
            aria-describedby={errors.email ? "login-email-error" : undefined}
            disabled={isSubmitting}
            {...register("email")}
          />
          {errors.email ? (
            <p id="login-email-error" className="text-sm text-red-600">
              {errors.email.message}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="login-password">Password</Label>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            aria-invalid={errors.password ? "true" : undefined}
            aria-describedby={errors.password ? "login-password-error" : undefined}
            disabled={isSubmitting}
            {...register("password")}
          />
          {errors.password ? (
            <p id="login-password-error" className="text-sm text-red-600">
              {errors.password.message}
            </p>
          ) : null}
        </div>

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Signing in..." : "Sign in"}
        </Button>
      </form>

      <div className="relative text-center text-xs uppercase tracking-wide text-slate-500">
        <span className="bg-white px-2">or</span>
        <span className="absolute left-0 top-1/2 -z-10 h-px w-full bg-emerald-100" aria-hidden="true" />
      </div>

      <GoogleSignInButton disabled={isSubmitting} onError={setRootError} />

      <p className="text-center text-sm text-slate-600">
        New to GreenCycle?{" "}
        <Link
          href={registerHref}
          className="font-medium text-emerald-700 underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
