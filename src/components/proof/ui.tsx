import type { ReactNode } from "react";

export const inputClass =
  "w-full border border-line bg-transparent px-3 py-2 font-mono text-sm normal-case tracking-normal text-foreground outline-none focus:border-glow";

export const smallButton =
  "border border-line px-3 py-2 font-mono text-[13px] uppercase tracking-widest hover:border-glow disabled:opacity-40";

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block font-mono text-xs uppercase tracking-widest text-muted">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex min-h-7 cursor-pointer items-center gap-3 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-7 w-7 shrink-0 accent-[var(--glow)]"
      />
      {label}
    </label>
  );
}

export function SubmitRow({
  busy,
  disabled,
  error,
  label = "Submit proof",
}: {
  busy: boolean;
  disabled?: boolean;
  error: string | null;
  label?: string;
}) {
  return (
    <div className="space-y-3 border-t border-line pt-4">
      {error ? (
        <p role="alert" className="border border-danger p-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy || disabled}
        className="w-full border border-glow px-4 py-3 font-mono text-sm uppercase tracking-widest text-glow hover:bg-glow/10 disabled:opacity-40"
      >
        {busy ? "Saving..." : label}
      </button>
    </div>
  );
}

/** Empty string means "not entered", so a number field never turns into 0. */
export function num(v: string): number | undefined {
  const t = v.trim();
  if (t === "") return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

export type SubmitFn = (proof: unknown) => Promise<string | null>;
