import type { ReactNode } from "react";

/** The first few of a list, and the rest behind one click. */
export function ShowMore({
  first,
  what,
  children,
}: {
  first: number;
  /** „Angebote“, for „Weitere 12 Angebote anzeigen“. */
  what: string;
  children: readonly ReactNode[];
}) {
  // One more than announced is not worth a click.
  const shown = children.length <= first + 1 ? children.length : first;
  const rest = children.slice(shown);

  return (
    <>
      <ul className="divide-y divide-line-soft">{children.slice(0, shown)}</ul>
      {rest.length === 0 ? null : (
        <details className="border-t border-line-soft">
          <summary className="cursor-pointer px-4 py-3 text-[12.5px] font-semibold text-accent hover:underline">
            Weitere {rest.length} {what} anzeigen
          </summary>
          <ul className="divide-y divide-line-soft border-t border-line-soft">
            {rest}
          </ul>
        </details>
      )}
    </>
  );
}
