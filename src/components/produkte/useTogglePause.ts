import { useTransition } from "react";

import { pauseProductAction, resumeProductAction } from "@app/produkte/actions";
import { useToast } from "@/components/ui/Toast";
import { settle } from "@/lib/ui/settle";

/**
 * Pausing and resuming, the same from the list as from the product's screen.
 *
 * Reversible, so it gets an undo rather than a confirmation up front.
 */
export function useTogglePause(
  productId: number,
  status: "active" | "paused",
): { label: string; pending: boolean; toggle: () => void } {
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const paused = status === "paused";

  function toggle(): void {
    const [change, revert] = paused
      ? [resumeProductAction, pauseProductAction]
      : [pauseProductAction, resumeProductAction];

    startTransition(async () => {
      const result = await settle(change(productId));
      toast(
        result.ok
          ? {
              message: paused ? "Tracking fortgesetzt" : "Tracking pausiert",
              undo: () => revert(productId),
            }
          : { message: result.message },
      );
    });
  }

  return { label: paused ? "Fortsetzen" : "Pausieren", pending, toggle };
}
