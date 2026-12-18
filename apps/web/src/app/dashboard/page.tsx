import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth-guard";
import { completeProfileHref } from "@/lib/auth-redirect";
import { CustomerDashboardClient } from "./dashboard-client";

export default async function CustomerDashboardPage() {
  const session = await requireRole("customer");
  const phone = (session.user as { phone?: string | null }).phone;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-slate-600">Welcome, {session.user.name}.</p>
      </div>

      {!phone ? (
        <Card className="border-amber-200 bg-amber-50">
          <CardHeader>
            <CardTitle className="text-base text-amber-900">Add your phone number</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-amber-900">
            <p>
              A valid phone number is required before you can request a pickup. Add it to your
              profile to be ready when pickup scheduling opens.
            </p>
            <Link
              href={completeProfileHref("/dashboard")}
              className="inline-flex font-medium text-amber-950 underline underline-offset-2"
            >
              Go to profile
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <CustomerDashboardClient />
    </div>
  );
}
