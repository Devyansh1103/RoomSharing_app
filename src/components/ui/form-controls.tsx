"use client";

import { ChevronDown } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { controlStyles } from "./field";

/* ---------------------------------- Input --------------------------------- */

export interface InputProps extends ComponentProps<"input"> {
  leadingIcon?: ReactNode;
}

export function Input({ leadingIcon, className, ...props }: InputProps) {
  if (!leadingIcon) {
    return <input className={cn(controlStyles, "h-11", className)} {...props} />;
  }
  return (
    <div className="relative">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-subtle [&_svg]:size-4.5"
      >
        {leadingIcon}
      </span>
      <input className={cn(controlStyles, "h-11 pl-10", className)} {...props} />
    </div>
  );
}

/* -------------------------------- Textarea -------------------------------- */

export function Textarea({ className, rows = 4, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea rows={rows} className={cn(controlStyles, "resize-y py-2.5", className)} {...props} />
  );
}

/* --------------------------------- Select --------------------------------- */

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends Omit<ComponentProps<"select">, "children"> {
  options: SelectOption[];
}

/** Native <select> for reliable keyboard, screen-reader and mobile picker support. */
export function Select({ options, className, ...props }: SelectProps) {
  return (
    <div className="relative">
      <select className={cn(controlStyles, "h-11 appearance-none pr-10", className)} {...props}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-muted"
      />
    </div>
  );
}

/* -------------------------------- Checkbox -------------------------------- */

export interface CheckboxProps extends Omit<ComponentProps<"input">, "type"> {
  label: ReactNode;
  description?: ReactNode;
}

export function Checkbox({ label, description, className, id, ...props }: CheckboxProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <input
        id={inputId}
        type="checkbox"
        aria-describedby={description ? `${inputId}-desc` : undefined}
        className="mt-0.5 size-5 shrink-0 rounded-sm border-line-strong accent-primary-600 disabled:cursor-not-allowed"
        {...props}
      />
      <div className="min-w-0">
        <label htmlFor={inputId} className="text-body-sm font-medium text-ink">
          {label}
        </label>
        {description && (
          <p id={`${inputId}-desc`} className="text-caption text-ink-muted">
            {description}
          </p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------- RadioGroup ------------------------------- */

export interface RadioOption {
  value: string;
  label: string;
  description?: string;
}

export interface RadioGroupProps {
  name: string;
  legend: string;
  hideLegend?: boolean;
  options: RadioOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

/** Native radios inside a fieldset: arrow-key navigation comes for free. */
export function RadioGroup({
  name,
  legend,
  hideLegend,
  options,
  value,
  onChange,
  disabled,
  className,
}: RadioGroupProps) {
  const groupId = useId();
  return (
    <fieldset className={cn("flex flex-col gap-2", className)} disabled={disabled}>
      <legend className={cn("mb-1 text-label font-semibold text-ink", hideLegend && "sr-only")}>
        {legend}
      </legend>
      {options.map((option) => {
        const optionId = `${groupId}-${option.value}`;
        const checked = option.value === value;
        return (
          <label
            key={option.value}
            htmlFor={optionId}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors",
              checked
                ? "border-primary-600 bg-primary-50"
                : "border-line bg-surface hover:border-line-strong",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <input
              id={optionId}
              type="radio"
              name={name}
              value={option.value}
              checked={checked}
              onChange={() => onChange(option.value)}
              className="mt-0.5 size-4.5 shrink-0 accent-primary-600"
            />
            <span className="min-w-0">
              <span className="block text-body-sm font-medium text-ink">{option.label}</span>
              {option.description && (
                <span className="block text-caption text-ink-muted">{option.description}</span>
              )}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/* --------------------------------- Switch --------------------------------- */

export interface SwitchProps {
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/** Toggle switch (role="switch"). Space/Enter toggles via native button behaviour. */
export function Switch({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  className,
}: SwitchProps) {
  const id = useId();
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        <span id={`${id}-label`} className="block text-body-sm font-medium text-ink">
          {label}
        </span>
        {description && (
          <span id={`${id}-desc`} className="block text-caption text-ink-muted">
            {description}
          </span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors",
          checked ? "bg-primary-600" : "bg-line-strong",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "inline-block size-6 rounded-full bg-surface shadow-sm transition-transform",
            checked ? "translate-x-5" : "translate-x-0",
          )}
        />
      </button>
    </div>
  );
}
