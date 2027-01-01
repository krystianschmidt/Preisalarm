/** Small pieces of German that several screens and messages put together. */

/** „1 Angebot“, „3 Angebote“. */
export function countOf(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Cut off after a whole word, for where there is room for one line. */
export function shorten(text: string, length: number): string {
  if (text.length <= length) return text;
  const cut = text.slice(0, length);
  const word = cut.lastIndexOf(" ");
  return `${(word > length / 2 ? cut.slice(0, word) : cut).trimEnd()} …`;
}

const ratingFormatter = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Stars: „4,6“. */
export function formatRating(rating: number): string {
  return ratingFormatter.format(rating);
}
