"use client";

import { Bell, CheckCircle2, Info, X } from "lucide-react";
import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";

type ToastTone = "neutral" | "success" | "notification";

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: ToastTone;
  /** A link to follow up (e.g. "View" on a live notification). Closes the toast. */
  action?: { label: string; href: string };
}

interface ToastRecord extends ToastOptions {
  id: number;
}

const ToastContext = createContext<((toast: ToastOptions) => void) | null>(null);

const DURATION_MS = 4500;

/**
 * Lightweight toast queue. Messages are announced through a polite live region.
 * Keep toasts supplementary: anything essential must also be visible inline.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (toast: ToastOptions) => {
      nextId.current += 1;
      const id = nextId.current;
      setToasts((current) => [...current.slice(-2), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), DURATION_MS);
    },
    [dismiss],
  );

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--chrome-bottom)+0.75rem)] z-[60] flex flex-col items-center gap-2 px-4 md:right-6 md:bottom-6 md:left-auto md:items-end"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={cn(
              "pointer-events-auto flex w-full max-w-sm animate-toast-in items-start gap-3 rounded-lg bg-ink px-4 py-3 text-ink-inverse shadow-lg",
            )}
          >
            {toast.tone === "success" ? (
              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 text-primary-200"
              />
            ) : toast.tone === "notification" ? (
              <Bell aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-200" />
            ) : (
              <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-200" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-semibold">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-caption text-primary-100">{toast.description}</p>
              )}
              {toast.action && (
                <Link
                  href={toast.action.href}
                  onClick={() => dismiss(toast.id)}
                  className="mt-1.5 inline-block rounded-sm text-caption font-semibold text-ink-inverse underline underline-offset-2 hover:no-underline focus-visible:outline-primary-200"
                >
                  {toast.action.label}
                </Link>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="-mr-1 rounded-sm p-1 text-primary-100 hover:text-ink-inverse focus-visible:outline-primary-200"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside <ToastProvider>.");
  return context;
}
