"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

/**
 * Toast with an optional undo. Client-side only; receives no data and holds no
 * database connection.
 */

export interface ToastRequest {
  message: string;
  undo?: () => void | Promise<void>;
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

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-[var(--radius-button)] bg-ink-strong px-4 py-3 text-[13px] text-white shadow-[0_8px_28px_rgba(0,0,0,0.25)]">
          <span>{toast.message}</span>
          {toast.undo ? (
            <button
              type="button"
              onClick={() => {
                const undo = toast.undo;
                setToast(null);
                void undo?.();
              }}
              className="font-semibold text-white underline underline-offset-2"
            >
              Rückgängig
            </button>
          ) : null}
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}
