/**
 * Something that was not done, and why.
 *
 * Returned, not thrown: the message is for the user, and a Server Action that
 * throws arrives in the browser without one.
 */
export interface Refusal {
  ok: false;
  /** German, shown as it is. */
  message: string;
  /** What a form marks. Empty when no single field is to blame. */
  fieldPaths: string[];
}

/** What every write answers with. */
export type WriteResult = { ok: true } | Refusal;

export function refuse(message: string, ...fieldPaths: string[]): Refusal {
  return { ok: false, message, fieldPaths };
}
