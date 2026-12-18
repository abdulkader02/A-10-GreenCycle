"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Props = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  confirmVariant?: "default" | "destructive";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  confirmVariant = "default",
  busy = false,
  onConfirm,
  onCancel,
  children,
}: Props) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  const wasOpen = useRef(false);
  useEffect(() => {
    if (!open) {
      if (wasOpen.current) {
        wasOpen.current = false;
        previousFocus.current?.focus();
      }
      return;
    }
    if (!wasOpen.current) {
      wasOpen.current = true;
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // focus cancel on next tick so element exists
      setTimeout(() => cancelRef.current?.focus(), 0);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <Card className="w-full max-w-md border-slate-200">
        <CardHeader>
          <CardTitle className="text-base">{title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-slate-700">{description}</p>
          {children}
          <div className="flex gap-2 justify-end">
            <Button ref={cancelRef} variant="outline" disabled={busy} onClick={onCancel}>{cancelLabel}</Button>
            <Button
              disabled={busy}
              onClick={onConfirm}
              className={confirmVariant === "destructive" ? "bg-red-600 hover:bg-red-700 text-white" : "bg-emerald-700 text-white hover:bg-emerald-800"}
            >
              {busy ? "Please wait..." : confirmLabel}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
