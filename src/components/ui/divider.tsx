import { cn } from "@/lib/cn";

export interface DividerProps {
  label?: string;
  className?: string;
}

export function Divider({ label, className }: DividerProps) {
  if (!label) return <hr className={cn("border-0 border-t border-line", className)} />;
  return (
    <div role="separator" aria-label={label} className={cn("flex items-center gap-3", className)}>
      <span className="h-px flex-1 bg-line" />
      <span aria-hidden="true" className="text-caption font-medium text-ink-muted">
        {label}
      </span>
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}
