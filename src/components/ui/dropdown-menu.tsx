"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { cn } from "@/lib/cn";
import { useResetOnHide } from "@/lib/use-reset-on-hide";

export type DropdownItem =
  | {
      kind?: "action";
      label: string;
      icon?: ReactNode;
      onSelect: () => void;
      tone?: "default" | "danger";
      /** Shown under the label, e.g. "Available in a later phase". */
      hint?: string;
      disabled?: boolean;
    }
  | { kind: "link"; label: string; icon?: ReactNode; href: string; hint?: string }
  | { kind: "separator" };

export interface DropdownMenuProps {
  /** Render prop for the trigger so callers can use any button style. */
  trigger: (props: {
    id: string;
    "aria-haspopup": "menu";
    "aria-expanded": boolean;
    "aria-controls": string;
    onClick: () => void;
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
    ref: RefObject<HTMLButtonElement | null>;
  }) => ReactNode;
  items: DropdownItem[];
  align?: "start" | "end";
  label: string;
  className?: string;
}

/**
 * Menu button following the WAI-ARIA menu pattern: arrow keys move between items,
 * Home/End jump, Escape closes and returns focus to the trigger, outside clicks close.
 */
export function DropdownMenu({
  trigger,
  items,
  align = "end",
  label,
  className,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerId = useId();
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<"first" | "last">("first");

  useResetOnHide(() => setOpen(false));

  const menuItems = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  useEffect(() => {
    if (!open) return;
    const list = menuItems();
    (focusOnOpen.current === "first" ? list[0] : list[list.length - 1])?.focus();

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = menuItems();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const move = (next: number) => list[(next + list.length) % list.length]?.focus();
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        move(index + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        move(index - 1);
        break;
      case "Home":
        event.preventDefault();
        move(0);
        break;
      case "End":
        event.preventDefault();
        move(list.length - 1);
        break;
      case "Escape":
        event.preventDefault();
        close();
        break;
      case "Tab":
        close(false);
        break;
    }
  };

  const itemClass =
    "flex w-full items-start gap-3 rounded-md px-3 py-2.5 text-left text-body-sm outline-none " +
    "hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none " +
    "aria-disabled:cursor-not-allowed aria-disabled:opacity-60 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0";

  return (
    <div ref={rootRef} className={cn("relative inline-flex", className)}>
      {trigger({
        id: triggerId,
        "aria-haspopup": "menu",
        "aria-expanded": open,
        "aria-controls": menuId,
        ref: triggerRef,
        onClick: () => {
          focusOnOpen.current = "first";
          setOpen((value) => !value);
        },
        onKeyDown: (event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            focusOnOpen.current = event.key === "ArrowDown" ? "first" : "last";
            setOpen(true);
          }
        },
      })}
      <div
        ref={menuRef}
        id={menuId}
        role="menu"
        aria-label={label}
        aria-labelledby={triggerId}
        hidden={!open}
        onKeyDown={onMenuKeyDown}
        className={cn(
          "absolute top-full z-40 mt-2 w-64 rounded-lg border border-line bg-surface p-1.5 shadow-md",
          "animate-fade-in",
          align === "end" ? "right-0" : "left-0",
        )}
      >
        {items.map((item, index) => {
          if (item.kind === "separator") {
            return <div key={`sep-${index}`} role="separator" className="my-1.5 h-px bg-line" />;
          }
          const content = (
            <>
              {item.icon && <span aria-hidden="true">{item.icon}</span>}
              <span className="min-w-0">
                <span className="block font-medium">{item.label}</span>
                {item.hint && (
                  <span className="block text-caption text-ink-muted">{item.hint}</span>
                )}
              </span>
            </>
          );
          if (item.kind === "link") {
            return (
              <Link
                key={item.label}
                role="menuitem"
                tabIndex={-1}
                href={item.href}
                className={cn(itemClass, "text-ink")}
                onClick={() => close(false)}
              >
                {content}
              </Link>
            );
          }
          return (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-disabled={item.disabled || undefined}
              className={cn(itemClass, item.tone === "danger" ? "text-danger-700" : "text-ink")}
              onClick={() => {
                close();
                item.onSelect();
              }}
            >
              {content}
            </button>
          );
        })}
      </div>
    </div>
  );
}
