import { useTransition } from "react";

import { pauseProductAction, resumeProductAction } from "@app/produkte/actions";
import { useToast } from "@/components/ui/Toast";
import type { ProductStatus } from "@/db/schema";
import { settle } from "@/lib/ui/settle";

const LABELS: Record<ProductStatus, string> = {
  active: "Pausieren",
  paused: "Fortsetzen",
  done: "Weiter beobachten",
};

/**
 * Pausing and going on, the same from the list as from the product's screen.
 *
 * Pausing is reversible, so it gets an undo rather than a confirmation up
 * front. Going on after a purchase gets none: it drops the note about it, and
 * that is in the dialog behind „Gekauft“.
 */
export function useTogglePause(
  productId: number,
  status: ProductStatus,
): { label: string; pending: boolean; toggle: () => void } {
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const active = status === "active";

  function toggle(): void {
    startTransition(async () => {
      const result = await settle(
        active ? pauseProductAction(productId) : resumeProductAction(productId),
      );
      if (!result.ok) {
        toast({ message: result.message });
        return;
      }
      toast({
        message: active ? "Pausiert" : "Wird wieder gesucht",
        ...(status === "done"
          ? {}
          : {
              undo: () =>
                active
                  ? resumeProductAction(productId)
                  : pauseProductAction(productId),
            }),
      });
    });
  }

  return { label: LABELS[status], pending, toggle };
}
