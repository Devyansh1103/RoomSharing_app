"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface TabItem {
  id: string;
  label: string;
  /** Optional count shown after the label, e.g. number of listings in a status. */
  count?: number;
  content: ReactNode;
}

export interface TabsProps {
  /** Accessible name for the tab list. */
  label: string;
  tabs: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  variant?: "underline" | "segmented";
  className?: string;
  listClassName?: string;
}

/**
 * WAI-ARIA tabs with automatic activation: Left/Right/Home/End move focus and select.
 * Works controlled (`value` + `onValueChange`) or uncontrolled (`defaultValue`).
 */
export function Tabs({
  label,
  tabs,
  value,
  defaultValue,
  onValueChange,
  variant = "underline",
  className,
  listClassName,
}: TabsProps) {
  const baseId = useId();
  const [internal, setInternal] = useState(defaultValue ?? tabs[0]?.id);
  const active = value ?? internal;
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const select = (id: string) => {
    if (value === undefined) setInternal(id);
    onValueChange?.(id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === active);
    let next = -1;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;
    if (next === -1) return;
    event.preventDefault();
    select(tabs[next].id);
    tabRefs.current[next]?.focus();
  };

  const activeTab = tabs.find((tab) => tab.id === active) ?? tabs[0];

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className={cn(
          "flex max-w-full overflow-x-auto [scrollbar-width:none]",
          variant === "underline"
            ? "gap-1 border-b border-line"
            : "inline-flex gap-1 rounded-lg bg-surface-muted p-1",
          listClassName,
        )}
      >
        {tabs.map((tab, index) => {
          const selected = tab.id === activeTab?.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 text-label font-semibold whitespace-nowrap transition-colors",
                variant === "underline"
                  ? cn(
                      "-mb-px h-11 border-b-2 px-3",
                      selected
                        ? "border-primary-600 text-primary-700"
                        : "border-transparent text-ink-muted hover:text-ink",
                    )
                  : cn(
                      "h-9 rounded-md px-3",
                      selected ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink",
                    ),
              )}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-micro",
                    selected
                      ? "bg-primary-100 text-primary-800"
                      : "bg-surface-sunken text-ink-muted",
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {activeTab && (
        <div
          role="tabpanel"
          id={`${baseId}-panel-${activeTab.id}`}
          aria-labelledby={`${baseId}-tab-${activeTab.id}`}
          tabIndex={0}
          className="pt-5 focus-visible:outline-offset-4"
        >
          {activeTab.content}
        </div>
      )}
    </div>
  );
}
