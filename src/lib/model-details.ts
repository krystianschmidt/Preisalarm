/**
 * What is known about a model beyond its offers: how it was rated, what buyers
 * wrote, who tested it, which shops have it.
 *
 * Fetched on request, because it takes two searches, and kept as it was found.
 */
import { z } from "zod";

import { digestSchema } from "@/lib/assistant/verdict";
import { rawOfferSchema } from "@/lib/search/offer";

const modelDetailsSchema = z.object({
  rating: z.number().nullable(),
  reviews: z.number().nullable(),
  /** How many people gave how many stars. */
  spread: z.array(z.object({ stars: z.number(), count: z.number() })),
  opinions: z.array(
    z.object({
      title: z.string().nullable(),
      text: z.string(),
      stars: z.number().nullable(),
      source: z.string().nullable(),
    }),
  ),
  videos: z.array(
    z.object({ title: z.string(), url: z.string(), by: z.string().nullable() }),
  ),
  reports: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      source: z.string().nullable(),
      excerpt: z.string().nullable(),
    }),
  ),
  /**
   * Every shop on the product's page. They are no measurement: a run is one
   * observation of everything, and this is a look at one model in between.
   */
  stores: z.array(rawOfferSchema),
  /** What the assistant makes of it. Null where nobody was asked. */
  digest: digestSchema.nullable(),
});

export type ModelDetails = z.output<typeof modelDetailsSchema>;

/** Null for what a version wrote that knew something else. */
export function parseModelDetails(json: string | null): ModelDetails | null {
  if (json === null) return null;
  try {
    return modelDetailsSchema.safeParse(JSON.parse(json)).data ?? null;
  } catch {
    return null;
  }
}
