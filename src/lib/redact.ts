/**
 * Removes secrets from a string bound for a log line, an error or a row.
 *
 * Each value is trimmed first, because that is the form it is used in: a
 * request carries the trimmed key, so the trimmed key is what an error message
 * echoes back. Looking for the raw value would find nothing and let the real
 * one through.
 */
export function redact(
  text: string,
  ...secrets: (string | undefined)[]
): string {
  let out = text;
  for (const secret of secrets) {
    const value = secret?.trim();
    if (value) out = out.split(value).join("[REDACTED]");
  }
  return out;
}
