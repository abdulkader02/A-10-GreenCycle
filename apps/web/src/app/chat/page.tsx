import type { Metadata } from "next";
import { ChatClient } from "./chat-client";

export const metadata: Metadata = {
  title: "Assistant | GreenCycle",
  description: "Get general recycling and platform guidance from GreenCycle Assistant.",
};

export default function ChatPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-6">
        <p className="text-sm font-medium text-emerald-700">GreenCycle Assistant</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">Recycling guidance</h1>
        <p className="mt-2 text-sm text-slate-600">
          Ask about recycling, waste categories, and how GreenCycle works.
        </p>
      </div>
      <ChatClient />
    </div>
  );
}
