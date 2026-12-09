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
          data-filled={i < filled}
          // An empty block is an outline in the border colour, so the whole bar is easy to see before it fills.
          className={`h-[14px] flex-1 border ${i < filled ? "border-glow bg-glow" : "border-border"}`}
        />
      ))}
    </div>
  );
}
