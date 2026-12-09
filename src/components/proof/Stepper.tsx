"use client";

import { num } from "./ui";

type Props = {
  value: string;
  /** How much one tap changes the value. */
  step: number;
  min?: number;
  /** Accessible name of the input. The buttons are "Decrease ..." and "Increase ...". */
  name: string;
  onChange: (value: string) => void;
};

const fmt = (n: number) => String(Number(n.toFixed(2)));

/**
 * A number box with − and + buttons. 48 px tall and 44 px wide, so a thumb hits them,
 * and it shrinks to share a row with a second stepper on a phone.
 */
export function Stepper({ value, step, min = 0, name, onChange }: Props) {
  const current = num(value) ?? 0;
  const btn =
    "flex h-12 w-11 shrink-0 select-none items-center justify-center border border-line text-2xl leading-none hover:border-glow active:bg-glow/10";
  return (
    <div className="flex min-w-0 items-stretch">
      <button type="button" className={btn} aria-label={`Decrease ${name}`} onClick={() => onChange(fmt(Math.max(min, current - step)))}>
        −
      </button>
      <input
        className="h-12 min-w-0 flex-1 border-y border-line bg-transparent text-center font-mono text-base text-foreground outline-none focus:border-glow"
        inputMode="decimal"
        aria-label={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" className={btn} aria-label={`Increase ${name}`} onClick={() => onChange(fmt(current + step))}>
        +
      </button>
    </div>
  );
}
