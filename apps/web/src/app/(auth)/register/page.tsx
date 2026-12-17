import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterForm } from "@/features/auth/components/register-form";

export const metadata: Metadata = {
  title: "Create account — GreenCycle",
};

export default function RegisterPage() {
  return (
    <Suspense
      fallback={<div className="h-96 animate-pulse rounded-md bg-emerald-50" aria-hidden="true" />}
    >
      <RegisterForm />
    </Suspense>
  );
}
