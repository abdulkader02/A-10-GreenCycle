import Link from "next/link";
import { ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getServerSession } from "@/lib/auth-guard";
import { roleHomePath } from "@/lib/auth-redirect";
import { redirect } from "next/navigation";

export const metadata = {
  title: "Access denied — GreenCycle",
};

export default async function AccessDeniedPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  const home = roleHomePath(session.user.role);

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl items-center justify-center px-6 py-16">
      <Card className="w-full max-w-lg">
        <CardHeader className="space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-700">
            <ShieldX className="h-6 w-6" aria-hidden="true" />
          </div>
          <CardTitle className="text-2xl text-slate-900">Access denied</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-slate-600">
          <p>You do not have permission to view this page.</p>
          <div className="flex flex-wrap gap-3">
            <Link href={home}>
              <Button type="button">Go to my dashboard</Button>
            </Link>
            <Link href="/">
              <Button type="button" variant="outline">
                Home
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
