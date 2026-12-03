import { Check, CircleDot, Eye, Lock, Undo2, X } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { statusCopy } from "@/lib/inquiries/lifecycle";
import type { InquiryRole, InquiryStatus } from "@/lib/inquiries/types";
import { formatDate } from "@/lib/format";
import { todayInMarket } from "@/lib/housing/values";

const ICONS: Record<InquiryStatus, ReactNode> = {
  PENDING: <CircleDot />,
  VIEWED: <Eye />,
  ACCEPTED: <Check />,
  DECLINED: <X />,
  WITHDRAWN: <Undo2 />,
  CLOSED: <Lock />,
};

/** The status as a badge: icon plus text, so it never depends on colour alone. */
export function InquiryStatusBadge({
  role,
  status,
  size = "md",
}: {
  role: InquiryRole;
  status: InquiryStatus;
  size?: "sm" | "md";
}) {
  const copy = statusCopy(role, status);
  return (
    <Badge tone={copy.tone} size={size} icon={ICONS[status]}>
      {copy.label}
    </Badge>
  );
}

/** "3 Dec" in the market's time zone, from a UTC timestamp. */
export const dayOf = (iso: string) => formatDate(todayInMarket(new Date(iso)));
