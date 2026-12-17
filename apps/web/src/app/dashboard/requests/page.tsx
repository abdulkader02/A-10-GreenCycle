import { RequestsClient } from "./requests-client";

export default function CustomerRequestsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">My requests</h1>
        <p className="mt-1 text-sm text-slate-600">Track your pickup requests, status, and saved server estimates.</p>
      </div>
      <RequestsClient />
    </div>
  );
}
