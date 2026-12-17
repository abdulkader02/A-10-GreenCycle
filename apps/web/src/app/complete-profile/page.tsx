import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Leaf } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { CompleteProfileForm } from "@/features/auth/components/complete-profile-form";
import { auth } from "@/lib/auth";
import { roleHomePath, safeNextPath } from "@/lib/auth-redirect";

export const metadata: Metadata = {
  title: "Complete your profile — GreenCycle",
};

interface CompleteProfilePageProps {
  searchParams: Promise<{ next?: string | string[] }>;
}

export default async function CompleteProfilePage({ searchParams }: CompleteProfilePageProps) {
  const params = await searchParams;
  const rawNext = typeof params.next === "string" ? params.next : null;
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/login?next=%2Fcomplete-profile");
  }

  const home = roleHomePath(session.user.role);
  const safeNext = rawNext ? safeNextPath(rawNext, "") : "";
  const destination = safeNext && !safeNext.startsWith("/complete-profile") ? safeNext : home;
  const phone = (session.user as { phone?: string | null }).phone;

  if (phone) {
    redirect(destination);
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-emerald-50/40 px-4 py-10 sm:px-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2 text-emerald-700">
          <Leaf className="h-5 w-5" aria-hidden="true" />
          <span className="text-base font-semibold uppercase tracking-wider">GreenCycle</span>
        </div>
        <Card>
          <CardContent className="p-6 sm:p-8">
            <CompleteProfileForm role={session.user.role} nextPath={destination} />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
