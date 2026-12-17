import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = {
  title: "Sign in — GreenCycle",
};

export default function LoginPage() {
  return (
    <Suspense
      fallback={<div className="h-80 animate-pulse rounded-md bg-emerald-50" aria-hidden="true" />}
    >
      <LoginForm />
    </Suspense>
  );
}
