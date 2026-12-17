import { Leaf } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { auth } from "@/lib/auth";
import { completeProfileHref, roleHomePath } from "@/lib/auth-redirect";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (session) {
    const home = roleHomePath(session.user.role);
    const phone = (session.user as { phone?: string | null }).phone;
    redirect(phone ? home : completeProfileHref(home));
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-emerald-50/40 px-4 py-10 sm:px-6">
      <div className="w-full max-w-md space-y-6">
        <Link
          href="/"
          className="flex items-center justify-center gap-2 text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-4 rounded-md"
        >
          <Leaf className="h-5 w-5" aria-hidden="true" />
          <span className="text-base font-semibold uppercase tracking-wider">GreenCycle</span>
        </Link>

        <Card>
          <CardContent className="p-6 sm:p-8">{children}</CardContent>
        </Card>

        <p className="text-center text-xs text-slate-500">
          Smart waste collection &amp; recycling for your community.
        </p>
      </div>
    </main>
  );
}
