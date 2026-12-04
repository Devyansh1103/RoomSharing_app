"use client";

import { Bell, FlaskConical, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { useSession } from "@/features/auth/session-provider";
import { PreviewInfoModal } from "@/features/demo-session/preview-info";
import { useRealtime } from "@/features/messages/realtime-provider";
import { cn } from "@/lib/cn";
import { Logo, LogoMark } from "./logo";
import { isActivePath, navGroups, navItems, type NavItem } from "./nav-config";

/**
 * Badge counts per navigation item: unread messages (Phase 10) and unread notifications
 * (Phase 11), both real and kept live.
 */
function useBadgeCounts(): Record<string, number> {
  const { unread, notificationsUnread } = useRealtime();
  return { "/messages": unread, "/notifications": notificationsUnread };
}

function UnreadDot({
  count,
  className,
  hideLabel = false,
}: {
  count: number;
  className?: string;
  /** The parent's accessible name already says how many are unread. */
  hideLabel?: boolean;
}) {
  if (count === 0) return null;
  return (
    <span
      aria-hidden={hideLabel || undefined}
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-600 px-1 text-micro font-bold text-ink-inverse",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only"> unread</span>
    </span>
  );
}

/* --------------------------- Desktop + tablet nav -------------------------- */

/**
 * md–lg: compact icon rail with short labels. lg+: full sidebar with grouped sections.
 * Hidden below md, where the top bar + bottom bar take over.
 */
export function SideNavigation() {
  const pathname = usePathname();
  const counts = useBadgeCounts();
  const [infoOpen, setInfoOpen] = useState(false);
  const groups = Object.entries(navGroups) as Array<[NavItem["group"], string]>;

  return (
    <aside className="sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface md:flex md:w-22 lg:w-64">
      <div className="flex h-18 items-center justify-center px-4 lg:justify-start lg:px-5">
        <Link href="/home" className="rounded-md" aria-label="Home">
          <span className="hidden lg:inline-flex">
            <Logo />
          </span>
          <LogoMark className="lg:hidden" />
        </Link>
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 pb-4 lg:px-3">
        {groups.map(([group, groupLabel]) => (
          <div key={group} className="mt-3 first:mt-1">
            <p className="hidden px-3 pb-1.5 text-micro font-semibold tracking-wide text-ink-muted uppercase lg:block">
              {groupLabel}
            </p>
            <ul className="flex flex-col gap-0.5">
              {navItems
                .filter((item) => item.group === group)
                .map((item) => {
                  const active = isActivePath(pathname, item.href);
                  const Icon = item.icon;
                  const count = counts[item.href] ?? 0;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group relative flex items-center rounded-lg transition-colors",
                          "flex-col gap-1 px-1 py-2 text-micro font-semibold lg:flex-row lg:gap-3 lg:px-3 lg:py-2.5 lg:text-label",
                          active
                            ? "bg-primary-50 text-primary-800"
                            : "text-ink-muted hover:bg-surface-muted hover:text-ink",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute top-2 bottom-2 left-0 hidden w-1 rounded-r-full bg-primary-600 lg:block",
                            !active && "invisible",
                          )}
                        />
                        <Icon
                          aria-hidden="true"
                          className="size-5 shrink-0"
                          strokeWidth={active ? 2.25 : 1.75}
                        />
                        <span className="hidden lg:inline">{item.label}</span>
                        <span className="text-center lg:hidden">{item.shortLabel}</span>
                        <UnreadDot
                          count={count}
                          className="absolute top-1 right-2 lg:static lg:ml-auto"
                        />
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-line p-2 lg:p-3">
        <SideAccount />
        <Tooltip
          content="Room suggestions on Home are samples"
          side="right"
          className="w-full lg:hidden"
        >
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            className="flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2 text-micro font-semibold text-warning-700 hover:bg-warning-50"
          >
            <FlaskConical aria-hidden="true" className="size-5" />
            Preview
          </button>
        </Tooltip>
        <button
          type="button"
          onClick={() => setInfoOpen(true)}
          className="hidden w-full items-start gap-3 rounded-lg border border-warning-200 bg-warning-50 p-3 text-left hover:border-warning-600 lg:flex"
        >
          <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-700" />
          <span>
            <span className="block text-label font-semibold text-warning-700">Design preview</span>
            <span className="block text-caption text-warning-700">
              Room suggestions on Home are samples. Learn more
            </span>
          </span>
        </button>
      </div>
      <PreviewInfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />
    </aside>
  );
}

/** Signed-in account summary + sign out, at the foot of the sidebar / rail. */
function SideAccount() {
  const { user, profile, status, logout } = useSession();
  const signingOut = status === "signing-out";
  return (
    <div className="mb-2 flex flex-col items-center gap-1 lg:mb-3 lg:flex-row lg:gap-3 lg:px-1">
      <Avatar
        name={profile?.displayName ?? user.fullName}
        src={profile?.photoUrl}
        size="sm"
        className="hidden lg:inline-flex"
      />
      <div className="hidden min-w-0 flex-1 lg:block">
        <p className="truncate text-label font-semibold text-ink">{user.fullName}</p>
        <p className="truncate text-caption text-ink-muted">{user.email}</p>
      </div>
      <Tooltip content={user.email} side="right" className="w-full lg:hidden">
        <button
          type="button"
          onClick={() => void logout()}
          disabled={signingOut}
          className="flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2 text-micro font-semibold text-ink-muted hover:bg-surface-muted hover:text-ink disabled:opacity-60"
        >
          <LogOut aria-hidden="true" className="size-5" />
          Sign out
        </button>
      </Tooltip>
      <button
        type="button"
        onClick={() => void logout()}
        disabled={signingOut}
        aria-label={signingOut ? "Signing out" : "Sign out"}
        className="hidden size-9 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink disabled:opacity-60 lg:inline-flex"
      >
        <LogOut aria-hidden="true" className="size-4.5" />
      </button>
    </div>
  );
}

/* ------------------------------- Mobile chrome ----------------------------- */

export function MobileTopBar() {
  const [infoOpen, setInfoOpen] = useState(false);
  const { user, profile, status, logout } = useSession();
  const { notificationsUnread } = useRealtime();
  // The bell has its own button here.
  const secondary = navItems.filter((item) => !item.mobileBar && item.href !== "/notifications");

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur md:hidden">
      <Link href="/home" className="rounded-md" aria-label="Home">
        <Logo compact />
      </Link>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setInfoOpen(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-warning-200 bg-warning-50 px-2.5 text-micro font-semibold text-warning-700 max-[359px]:px-2"
        >
          <FlaskConical aria-hidden="true" className="size-3.5" />
          {/* Icon only on the narrowest phones, so the bell and account menu still fit. */}
          <span className="max-[359px]:sr-only">Preview</span>
        </button>
        <Link
          href="/notifications"
          aria-label={
            notificationsUnread > 0
              ? `Notifications, ${notificationsUnread} unread`
              : "Notifications"
          }
          className="relative inline-flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink"
        >
          <Bell aria-hidden="true" className="size-5" />
          <UnreadDot
            count={notificationsUnread}
            className="pointer-events-none absolute top-0.5 right-0.5"
            hideLabel
          />
        </Link>
        <DropdownMenu
          label="Account"
          items={[
            ...secondary.map((item) => ({
              kind: "link" as const,
              label: item.label,
              href: item.href,
              icon: <item.icon />,
            })),
            { kind: "separator" as const },
            {
              label: "About this preview",
              icon: <FlaskConical />,
              onSelect: () => setInfoOpen(true),
            },
            { kind: "separator" as const },
            {
              label: status === "signing-out" ? "Signing out…" : "Sign out",
              hint: user.email,
              icon: <LogOut />,
              onSelect: () => void logout(),
              disabled: status === "signing-out",
            },
          ]}
          trigger={({ ref, ...props }) => (
            <button
              ref={ref}
              type="button"
              aria-label={`Account menu for ${user.fullName}`}
              className="inline-flex size-11 items-center justify-center rounded-full"
              {...props}
            >
              <Avatar
                name={profile?.displayName ?? user.fullName}
                src={profile?.photoUrl}
                size="sm"
              />
            </button>
          )}
        />
      </div>
      <PreviewInfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />
    </header>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const counts = useBadgeCounts();
  const items = navItems.filter((item) => item.mobileBar);

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
        {items.map((item) => {
          const active = isActivePath(pathname, item.href);
          const Icon = item.icon;
          const count = counts[item.href] ?? 0;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-full flex-col items-center justify-center gap-1 text-micro font-semibold",
                  active ? "text-primary-700" : "text-ink-muted",
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                    active && "bg-primary-50",
                  )}
                >
                  <Icon aria-hidden="true" className="size-5" strokeWidth={active ? 2.25 : 1.75} />
                </span>
                {item.shortLabel}
                <UnreadDot count={count} className="absolute top-1.5 left-1/2 ml-2" />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Static fallbacks rendered while the client navigation (which reads the URL) streams in. */
export function NavigationFallback({ variant }: { variant: "side" | "bottom" }) {
  if (variant === "side") {
    return (
      <div className="sticky top-0 hidden h-dvh shrink-0 border-r border-line bg-surface md:block md:w-22 lg:w-64" />
    );
  }
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 h-16 border-t border-line bg-surface md:hidden" />
  );
}
