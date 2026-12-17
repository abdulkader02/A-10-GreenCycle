import { NotificationsClient } from "@/components/notifications-client";

export default function AdminNotificationsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Notifications</h1>
        <p className="mt-1 text-sm text-slate-600">In-app updates for request and system actions.</p>
      </div>
      <NotificationsClient />
    </div>
  );
}
