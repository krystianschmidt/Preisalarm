/** One search for every query, and one for each further source. */
export function countSearches(
  queries: number,
  sources: Readonly<Record<string, boolean>>,
): number {
  return queries + Object.values(sources).filter(Boolean).length;
}
