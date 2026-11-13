"use client";

import { useEffect } from "react";

export type ToastState = {
  id: number;
  message: string;
  tone: "success" | "error";
  /** Shown as a button when set (e.g. Undo). */
  action?: { label: string; run: () => void };
};

// Long enough to reach Undo one-handed in a store; shorter felt like the button vanished.
const VISIBLE_MS = 6000;

/** A short confirmation at the bottom of the screen; dismisses itself after 6 seconds. */
export function Toast({
  toast,
  onDismiss,
}: {
  toast: ToastState | null;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onDismiss, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4"
    >
      {toast && (
        <div
          key={toast.id}
          role="status"
          className={`pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm shadow-lg ${
            toast.tone === "error"
              ? "bg-red-700 text-white"
              : "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
          }`}
        >
          <span>{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              onClick={toast.action.run}
              className="min-h-10 shrink-0 px-2 font-semibold text-brand-soft dark:text-brand-ink"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
