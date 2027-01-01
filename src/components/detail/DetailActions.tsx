"use client";

import Link from "next/link";
import { useState } from "react";

import { DeleteProductDialog } from "@/components/produkte/DeleteProductDialog";
import { useTogglePause } from "@/components/produkte/useTogglePause";
import { buttonClass } from "@/components/ui/button";

/** Edit, pause and delete, from the product's own screen. */
export function DetailActions({
  productId,
  title,
  status,
}: {
  productId: number;
  title: string;
  status: "active" | "paused";
}) {
  const [confirming, setConfirming] = useState(false);
  const pause = useTogglePause(productId, status);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link
        href={`/produkte/${productId}/bearbeiten`}
        className={buttonClass("secondary")}
      >
        Bearbeiten
      </Link>

      <button
        type="button"
        onClick={pause.toggle}
        disabled={pause.pending}
        className={buttonClass("secondary")}
      >
        {pause.label}
      </button>

      <button
        type="button"
        onClick={() => setConfirming(true)}
        className={buttonClass("danger")}
      >
        Löschen
      </button>

      <DeleteProductDialog
        productId={productId}
        title={title}
        open={confirming}
        onClose={() => setConfirming(false)}
        redirectToList
      />
    </div>
  );
}
