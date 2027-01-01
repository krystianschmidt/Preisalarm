import { useId } from "react";

/**
 * Something that is on or off and takes effect at once.
 *
 * Its name is no <label>: a label can only name a form control, and this is a
 * button acting as a switch. `aria-labelledby` is the association that actually
 * reaches assistive technology.
 */
export function Switch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();

  return (
    <div className="flex min-h-10 items-center justify-between gap-3 md:min-h-7">
      <span id={id} className="text-[12.5px] font-semibold text-ink-strong">
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        onClick={() => onChange(!checked)}
        disabled={disabled}
        className={[
          "relative h-[22px] w-[38px] shrink-0 rounded-[13px] transition-colors disabled:opacity-50",
          checked ? "bg-accent" : "bg-line-strong",
        ].join(" ")}
      >
        <span
          className={[
            "absolute top-[3px] h-4 w-4 rounded-full bg-white transition-[left] duration-150",
            checked ? "left-[19px]" : "left-[3px]",
          ].join(" ")}
        />
      </button>
    </div>
  );
}
