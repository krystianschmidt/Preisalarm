import type { ProductSpec } from "@/lib/spec";
import { guardProducedSpec } from "@/lib/llm/guard";

export interface CreateResult {
  ok: boolean;
  message?: string;
  productId?: number;
}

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
  const guarded = guardProducedSpec(spec);
  if (!guarded.ok) return { ok: false, message: guarded.message };

  const result = deps.create(guarded.spec);
  if (!result.ok) return result;

  await deps.markOnboardingComplete();
  return result;
}
