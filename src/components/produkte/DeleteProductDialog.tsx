"use client";

import { useTransition } from "react";

import { deleteProductAction } from "@app/produkte/actions";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { settle } from "@/lib/ui/settle";

/**
 * Asks before deleting, the same from the list as from the product's screen.
 *
 * No undo afterwards: it would mean soft deletion, and the price history is
 * what makes this irreversible in the first place.
 */
export function DeleteProductDialog({
  productId,
  title,
  open,
  onClose,
  redirectToList = false,
}: {
  productId: number;
  title: string;
  open: boolean;
  onClose: () => void;
  /** For the product's own screen, which stops existing on success. */
  redirectToList?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function remove(): void {
    const deleted = { message: `„${title}“ gelöscht` };

    startTransition(async () => {
      try {
        const result = await settle(
          deleteProductAction(productId, { redirectToList }),
        );
        onClose();
        toast(result.ok ? deleted : { message: result.message });
      } catch (redirect) {
        // All that `settle` lets through: the product is gone, and Next is on
        // its way to the list.
        toast(deleted);
        throw redirect;
      }
    });
  }

  if (!open) return null;

  return (
    <ConfirmDialog
      title="Produkt löschen?"
      body={`„${title}“ wird mit seinem gesamten Preisverlauf gelöscht. Der Verlauf wurde über Tage gemessen und lässt sich nicht wiederherstellen.`}
      confirmLabel="Endgültig löschen"
      pending={pending}
      onConfirm={remove}
      onCancel={onClose}
    />
  );
}
