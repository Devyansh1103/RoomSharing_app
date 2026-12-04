import {
  BedDouble,
  Bell,
  CircleUserRound,
  ClipboardList,
  HeartHandshake,
  House,
  MessageCircle,
  MessageSquareText,
  Settings,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  /** Short label for the compact tablet rail and the mobile bottom bar. */
  shortLabel: string;
  icon: LucideIcon;
  group: "main" | "connect" | "manage";
  /** Shown in the mobile bottom bar; the rest live in the mobile account menu. */
  mobileBar: boolean;
}

/** Single source of truth for application navigation (desktop sidebar, rail and mobile). */
export const navItems: NavItem[] = [
  { href: "/home", label: "Home", shortLabel: "Home", icon: House, group: "main", mobileBar: true },
  {
    href: "/discover/roommates",
    label: "Discover roommates",
    shortLabel: "People",
    icon: UsersRound,
    group: "main",
    mobileBar: true,
  },
  {
    href: "/discover/rooms",
    label: "Discover rooms",
    shortLabel: "Rooms",
    icon: BedDouble,
    group: "main",
    mobileBar: true,
  },
  {
    href: "/matches",
    label: "Matches",
    shortLabel: "Matches",
    icon: HeartHandshake,
    group: "connect",
    mobileBar: true,
  },
  {
    href: "/inquiries",
    label: "Room inquiries",
    shortLabel: "Inquiries",
    icon: MessageSquareText,
    group: "connect",
    // The bottom bar is full; on phones it's in the account menu with listings and profile.
    mobileBar: false,
  },
  {
    href: "/messages",
    label: "Messages",
    shortLabel: "Messages",
    icon: MessageCircle,
    group: "connect",
    mobileBar: true,
  },
  {
    href: "/notifications",
    label: "Notifications",
    shortLabel: "Alerts",
    icon: Bell,
    group: "connect",
    // On phones it's the bell in the top bar.
    mobileBar: false,
  },
  {
    href: "/listings",
    label: "My listings",
    shortLabel: "Listings",
    icon: ClipboardList,
    group: "manage",
    mobileBar: false,
  },
  {
    href: "/profile",
    label: "My profile",
    shortLabel: "Profile",
    icon: CircleUserRound,
    group: "manage",
    mobileBar: false,
  },
  {
    href: "/settings",
    label: "Settings",
    shortLabel: "Settings",
    icon: Settings,
    group: "manage",
    mobileBar: false,
  },
];

export const navGroups: Record<NavItem["group"], string> = {
  main: "Discover",
  connect: "Connect",
  manage: "You",
};

export function isActivePath(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}
