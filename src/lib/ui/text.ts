/** Small pieces of German that several screens and messages put together. */

/** „1 Angebot“, „3 Angebote“. */
export function countOf(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}
