import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth-guard";
import { completeProfileHref } from "@/lib/auth-redirect";

export default async function CustomerDashboardPage() {
  const session = await requireRole("customer");
  const phone = (session.user as { phone?: string | null }).phone;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Customer dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-600">Welcome, {session.user.name}.</p>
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
              className="font-medium text-emerald-800 underline underline-offset-4"
            >
              Add phone number
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Account ready</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          <p>
            Your customer account is active and signed in with secure authentication. Pickup
            requests, payments, recycling history, and notifications will appear here as their
            phases are completed.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
