"use client";

import { createContext, useCallback, useContext, useState } from "react";

import { settle } from "@/lib/ui/settle";

/**
 * Toast with an optional undo. Client-side only; receives no data and holds no
 * database connection.
 */

export interface ToastRequest {
  message: string;
  /**
   * The Server Action that takes the announced change back. A refusal is shown
   * in the next toast: the user would otherwise believe it worked.
   */
  undo?: () => Promise<{ ok: true } | { ok: false; message: string }>;
}

interface ToastState extends ToastRequest {
  id: number;
}

const ToastContext = createContext<(request: ToastRequest) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

const DISMISS_AFTER_MS = 5000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);

  const show = useCallback((request: ToastRequest) => {
    const id = Date.now();
    setToast({ ...request, id });
    // Clearing by id means a newer toast is never dismissed by an older timer.
    setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, DISMISS_AFTER_MS);
  }, []);

  async function takeBack(
    undo: NonNullable<ToastRequest["undo"]>,
  ): Promise<void> {
    setToast(null);
    const result = await settle(undo());
    if (!result.ok) show({ message: result.message });
  }

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* Always there, so that what appears in it is announced. */}
      <div role="status" className="fixed bottom-5 right-5 z-50">
        {toast ? (
          <div className="flex items-center gap-3 rounded-[var(--radius-button)] bg-ink-strong px-4 py-3 text-[13px] text-white shadow-[0_8px_28px_rgba(0,0,0,0.25)]">
            <span>{toast.message}</span>
            {toast.undo ? (
              <button
                type="button"
                onClick={() => {
                  if (toast.undo) void takeBack(toast.undo);
                }}
                className="font-semibold text-white underline underline-offset-2"
              >
                Rückgängig
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
