/**
 * What an offer is recognised by, within a run and from one run to the next.
 *
 * The address will not do. Google's contains the number of the offer, but also
 * the search it was found with and the product it is filed under at the
 * moment. Two queries thus give one offer two addresses, and of 38 offers found
 * again an hour later two had been filed elsewhere: their answered questions
 * would have come back, and an excluded one would have been measured again. The
 * number had stayed the same for all 38.
 *
 * Every other address stands for itself.
 */
export function offerKey(url: string): string {
  const number = /headlineOfferDocid(?::|%3A)(\d+)/i.exec(url)?.[1];
  return number === undefined ? url : `google:${number}`;
}

/**
 * The page an offer stands on. Google puts several shops on one, and opened for
 * the first of them it has answered for the others.
 *
 * Good for one run and no longer: tomorrow the offer may be filed elsewhere.
 */
export function pageKey(url: string): string {
  const number = /catalogid(?::|%3A)(\d+)/i.exec(url)?.[1];
  return number === undefined ? offerKey(url) : `page:${number}`;
}
