"use client";

import {
  cloneElement,
  useId,
  useState,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";

type Side = "top" | "bottom" | "right";

const sideStyles: Record<Side, string> = {
  top: "bottom-full left-1/2 mb-2 -translate-x-1/2",
  bottom: "top-full left-1/2 mt-2 -translate-x-1/2",
  right: "left-full top-1/2 ml-2 -translate-y-1/2",
};

export interface TooltipProps {
  content: ReactNode;
  side?: Side;
  /** A single focusable element (button or link). */
  children: ReactElement<HTMLAttributes<HTMLElement>>;
  className?: string;
}

/**
 * Supplementary hint shown on hover and keyboard focus; dismissible with Escape (WCAG 1.4.13).
 * Never put essential information only in a tooltip — touch users may not see it.
 */
export function Tooltip({ content, side = "top", children, className }: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <span
      className={cn("relative inline-flex", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      {cloneElement(children, { "aria-describedby": id })}
      <span
        id={id}
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-50 w-max max-w-56 rounded-md bg-ink px-2.5 py-1.5",
          "text-caption font-medium text-ink-inverse shadow-md",
          sideStyles[side],
          open ? "visible animate-fade-in" : "invisible",
        )}
      >
        {content}
      </span>
    </span>
  );
}
