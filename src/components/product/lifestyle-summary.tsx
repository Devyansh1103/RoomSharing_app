import type { LifestyleSummary as Summary } from "@/lib/lifestyle/types";
import { TagList } from "./details";

/**
 * Concise lifestyle summary built only from answers the person chose to show
 * ("On my profile"). Reusable by discovery: pass the `lifestyle` object returned by
 * GET /api/lifestyle/:profileId. "tags" for cards; "full" adds question → answer lines.
 */
export function LifestyleSummary({
  summary,
  variant = "tags",
  limit,
  emptyText = "Nothing shared yet.",
}: {
  summary: Summary;
  variant?: "tags" | "full";
  limit?: number;
  emptyText?: string;
}) {
  if (summary.items.length === 0) {
    return <p className="text-body-sm text-ink-muted">{emptyText}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {summary.tags.length > 0 && (
        <TagList label="Lifestyle" kind="lifestyle" items={summary.tags} limit={limit} />
      )}
      {variant === "full" && (
        <dl className="divide-y divide-line">
          {summary.items.map((item) => (
            <div
              key={item.key}
              className="grid grid-cols-1 gap-0.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-4"
            >
              <dt className="text-body-sm text-ink-muted">{item.question}</dt>
              <dd className="text-body-sm font-medium text-ink">{item.answer}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
