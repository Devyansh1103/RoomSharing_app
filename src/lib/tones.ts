/**
 * Placeholder portrait/avatar palettes. Real, moderated profile photos replace these in a
 * later phase (TRD §12). Each tone pairs a background with an accessible foreground.
 */
export const portraitTones = [
  {
    bg: "bg-primary-100",
    fg: "text-primary-800",
    fill: "fill-primary-300",
    soft: "fill-primary-200",
  },
  { bg: "bg-coral-100", fg: "text-coral-800", fill: "fill-coral-300", soft: "fill-coral-200" },
  { bg: "bg-sage-200", fg: "text-sage-700", fill: "fill-sage-400", soft: "fill-sage-300" },
  { bg: "bg-warning-50", fg: "text-warning-700", fill: "fill-warning-200", soft: "fill-coral-100" },
  { bg: "bg-info-50", fg: "text-info-700", fill: "fill-info-200", soft: "fill-primary-100" },
  {
    bg: "bg-primary-200",
    fg: "text-primary-900",
    fill: "fill-primary-400",
    soft: "fill-primary-300",
  },
  { bg: "bg-coral-200", fg: "text-coral-800", fill: "fill-coral-400", soft: "fill-coral-300" },
  { bg: "bg-sage-100", fg: "text-sage-700", fill: "fill-sage-300", soft: "fill-sage-200" },
] as const;

export function portraitTone(index: number) {
  return portraitTones[Math.abs(index) % portraitTones.length];
}
