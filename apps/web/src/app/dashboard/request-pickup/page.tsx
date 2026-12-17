import Link from "next/link";
import { getServerSession } from "@/lib/auth-guard";
import { getIdentityStore } from "@/lib/identity-service";
import { RequestPickupForm } from "./request-pickup-form";

export default async function RequestPickupPage() {
  const session = await getServerSession();
  const phone = session?.user?.id
    ? ((await getIdentityStore().findUserById(session.user.id))?.phone ?? null)
    : null;
  const hasPhone = typeof phone === "string" && phone.trim().length > 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Request pickup</h1>
        <p className="mt-1 text-sm text-slate-600">Submit a pickup request. Final estimate is calculated and saved by the server after submission.</p>
      </div>
      {!hasPhone ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900">
          <p className="font-medium">Phone number required</p>
          <p className="mt-1">Please add a valid phone number to your profile before submitting a pickup request.</p>
          <Link href="/dashboard/profile" className="mt-3 inline-flex rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            Go to profile
          </Link>
        </div>
      ) : (
        <RequestPickupForm />
      )}
    </div>
  );
}
