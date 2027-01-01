"use client";

import { requestLookAction } from "@app/review/actions";
import {
  RequestAnswer,
  RequestButton,
} from "@/components/search/RequestButton";
import { countOf } from "@/lib/ui/text";
import type { LookupView } from "@/lib/view/review";

/**
 * Has the app look on the pages of the offers itself, before anybody reads them
 * one by one. Gone once every page has been opened.
 */
export function LookUp({
  productId,
  lookup,
}: {
  productId: number;
  lookup: LookupView;
}) {
  return lookup.pages === 0 && lookup.state === "idle" ? (
    <RequestAnswer request={lookup} />
  ) : (
    <RequestButton
      request={lookup}
      label="Auf den Seiten nachsehen"
      cost={countOf(lookup.pages, "Suche", "Suchen")}
      ask={() => requestLookAction(productId)}
    />
  );
}
