"use client";

import { rejectReviewsAction, reopenReviewsAction } from "@app/review/actions";
import { QUIET_BUTTON } from "@/components/ui/button";
import { useAction } from "@/components/ui/useAction";
import { countOf } from "@/lib/ui/text";

/** For a product whose search brought nothing but the wrong thing. */
export function RejectAll({ ids }: { ids: number[] }) {
  const { pending, run } = useAction();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        run(
          () => rejectReviewsAction(ids),
          `${countOf(ids.length, "Angebot", "Angebote")} verworfen`,
          () => reopenReviewsAction(ids),
        )
      }
      className={`${QUIET_BUTTON} font-semibold`}
    >
      Alle {ids.length} verwerfen
    </button>
  );
}
