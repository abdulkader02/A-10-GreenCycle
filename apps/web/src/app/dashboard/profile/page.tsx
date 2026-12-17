import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth-guard";
import { getIdentityStore } from "@/lib/identity-service";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "My profile | GreenCycle" };

export default async function CustomerProfilePage() {
  const session = await getServerSession();
  if (!session?.user?.id) redirect("/login?next=%2Fdashboard%2Fprofile");
  const user = await getIdentityStore().findUserById(session.user.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">My profile</h1>
        <p className="mt-1 text-sm text-slate-600">View and update your account details. Email cannot be changed.</p>
      </div>
      <ProfileForm
        name={user?.name ?? session.user.name}
        email={user?.email ?? session.user.email}
        phone={user?.phone ?? ""}
        image={user?.image ?? ""}
      />
    </div>
  );
}
