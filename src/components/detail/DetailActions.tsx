"use client";

import Link from "next/link";
import { useState } from "react";

import { DeleteProductDialog } from "@/components/produkte/DeleteProductDialog";
import { PurchaseDialog } from "@/components/produkte/PurchaseDialog";
import { useTogglePause } from "@/components/produkte/useTogglePause";
import { buttonClass } from "@/components/ui/button";
import type { ProductStatus } from "@/db/schema";
import { copyHref } from "@/lib/ui/product-links";

/** What can be done with a product as a whole, from its own screen. */
export function DetailActions({
  productId,
  title,
  status,
  quantity,
  currencySymbol,
  purchase,
}: {
  productId: number;
  title: string;
  status: ProductStatus;
  quantity: number;
  currencySymbol: string;
  /** What the dialog about the purchase starts from. */
  purchase: { price: string; from: string };
}) {
  const [asking, setAsking] = useState<"purchase" | "deletion" | null>(null);
  const pause = useTogglePause(productId, status);
  const close = () => setAsking(null);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "done" ? null : (
        <>
          <button
            type="button"
            onClick={() => setAsking("purchase")}
            className={buttonClass("secondary")}
          >
            Gekauft
          </button>
          <Link
            href={`/produkte/${productId}/bearbeiten`}
            className={buttonClass("secondary")}
          >
            Bearbeiten
          </Link>
        </>
      )}

      <button
        type="button"
        onClick={pause.toggle}
        disabled={pause.pending}
        className={buttonClass("secondary")}
      >
        {pause.label}
      </button>

      <Link href={copyHref(productId)} className={buttonClass("secondary")}>
        Kopieren
      </Link>

      <button
        type="button"
        onClick={() => setAsking("deletion")}
        className={buttonClass("danger")}
      >
        Löschen
      </button>

      {asking === "purchase" ? (
        <PurchaseDialog
          productId={productId}
          wasPaused={status === "paused"}
          quantity={quantity}
          currencySymbol={currencySymbol}
          suggestion={purchase}
          onClose={close}
        />
      ) : null}
      <DeleteProductDialog
        productId={productId}
        title={title}
        open={asking === "deletion"}
        onClose={close}
        redirectToList
      />
    </div>
  );
}
