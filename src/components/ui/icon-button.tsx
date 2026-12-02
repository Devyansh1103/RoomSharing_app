import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { ButtonVariant } from "./button";

type IconButtonSize = "sm" | "md" | "lg";
type IconButtonVariant = ButtonVariant | "overlay";

const variants: Record<IconButtonVariant, string> = {
  primary: "bg-primary-600 text-ink-inverse hover:bg-primary-700 active:bg-primary-800",
  accent: "bg-coral-600 text-ink-inverse hover:bg-coral-700 active:bg-coral-800",
  secondary:
    "border border-line-strong bg-surface text-ink hover:bg-surface-muted active:bg-surface-sunken",
  soft: "bg-primary-50 text-primary-800 hover:bg-primary-100",
  ghost: "text-ink-muted hover:bg-surface-muted hover:text-ink",
  danger: "bg-danger-50 text-danger-700 hover:bg-danger-200",
  /** Sits on top of imagery. */
  overlay: "bg-surface/95 text-ink shadow-sm hover:bg-surface",
};

const sizes: Record<IconButtonSize, string> = {
  sm: "size-9 [&_svg]:size-4",
  md: "size-11 [&_svg]:size-5",
  lg: "size-14 [&_svg]:size-6",
};

export interface IconButtonProps extends Omit<ComponentProps<"button">, "children"> {
  /** Required accessible name — icon-only controls must be labelled. */
  label: string;
  icon: ReactNode;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
}

export function IconButton({
  label,
  icon,
  variant = "ghost",
  size = "md",
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center transition-colors duration-150",
        "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:opacity-60",
        variants[variant],
        sizes[size],
        variant === "overlay" || size === "lg"
          ? "rounded-full"
          : size === "sm"
            ? "rounded-md"
            : "rounded-lg",
        className,
      )}
      {...props}
    >
      <span aria-hidden="true" className="contents">
        {icon}
      </span>
    </button>
  );
}
