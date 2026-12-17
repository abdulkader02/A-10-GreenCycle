import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getServerSession } from "@/lib/auth-guard";
import { roleHomePath } from "@/lib/auth-redirect";
import { redirect } from "next/navigation";

export const metadata = {
  title: "Authentication required — GreenCycle",
};

export default async function UnauthorizedPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl items-center justify-center px-6 py-16">
      <Card className="w-full max-w-lg">
        <CardHeader className="space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <CardTitle className="text-2xl text-slate-900">Authentication required</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-slate-600">
          <p>You need to sign in before you can access this page.</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/login">
              <Button type="button">Go to sign in</Button>
            </Link>
            <Link href={roleHomePath(session.user.role)}>
              <Button type="button" variant="outline">
                Go to dashboard
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
