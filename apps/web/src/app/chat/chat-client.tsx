"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type ChatRole = "user" | "assistant";
type ChatMessage = { role: ChatRole; content: string };

const DISCLAIMER = "General recycling/platform guidance only. Replies may be wrong and cannot see your own requests or payments.";
const MAX_MESSAGE_CHARS = 1000;
const MAX_MESSAGES = 20;

export function ChatClient() {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleBack() {
    if (typeof window !== "undefined" && window.history.length <= 1) {
      router.push("/");
      return;
    }
    router.back();
  }

  async function sendMessages(nextMessages: ChatMessage[]) {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ success: true; data: { reply: string } }>("/api/ai/chat", {
        method: "POST",
        body: { messages: nextMessages },
      });
      setMessages((prev) => [...prev, { role: "assistant", content: res.data.reply }]);
    } catch (e) {
      if (e instanceof ApiClientError && e.code === "AI_TIMEOUT") {
        setError("The reply is taking longer than expected. Please try again in a moment.");
      } else {
        setError(e instanceof ApiClientError ? e.message : "Assistant is unavailable. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function send() {
    const content = input.trim();
    if (!content || loading) return;
    if (content.length > MAX_MESSAGE_CHARS) {
      setError("Message is too long (max 1000 characters).");
      return;
    }

    const nextMessages: ChatMessage[] = [...messages, { role: "user", content }];
    if (nextMessages.length > MAX_MESSAGES) {
      setError("Chat limit reached (max 20 messages). Clear chat to continue.");
      return;
    }

    setMessages(nextMessages);
    setInput("");
    await sendMessages(nextMessages);
  }

  async function retryLast() {
    if (loading || messages.length === 0) return;
    const last = messages[messages.length - 1];
    if (last?.role !== "user") return;
    await sendMessages(messages);
  }

  function clearChat() {
    setMessages([]);
    setInput("");
    setError(null);
    setLoading(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={handleBack}>← Back</Button>
        <Link href="/" className="inline-flex h-9 items-center rounded-md border border-emerald-200 px-3 text-sm font-medium text-slate-700 hover:bg-emerald-50">Home</Link>
      </div>
      <Card>
      <CardHeader>
        <CardTitle className="text-base">Chat</CardTitle>
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
          {DISCLAIMER}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="min-h-[280px] max-h-[480px] overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3" aria-live="polite">
          {messages.length === 0 ? (
            <p className="text-sm text-slate-600">No messages yet. Ask a question about recycling or GreenCycle.</p>
          ) : (
            messages.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div className={m.role === "user" ? "max-w-[85%] rounded-lg bg-emerald-700 px-3 py-2 text-sm text-white whitespace-pre-wrap" : "max-w-[85%] rounded-lg bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800 whitespace-pre-wrap"}>
                  <p className="mb-1 text-[11px] font-medium opacity-80">{m.role === "user" ? "You" : "Assistant"}</p>
                  <p>{m.content}</p>
                </div>
              </div>
            ))
          )}
          {loading ? <p className="text-sm text-slate-500">Assistant is typing...</p> : null}
        </div>

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 space-y-2" role="alert">
            <p>{error}</p>
            {messages.length > 0 && messages[messages.length - 1]?.role === "user" ? (
              <Button type="button" variant="outline" size="sm" onClick={() => void retryLast()} disabled={loading}>Retry</Button>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="sr-only" htmlFor="chat-input">Message</label>
          <Input
            id="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about recycling or GreenCycle..."
            maxLength={MAX_MESSAGE_CHARS}
            disabled={loading}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
          />
          <div className="flex gap-2">
            <Button type="button" onClick={() => void send()} disabled={loading || !input.trim()}>Send</Button>
            <Button type="button" variant="outline" onClick={clearChat} disabled={loading && messages.length === 0}>Clear</Button>
          </div>
        </div>
      </CardContent>
    </Card>
    </div>
  );
}
