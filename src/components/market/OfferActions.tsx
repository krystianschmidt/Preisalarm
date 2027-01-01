"use client";

import { useState } from "react";

import {
  acceptOfferAction,
  excludeOfferAction,
  resetOfferAction,
  setModelExcludedAction,
} from "@app/produkte/actions";
import { QUIET_BUTTON } from "@/components/ui/button";
import { useAction } from "@/components/ui/useAction";

/**
 * What the user says about offers and models. Everything here can be taken
 * back, from the toast and from the list of what was sorted out.
 */

interface OfferProps {
  productId: number;
  offerId: number;
}

export function ExcludeOffer({ productId, offerId }: OfferProps) {
  const { pending, run } = useAction();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        run(
          () => excludeOfferAction(productId, { offerId }),
          "Angebot ausgeschlossen",
          () => resetOfferAction(productId, { offerId }),
        )
      }
      className={QUIET_BUTTON}
    >
      Passt nicht
    </button>
  );
}

/** Takes the user's own no back. The rules decide again. */
export function ResetOffer({ productId, offerId }: OfferProps) {
  const { pending, run } = useAction();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        run(
          () => resetOfferAction(productId, { offerId }),
          "Wieder zugelassen",
          () => excludeOfferAction(productId, { offerId }),
        )
      }
      className={`${QUIET_BUTTON} font-semibold`}
    >
      Wieder zulassen
    </button>
  );
}

/** Overrules a rule or the assistant for this one offer. */
export function AcceptOffer({
  productId,
  offerId,
  needsBundleCount,
}: OfferProps & {
  /** The title leaves open what the price covers, so it has to be said. */
  needsBundleCount: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [count, setCount] = useState("");
  const { pending, run } = useAction();

  function accept(): void {
    if (needsBundleCount && !asking) {
      setAsking(true);
      return;
    }
    run(
      () =>
        needsBundleCount
          ? acceptOfferAction(productId, offerId, count)
          : acceptOfferAction(productId, offerId),
      "Angebot zählt jetzt mit",
      () => resetOfferAction(productId, { offerId }),
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      {asking ? (
        <label className="text-[12px] text-ink-soft">
          Preis gilt für{" "}
          <input
            value={count}
            onChange={(event) => setCount(event.target.value)}
            inputMode="numeric"
            aria-label="Stückzahl, für die der Preis gilt"
            className="tabular min-h-9 w-14 rounded-[var(--radius-chip)] border border-line bg-card px-2 text-[13px] md:min-h-7"
          />{" "}
          Stück
        </label>
      ) : null}
      <button
        type="button"
        disabled={pending || (asking && count.trim() === "")}
        onClick={accept}
        className={`${QUIET_BUTTON} font-semibold`}
      >
        {asking ? "Übernehmen" : "Passt doch"}
      </button>
    </span>
  );
}

export function ExcludeModel({
  productId,
  modelKey,
  excluded,
}: {
  productId: number;
  modelKey: string;
  /** Whether it is out already, so that this lets it back in. */
  excluded: boolean;
}) {
  const { pending, run } = useAction();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        run(
          () => setModelExcludedAction(productId, modelKey, !excluded),
          excluded ? "Modell wieder zugelassen" : "Modell ausgeschlossen",
          () => setModelExcludedAction(productId, modelKey, excluded),
        )
      }
      className={`${QUIET_BUTTON} ${excluded ? "font-semibold" : ""}`}
    >
      {excluded ? "Wieder zulassen" : "Modell ausschließen"}
    </button>
  );
}
