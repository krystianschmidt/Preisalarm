"use client";

import { useTransition } from "react";

import { searchAllAction, searchNowAction } from "@app/produkte/actions";
import { useToast } from "@/components/ui/Toast";
import { buttonClass } from "@/components/ui/button";
import { settle } from "@/lib/ui/settle";
import { countOf } from "@/lib/ui/text";
import type { SearchView } from "@/lib/view/search";

/** „5 Suchen“, or „5 bis 15 Suchen“ where pages may have to be opened. */
const describeCost = ({ from, to }: SearchView["cost"]): string =>
  from === to ? countOf(from, "Suche", "Suchen") : `${from} bis ${to} Suchen`;

/**
 * Asks for a search, of one product or of all.
 *
 * What it costs stands beside it, because the allowance is the one thing here
 * that can run out. Where nothing would come of it, the reason stands there
 * instead of a button.
 */
export function SearchNow({
  productId,
  search,
}: {
  /** Null for every active product. */
  productId: number | null;
  search: SearchView;
}) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  if (search.unavailable !== null) {
    return (
      <p className="text-[12px] leading-snug text-bad-strong">
        {search.unavailable}
      </p>
    );
  }

  const busy = pending || search.state !== "idle";

  function ask(): void {
    startTransition(async () => {
      const result = await settle(
        productId === null ? searchAllAction() : searchNowAction(productId),
      );
      if (!result.ok) toast({ message: result.message });
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <button
        type="button"
        onClick={ask}
        disabled={busy}
        className={buttonClass(productId === null ? "secondary" : "primary")}
      >
        {search.state === "running"
          ? "Sucht …"
          : busy
            ? "Gleich geht es los …"
            : productId === null
              ? "Alle jetzt suchen"
              : "Jetzt suchen"}
      </button>
      <span className="text-[11.5px] text-ink-faint">
        {describeCost(search.cost)}
        {search.left === null ? "" : `, ${search.left} übrig`}
      </span>
    </div>
  );
}
