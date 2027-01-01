/** Addresses that mean something beyond the page they lead to. */

/** The form for a new product, filled in like an existing one. */
export const copyHref = (productId: number): string =>
  `/produkte/neu?weg=formular&vorlage=${productId}`;
