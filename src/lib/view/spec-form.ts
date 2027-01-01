/** The form for a product: what stands in it at first, and what it has to know. */
import { readAssistant } from "@/db/assistant-usage";
import type { AppDatabase } from "@/db/index";
import { readQuota } from "@/db/quota";
import type { ConfigEnv } from "@/lib/config";
import { readStanding } from "@/lib/pipeline/situation";
import { toSpecForm, type SpecForm } from "@/lib/spec-form";
import { describeAttributesInWords } from "@/lib/spec-guard";

export interface SpecFormFacts {
  /** „Saison: …“, from the table the rules check by. */
  checkableAttributes: readonly string[];
  /** Null as long as nobody has asked. */
  searchesLeft: number | null;
  /** Whether somebody besides the rules reads the titles. */
  assistantReady: boolean;
}

export function loadFormFacts(
  db: AppDatabase,
  env: ConfigEnv = process.env,
): SpecFormFacts {
  return {
    checkableAttributes: describeAttributesInWords(),
    searchesLeft: readQuota(db)?.searchesLeft ?? null,
    assistantReady: readAssistant(db, env).state === "ready",
  };
}

export interface SpecEditView {
  productId: number;
  title: string;
  initial: SpecForm;
  facts: SpecFormFacts;
}

/** Null for a product that does not exist. */
export function loadSpecEdit(
  db: AppDatabase,
  productId: number,
  env?: ConfigEnv,
): SpecEditView | null {
  const standing = readStanding(db, productId);
  if (standing === null) return null;
  const { product, spec } = standing;
  return {
    productId,
    title: product.title,
    initial: toSpecForm(spec, product.currency),
    facts: loadFormFacts(db, env),
  };
}

/**
 * The same again under another title: for a second size or a second quantity,
 * and the only way from a model to a kind of product.
 */
export function loadSpecCopy(
  db: AppDatabase,
  productId: number,
): SpecForm | null {
  const standing = readStanding(db, productId);
  if (standing === null) return null;
  const form = toSpecForm(standing.spec, standing.product.currency);
  return { ...form, title: `${form.title} (Kopie)` };
}
