"use client";

import { FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";

/**
 * One-line notice that the content on a page is fictional sample data and that actions are
 * not saved. Every page that shows sample data renders one, so mock content is never
 * mistaken for real users or listings.
 */
export function DemoNotice({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-caption text-warning-700",
        className,
      )}
    >
      <FlaskConical aria-hidden="true" className="mt-px size-4 shrink-0" />
      <span>
        <strong className="font-semibold">Preview with sample data.</strong>{" "}
        {children ?? "People, places and messages here are fictional, and nothing you do is saved."}
      </span>
    </p>
  );
}

export interface LaterPhaseButtonProps extends Omit<ButtonProps, "onClick"> {
  /** What the feature is, e.g. "Editing your profile". */
  feature: string;
}

/**
 * A visible, focusable placeholder for an action that belongs to a later phase. It is
 * styled as unavailable (aria-disabled) and explains itself when activated, rather than
 * silently doing nothing.
 */
export function LaterPhaseButton({ feature, children, ...props }: LaterPhaseButtonProps) {
  const toast = useToast();
  return (
    <Button
      aria-disabled="true"
      onClick={() =>
        toast({
          title: `${feature} isn't available yet`,
          description: "This preview covers layout and design only. It arrives in a later phase.",
        })
      }
      {...props}
    >
      {children}
    </Button>
  );
}
