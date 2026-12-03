import {
  Archive,
  CalendarDays,
  CircleCheck,
  CircleDashed,
  CirclePause,
  CircleX,
  Clock,
  MapPin,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { formatBudgetRange, formatDate, formatMoney, rentBasisLabel } from "@/lib/format";
import { lifestyleKeyLabel, lifestyleValueLabel, verificationMeta } from "@/lib/labels";
import { STATUS_META, type ListingStatus } from "@/lib/listings/catalog";
import type {
  BudgetRange,
  Lifestyle,
  LifestyleKey,
  Locality,
  Money,
  RentBasis,
  VerificationCheck,
} from "@/types/domain";

/* ------------------------------- Small facts ------------------------------- */

/** Icon + text row used for location, budget and dates on cards. */
export function Fact({
  icon,
  children,
  className,
}: {
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("flex min-w-0 items-start gap-1.5 text-body-sm text-ink-muted", className)}>
      <span aria-hidden="true" className="mt-0.5 shrink-0 text-ink-subtle [&_svg]:size-4">
        {icon}
      </span>
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** Approximate areas only — exact addresses are never shown in discovery (KB §6). */
export function LocationDisplay({
  localities,
  showApproxNote,
  className,
}: {
  localities: Locality[];
  showApproxNote?: boolean;
  className?: string;
}) {
  return (
    <Fact icon={<MapPin />} className={className}>
      <span className="sr-only">Preferred area: </span>
      {localities.map((locality) => locality.name).join(", ")}
      {showApproxNote && <span className="text-ink-muted"> · approximate area</span>}
    </Fact>
  );
}

export function BudgetDisplay({ budget, className }: { budget: BudgetRange; className?: string }) {
  const single = budget.min.amountMinor === budget.max.amountMinor;
  // A zero minimum means "no lower bound" (Phase 5 preferences): show "Up to …".
  const openEnded = budget.min.amountMinor === 0 && !single;
  return (
    <Fact icon={<Wallet />} className={className}>
      <span className="sr-only">Budget: </span>
      <span className="font-semibold text-ink">
        {openEnded
          ? `Up to ${formatMoney(budget.max)}`
          : single
            ? formatMoney(budget.min)
            : formatBudgetRange(budget)}
      </span>{" "}
      {rentBasisLabel[budget.basis]}
    </Fact>
  );
}

export function MoveInDisplay({ date, className }: { date: string; className?: string }) {
  return (
    <Fact icon={<CalendarDays />} className={className}>
      Move-in from <span className="font-semibold text-ink">{formatDate(date)}</span>
    </Fact>
  );
}

/** Listing rent with the basis spelled out (KB §8). Pass `basis` (sample data) or a label. */
export function RentDisplay({
  rent,
  basis,
  basisLabel,
  size = "md",
}: {
  rent: Money | { amountMinor: number; currency: string };
  basis?: RentBasis;
  basisLabel?: string;
  size?: "md" | "lg";
}) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-1.5">
      <span className={cn("font-bold text-ink", size === "lg" ? "text-title" : "text-heading")}>
        {formatMoney(rent)}
      </span>
      <span className="text-caption text-ink-muted">
        {basisLabel ?? (basis ? rentBasisLabel[basis] : null)}
      </span>
    </p>
  );
}

/* ----------------------------------- Tags ---------------------------------- */

export function LifestyleTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center rounded-full bg-sage-100 px-2.5 text-caption font-medium text-sage-700">
      {children}
    </span>
  );
}

export function InterestTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center rounded-full border border-line bg-surface px-2.5 text-caption font-medium text-ink-muted">
      {children}
    </span>
  );
}

/** Renders up to `limit` tags followed by a "+N more" count. */
export function TagList({
  items,
  kind,
  limit,
  label,
}: {
  items: string[];
  kind: "lifestyle" | "interest";
  limit?: number;
  label: string;
}) {
  const visible = limit ? items.slice(0, limit) : items;
  const hidden = items.length - visible.length;
  const Tag = kind === "lifestyle" ? LifestyleTag : InterestTag;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1.5">
      {visible.map((item) => (
        <li key={item}>
          <Tag>{item}</Tag>
        </li>
      ))}
      {hidden > 0 && (
        <li>
          <span className="inline-flex h-7 items-center px-1 text-caption font-medium text-ink-muted">
            +{hidden} more
          </span>
        </li>
      )}
    </ul>
  );
}

/** Ordered lifestyle tags — most decision-relevant attributes first. */
const lifestyleOrder: LifestyleKey[] = [
  "sleep",
  "cleanliness",
  "noise",
  "guests",
  "food",
  "smoking",
  "pets",
  "work",
  "cooking",
  "social",
  "alcohol",
];

export function lifestyleTags(lifestyle: Lifestyle): string[] {
  return lifestyleOrder
    .filter((key) => lifestyle[key] !== undefined)
    .map((key) => lifestyleValueLabel(key, lifestyle[key] as string));
}

export function lifestyleEntries(lifestyle: Lifestyle) {
  return lifestyleOrder
    .filter((key) => lifestyle[key] !== undefined)
    .map((key) => ({
      key,
      label: lifestyleKeyLabel[key],
      value: lifestyleValueLabel(key, lifestyle[key] as string),
    }));
}

/* ------------------------------ Verification ------------------------------- */

/**
 * Shows only checks that have actually completed, each naming the specific check and its
 * date (KB §13). Renders nothing when there are none — absence is not a warning.
 */
export function VerificationBadges({ checks }: { checks: VerificationCheck[] }) {
  const completed = checks.filter((check) => check.status === "verified");
  if (completed.length === 0) return null;
  return (
    <ul aria-label="Completed checks" className="flex flex-wrap gap-1.5">
      {completed.map((check) => (
        <li key={check.type}>
          <Badge tone="success" icon={<ShieldCheck />}>
            {verificationMeta[check.type].label}
            {check.completedOn && ` · ${formatDate(check.completedOn)}`}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

/** Detailed list including what each check does and does not mean. */
export function VerificationExplainer({ checks }: { checks: VerificationCheck[] }) {
  const completed = checks.filter((check) => check.status === "verified");
  if (completed.length === 0) {
    return (
      <p className="text-body-sm text-ink-muted">
        No verification checks have been completed. Verification describes a specific check — it
        never guarantees someone&apos;s safety or honesty.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {completed.map((check) => (
        <li key={check.type} className="text-body-sm">
          <span className="font-semibold text-ink">{verificationMeta[check.type].label}.</span>{" "}
          <span className="text-ink-muted">
            {verificationMeta[check.type].meaning} {verificationMeta[check.type].limitation}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------ Listing status ----------------------------- */

const statusTone = {
  DRAFT: "neutral",
  PENDING_REVIEW: "info",
  ACTIVE: "success",
  PAUSED: "warning",
  REJECTED: "danger",
  ARCHIVED: "neutral",
} as const;

const statusIcon: Record<ListingStatus, ReactNode> = {
  DRAFT: <CircleDashed />,
  PENDING_REVIEW: <Clock />,
  ACTIVE: <CircleCheck />,
  PAUSED: <CirclePause />,
  REJECTED: <CircleX />,
  ARCHIVED: <Archive />,
};

/** Text label + icon so status is never communicated by colour alone. */
export function ListingStatusBadge({ status }: { status: ListingStatus }) {
  return (
    <Badge tone={statusTone[status]} size="md" icon={statusIcon[status]}>
      {STATUS_META[status].label}
    </Badge>
  );
}
