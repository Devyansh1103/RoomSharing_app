import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/* ------------------------------ PageContainer ------------------------------ */

export interface PageContainerProps {
  width?: "content" | "narrow" | "prose";
  className?: string;
  children: ReactNode;
}

const widths = {
  content: "max-w-content",
  narrow: "max-w-narrow",
  prose: "max-w-prose",
} as const;

/** Consistent page gutters and max widths. */
export function PageContainer({ width = "content", className, children }: PageContainerProps) {
  return (
    <div
      className={cn("mx-auto w-full px-4 py-6 sm:px-6 md:py-8 lg:px-10", widths[width], className)}
    >
      {children}
    </div>
  );
}

/* -------------------------------- PageHeader ------------------------------- */

export interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Primary page actions, right-aligned on larger screens. */
  actions?: ReactNode;
  className?: string;
}

/** Every page has exactly one h1, rendered here. */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <header
      className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}
    >
      <div className="min-w-0">
        <h1 className="font-display text-title font-semibold text-ink md:text-title-lg">{title}</h1>
        {description && (
          <p className="mt-1.5 max-w-prose text-body text-ink-muted">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/* ------------------------------- SectionHeader ----------------------------- */

export interface SectionHeaderProps {
  title: string;
  id?: string;
  description?: ReactNode;
  /** Optional "See all" style link. */
  link?: { href: string; label: string };
  action?: ReactNode;
  as?: "h2" | "h3";
  className?: string;
}

export function SectionHeader({
  title,
  id,
  description,
  link,
  action,
  as: Heading = "h2",
  className,
}: SectionHeaderProps) {
  return (
    <div className={cn("mb-4 flex items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <Heading id={id} className="text-heading font-semibold text-ink">
          {title}
        </Heading>
        {description && <p className="mt-0.5 text-body-sm text-ink-muted">{description}</p>}
      </div>
      {link && (
        <Link
          href={link.href}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-sm text-label font-semibold text-primary-700 hover:text-primary-800 hover:underline"
        >
          {link.label}
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      )}
      {action}
    </div>
  );
}

/* ------------------------------ ResponsiveGrid ----------------------------- */

const gridPresets = {
  /** Discovery cards: 1 → 2 → 3 columns. */
  cards: "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3",
  /** Larger cards or two-up layouts. */
  wide: "grid-cols-1 lg:grid-cols-2",
  /** Small tiles. */
  dense: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
} as const;

export interface ResponsiveGridProps {
  preset?: keyof typeof gridPresets;
  as?: "div" | "ul";
  className?: string;
  children: ReactNode;
}

export function ResponsiveGrid({
  preset = "cards",
  as: Element = "div",
  className,
  children,
}: ResponsiveGridProps) {
  return (
    <Element className={cn("grid gap-4 lg:gap-5", gridPresets[preset], className)}>
      {children}
    </Element>
  );
}
