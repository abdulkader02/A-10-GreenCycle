import { ROLES } from "@greencycle/shared";
import { Leaf } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center px-6 py-16">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <div className="flex items-center gap-2 text-emerald-700">
            <Leaf className="h-5 w-5" aria-hidden="true" />
            <span className="text-sm font-semibold uppercase tracking-wider">GreenCycle</span>
          </div>
          <CardTitle className="text-2xl text-slate-900">
            Smart Waste Collection &amp; Recycling Platform
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-slate-600">
          <p>
            Phase 01 foundation is active. Frontend (Next.js App Router + Tailwind CSS + shadcn/ui)
            and shared workspace contracts ({ROLES.join(", ")}) are wired.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href="/api/health">
              <Button type="button">Check Web Health</Button>
            </a>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
