import type { Note } from "@/lib/weigh";

const TONES: Record<Note["tone"], string> = {
  good: "bg-good-tint text-good-strong",
  bad: "bg-bad-tint text-bad-strong",
  neutral: "bg-neutral-tint text-ink-soft",
};

/** What speaks for and against something, one word of advice per chip. */
export function Notes({ notes }: { notes: readonly Note[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="mt-1.5 flex flex-wrap gap-1.5">
      {notes.map(({ text, tone }) => (
        <li
          key={text}
          className={`rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-medium ${TONES[tone]}`}
        >
          {text}
        </li>
      ))}
    </ul>
  );
}
