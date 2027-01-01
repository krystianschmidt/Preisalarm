/** What tests and buyers make of a model, taken together. */
import { z } from "zod";

export const REPORT_VERDICTS = ["good", "mixed", "bad"] as const;

export type ReportVerdict = (typeof REPORT_VERDICTS)[number];

export const digestSchema = z.object({
  /** Null where what was found does not say. */
  verdict: z.enum(REPORT_VERDICTS).nullable(),
  /** Two or three German sentences. */
  summary: z.string(),
  pros: z.array(z.string()),
  cons: z.array(z.string()),
});

export type Digest = z.output<typeof digestSchema>;
