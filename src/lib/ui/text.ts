/** Small pieces of German that several screens and messages put together. */

/** „1 Angebot“, „3 Angebote“. */
export function countOf(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

const ratingFormatter = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Stars: „4,6“. */
export function formatRating(rating: number): string {
  return ratingFormatter.format(rating);
}
