/**
 * What a failed request can say about itself, shared by every provider.
 *
 * `fetch` reports nearly every network problem as "fetch failed" and keeps the
 * reason on `cause` — no such host, connection refused, expired certificate.
 * These messages end up in the run history, where the bare version tells the
 * reader nothing they could act on.
 */
export function describeTransportError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // Raised by `AbortSignal.timeout`, on `fetch` and on reading the body alike.
  if (error.name === "TimeoutError") {
    return "keine Antwort innerhalb des Zeitlimits";
  }

  const { cause } = error;
  if (!(cause instanceof Error)) return error.message;

  // A refused connection arrives as an AggregateError with an empty message;
  // its code is then the only thing it says.
  const code = "code" in cause ? String(cause.code) : "";
  const detail = cause.message || code;
  return detail === "" ? error.message : `${error.message} (${detail})`;
}
