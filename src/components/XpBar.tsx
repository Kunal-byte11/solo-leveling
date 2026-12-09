const SEGMENTS = 10;

export function XpBar({ xp, xpToNext }: { xp: number; xpToNext: number }) {
  const filled = Math.min(SEGMENTS, Math.floor((xp / xpToNext) * SEGMENTS));
  return (
    <div
      role="progressbar"
      aria-label="Experience"
      aria-valuemin={0}
      aria-valuemax={xpToNext}
      aria-valuenow={xp}
      className="flex gap-[3px]"
    >
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span
          key={i}
          className={`h-[14px] flex-1 ${i < filled ? "bg-glow shadow-[0_0_6px_var(--glow-soft)]" : "bg-line"}`}
        />
      ))}
    </div>
  );
}
