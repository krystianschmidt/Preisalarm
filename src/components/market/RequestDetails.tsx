"use client";

import { requestDetailsAction } from "@app/produkte/actions";
import { RequestButton } from "@/components/search/RequestButton";
import type { RequestView } from "@/lib/view/search";

/** Asks for tests, ratings and shops of one model. */
export function RequestDetails({
  productId,
  modelKey,
  request,
  again,
}: {
  productId: number;
  modelKey: string;
  request: RequestView;
  /** Whether something was found before. */
  again: boolean;
}) {
  return (
    <RequestButton
      request={request}
      label={again ? "Neu laden" : "Tests und Bewertungen laden"}
      cost="2 Suchen"
      ask={() => requestDetailsAction(productId, modelKey)}
    />
  );
}
