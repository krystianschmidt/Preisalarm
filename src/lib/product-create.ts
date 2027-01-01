import { refuse, type Refusal } from "@/lib/refusal";
import type { ProductSpec } from "@/lib/spec";
import { guardSpecInput } from "@/lib/spec-guard";

/** A created product always has an id, so nobody has to handle its absence. */
export type CreateResult = { ok: true; productId: number } | Refusal;

export interface ProductCreationDeps {
  create(spec: ProductSpec): CreateResult;
  markOnboardingComplete(): Promise<void>;
}

/**
 * The consequence boundary shared by every product-creation entry point.
 * Completion follows a successful write; validation and write failures leave
 * first-run state untouched.
 */
export async function createGuardedProduct(
  spec: unknown,
  deps: ProductCreationDeps,
): Promise<CreateResult> {
  const guarded = guardSpecInput(spec);
  if (!guarded.ok) return refuse(guarded.message, ...guarded.fieldPaths);

  const result = deps.create(guarded.spec);
  if (!result.ok) return result;

  await deps.markOnboardingComplete();
  return result;
}
