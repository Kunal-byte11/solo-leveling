export function GateBanner({ allDone, rest = false }: { allDone: boolean; rest?: boolean }) {
  const open = allDone || rest;
  const text = rest
    ? "Rest day. No penalty today. Quests are optional."
    : allDone
      ? "Gate open. All quests complete."
      : "Gate closed. Quests incomplete. Do not open social media.";
  return (
    <div
      role="status"
      data-open={open}
      className={`flex items-center gap-3 border px-4 py-3 font-mono text-xs uppercase tracking-widest ${
        open ? "border-glow bg-glow/10 text-glow" : "border-danger bg-danger/10 text-danger"
      }`}
    >
      <span aria-hidden className={`inline-block h-2 w-2 ${open ? "bg-glow" : "bg-danger"}`} />
      {text}
    </div>
  );
}
