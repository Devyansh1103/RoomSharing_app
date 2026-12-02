/** Inline busy indicator for buttons. Decorative: the button text says what is happening. */
export function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="size-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin"
    />
  );
}
