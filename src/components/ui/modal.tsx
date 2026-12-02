"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { IconButton } from "./icon-button";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  size?: "sm" | "md" | "lg";
  /** Sticky action row, e.g. Cancel / Confirm. */
  footer?: ReactNode;
  children: ReactNode;
}

const widths = { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-3xl" } as const;

/**
 * Accessible modal built on the native <dialog> element: `showModal()` provides focus
 * containment, an inert background, Escape-to-close and focus restoration. Renders as a
 * bottom sheet on small screens and a centred dialog from `sm` up.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  size = "md",
  footer,
  children,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  // Closes we trigger ourselves must not be reported back as a user dismissal.
  const programmaticClose = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    // Cleanup runs when `open` changes, on unmount, and when Next.js hides the route
    // (React <Activity>). Closing here keeps a hidden route from leaving the page inert;
    // the effect re-opens the dialog if the route becomes visible again with `open` set.
    return () => {
      if (dialog.open) {
        programmaticClose.current = true;
        dialog.close();
      }
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClose={() => {
        if (programmaticClose.current) {
          programmaticClose.current = false;
          return;
        }
        onClose();
      }}
      onClick={(event) => {
        // Clicking the backdrop (the dialog element itself, outside the panel) closes it.
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        "m-auto w-[calc(100%-2rem)] max-w-none flex-col overflow-hidden rounded-xl bg-surface p-0 text-ink shadow-lg open:flex",
        "max-h-[min(90dvh,48rem)] backdrop:animate-fade-in",
        "max-sm:mb-0 max-sm:w-full max-sm:rounded-b-none",
        widths[size],
      )}
    >
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id={titleId} className="text-heading font-semibold text-ink">
            {title}
          </h2>
          {description && (
            <div id={descriptionId} className="mt-1 text-body-sm text-ink-muted">
              {description}
            </div>
          )}
        </div>
        <IconButton label="Close" icon={<X />} size="sm" onClick={onClose} className="-mr-2" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
      {footer && (
        <div className="flex flex-col-reverse gap-2 border-t border-line bg-surface px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6">
          {footer}
        </div>
      )}
    </dialog>
  );
}
