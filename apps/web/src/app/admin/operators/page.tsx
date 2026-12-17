import type { Metadata } from "next";
import { adminApiFetch } from "@/lib/admin-api";
import { OperatorsClient } from "./operators-client";

export const metadata: Metadata = { title: "Operators | GreenCycle Admin" };

export type OperatorRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  image: string | null;
  banned: boolean;
  createdAt: string | null;
  stats: { assignedTotal: number; activeAssigned: number; completedAssigned: number };
};

export default async function AdminOperatorsPage() {
  let operators: OperatorRow[] = [];
  let loadError: string | null = null;
  try {
    operators = await adminApiFetch<OperatorRow[]>("/api/admin/operators?limit=100&page=1&sortBy=createdAt&sortOrder=desc");
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Could not load operators.";
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Operators</h1>
        <p className="mt-1 text-sm text-slate-600">Create and manage operator accounts. Temporary passwords are shown once.</p>
      </div>
      <OperatorsClient initialOperators={operators} loadError={loadError} />
    </div>
  );
}
