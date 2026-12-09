"use client";
import { useEffect, useState } from "react";
import { PIN_LENGTH, PIN_MAX_TRIES, PIN_PAUSE_SECONDS } from "@/lib/journal/config";
import { hashPin, isValidPin, verifyPin } from "@/lib/journal/pin";
import type { PinRecord } from "@/lib/journal/schema";
import { inputClass, smallButton } from "../proof/ui";

const pinInput = (props: { id: string; label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) => (
  <label className="block" htmlFor={props.id}>
    <span className="mb-1 block font-mono text-xs uppercase tracking-widest text-muted">{props.label}</span>
    <input
      id={props.id}
      type="password"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      maxLength={PIN_LENGTH.max}
      autoFocus={props.autoFocus}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value.replace(/\D/g, ""))}
      className={`${inputClass} tracking-[0.5em]`}
    />
  </label>
);
const pinRule = `${PIN_LENGTH.min} to ${PIN_LENGTH.max} digits`;

/** Asks for the PIN. After a few wrong tries in a row, entry pauses for a minute. */
export function PinLock({ record, onUnlock, onForgot }: { record: PinRecord; onUnlock: () => void; onForgot: () => void }) {
  const [pin, setPin] = useState("");
  const [wrong, setWrong] = useState(0);
  const [pausedUntil, setPausedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const paused = pausedUntil > now;
  useEffect(() => {
    if (!paused) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [paused]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (paused || busy) return;
    const entered = pin;
    setPin(""); // cleared at once, so anything typed while it is being checked is not wiped afterwards
    setBusy(true);
    const ok = await verifyPin(entered, record);
    setBusy(false);
    if (ok) return onUnlock();
    const tries = wrong + 1;
    if (tries >= PIN_MAX_TRIES) {
      setWrong(0);
      const t = Date.now();
      setNow(t);
      setPausedUntil(t + PIN_PAUSE_SECONDS * 1000);
    } else setWrong(tries);
  }
  return (
    <form onSubmit={submit} aria-busy={busy} className="system-panel max-w-sm space-y-4 p-4" aria-label="Enter PIN">
      {pinInput({ id: "journal-pin", label: "PIN", value: pin, onChange: setPin, autoFocus: true })}
      {paused ? (
        <p role="alert" className="text-sm text-danger">
          Too many tries. Wait {Math.ceil((pausedUntil - now) / 1000)} seconds.
        </p>
      ) : wrong > 0 ? (
        <p role="alert" className="text-sm text-danger">
          That PIN is not right.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={smallButton} disabled={paused || busy || !isValidPin(pin)}>
          Open
        </button>
        <button type="button" className="font-mono text-xs uppercase tracking-wider text-muted underline hover:text-glow" onClick={onForgot}>
          Forgot PIN
        </button>
      </div>
    </form>
  );
}

/** Choose a PIN (twice). `onDone(null)` means the user skipped. */
export function PinSetup({ onDone, onSkip, submitLabel = "Save PIN" }: { onDone: (r: PinRecord) => Promise<void>; onSkip?: () => void; submitLabel?: string }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidPin(a)) return setError(`Use ${pinRule}.`);
    if (a !== b) return setError("The two PINs do not match.");
    setBusy(true);
    setError(null);
    try {
      await onDone(await hashPin(a));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-3" aria-label="Set a PIN">
      <p className="text-sm text-muted">
        A PIN keeps this page closed if someone else picks up your phone. Use {pinRule}. It is a screen lock, not encryption: your account password is what protects the data.
      </p>
      {pinInput({ id: "journal-new-pin", label: "New PIN", value: a, onChange: setA })}
      {pinInput({ id: "journal-new-pin-again", label: "New PIN again", value: b, onChange: setB })}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={smallButton} disabled={busy}>
          {submitLabel}
        </button>
        {onSkip ? (
          <button type="button" className={smallButton} onClick={onSkip}>
            Not now
          </button>
        ) : null}
      </div>
    </form>
  );
}

/** Asks for the current PIN, then runs `onConfirmed`. */
export function PinConfirm({ record, label, onConfirmed, onCancel }: { record: PinRecord; label: string; onConfirmed: () => Promise<void>; onCancel: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const entered = pin;
    setPin("");
    setBusy(true);
    setError(null);
    if (!(await verifyPin(entered, record))) {
      setBusy(false);
      return setError("That PIN is not right.");
    }
    try {
      await onConfirmed();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-3" aria-label={label}>
      {pinInput({ id: "journal-current-pin", label: "Current PIN", value: pin, onChange: setPin, autoFocus: true })}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex gap-3">
        <button type="submit" className={smallButton} disabled={busy || !isValidPin(pin)}>
          {label}
        </button>
        <button type="button" className={smallButton} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Forgot the PIN: the account password proves it is you, then the PIN is removed. Entries are kept. */
export function ForgotPin({ confirmPassword, onReset, onCancel }: { confirmPassword: (p: string) => Promise<boolean>; onReset: () => Promise<void>; onCancel: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (!(await confirmPassword(password))) return setError("That is not your account password.");
      await onReset();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="system-panel max-w-sm space-y-3 p-4" aria-label="Reset PIN">
      <p className="text-sm text-muted">Enter your account password to remove the PIN. Your entries are kept. You can set a new PIN afterwards.</p>
      <label className="block">
        <span className="mb-1 block font-mono text-xs uppercase tracking-widest text-muted">Account password</span>
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex gap-3">
        <button type="submit" className={smallButton} disabled={busy || password.length === 0}>
          Remove PIN
        </button>
        <button type="button" className={smallButton} onClick={onCancel}>
          Back
        </button>
      </div>
    </form>
  );
}
