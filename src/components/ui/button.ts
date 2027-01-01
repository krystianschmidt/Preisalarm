/**
 * How a button looks, for buttons and for links that act like one.
 *
 * At least 40 pixels high on a phone: that is what a thumb hits.
 */
const BASE =
  "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[var(--radius-button)] px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors disabled:opacity-50 md:min-h-9";

const VARIANTS = {
  primary:
    "bg-accent text-white shadow-[var(--shadow-accent)] hover:bg-accent-hover",
  secondary:
    "border border-line-strong bg-card text-ink-soft hover:bg-line-softer",
  danger: "border border-line-strong bg-card text-bad hover:bg-bad-tint",
} as const;

export function buttonClass(variant: keyof typeof VARIANTS): string {
  return `${BASE} ${VARIANTS[variant]}`;
}

/** For what is possible with every row of a list, and rarely done. */
export const QUIET_BUTTON =
  "inline-flex min-h-10 items-center text-[12px] text-ink-faint underline decoration-line-strong underline-offset-2 hover:text-ink-strong hover:decoration-current disabled:opacity-50 md:min-h-7";
