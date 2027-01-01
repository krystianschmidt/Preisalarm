/**
 * The offer snapshot stored with a review item.
 *
 * A review item outlives the search result it came from: the question may be
 * answered days later, by which time the offer is no longer in any response.
 * So the candidate is a copy, not a reference.
 */
import { z } from "zod";

const candidateSchema = z.object({
  title: z.string().nullable().default(null),
  /** With shipping where it is known. */
  price: z.number().nullable().default(null),
  currency: z.string().nullable().default(null),
  merchant: z.string().nullable().default(null),
  url: z.string().nullable().default(null),
  /** The provider's own mark. Titles rarely say it. */
  secondHand: z.boolean().default(false),
});

export type ReviewCandidate = z.infer<typeof candidateSchema>;

export function serializeCandidate(
  candidate: z.input<typeof candidateSchema>,
): string {
  return JSON.stringify(candidate);
}

/**
 * Returns `null` for anything unreadable rather than throwing.
 *
 * One malformed row must not take down the screen that shows every other
 * question — the queue is the place the user goes when something is already
 * unclear.
 */
export function parseCandidate(json: string): ReviewCandidate | null {
  try {
    const result = candidateSchema.safeParse(JSON.parse(json));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
