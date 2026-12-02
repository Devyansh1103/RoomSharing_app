import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "accent" | "secondary" | "soft" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-semibold " +
  "transition-colors duration-150 select-none " +
  "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-primary-600 text-ink-inverse shadow-xs hover:bg-primary-700 active:bg-primary-800 " +
    "disabled:hover:bg-primary-600",
  accent:
    "bg-coral-600 text-ink-inverse shadow-xs hover:bg-coral-700 active:bg-coral-800 " +
    "disabled:hover:bg-coral-600",
  secondary:
    "border border-line-strong bg-surface text-ink shadow-xs hover:bg-surface-muted active:bg-surface-sunken",
  soft: "bg-primary-50 text-primary-800 hover:bg-primary-100 active:bg-primary-200",
  ghost: "text-ink-muted hover:bg-surface-muted hover:text-ink active:bg-surface-sunken",
  danger: "bg-danger-600 text-ink-inverse shadow-xs hover:bg-danger-700",
};

/* md is the default and meets the 44px touch-target guideline. */
const sizes: Record<ButtonSize, string> = {
  sm: "h-9 rounded-md px-3 text-label",
  md: "h-11 rounded-lg px-4 text-body-sm",
  lg: "h-12 rounded-lg px-5 text-body",
};

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
}

export function buttonStyles({
  variant = "primary",
  size = "md",
  fullWidth,
  className,
}: ButtonStyleOptions = {}): string {
  return cn(base, variants[variant], sizes[size], fullWidth && "w-full", className);
}

interface ContentProps {
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
}

export type ButtonProps = ComponentProps<"button"> & ButtonStyleOptions & ContentProps;

export function Button({
  variant,
  size,
  fullWidth,
  className,
  leadingIcon,
  trailingIcon,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonStyles({ variant, size, fullWidth, className })}
      {...props}
    >
      {leadingIcon}
      {children}
      {trailingIcon}
    </button>
  );
}

export type ButtonLinkProps = ComponentProps<typeof Link> & ButtonStyleOptions & ContentProps;

/** A navigation link styled as a button. Use for navigation; use <Button> for actions. */
export function ButtonLink({
  variant,
  size,
  fullWidth,
  className,
  leadingIcon,
  trailingIcon,
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link className={buttonStyles({ variant, size, fullWidth, className })} {...props}>
      {leadingIcon}
      {children}
      {trailingIcon}
    </Link>
  );
}
