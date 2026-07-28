/**
 * Intl separates a formatted amount from its currency symbol with a narrow
 * no-break space, and which one it picks varies by ICU version. Comparing a
 * formatted string against a literal without normalising produces a failure
 * whose expected and actual values look identical in the output.
 */
export function normalizeSpaces(text: string): string {
  return text.replace(/\s/gu, " ");
}
