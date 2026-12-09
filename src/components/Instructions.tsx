"use client";

import { useState } from "react";
import { loadInstructions } from "@/lib/gym/catalogue";

/** Written steps for an exercise, loaded the first time it is opened. */
export function Instructions({ exerciseId }: { exerciseId: string }) {
  const [steps, setSteps] = useState<string[] | null>(null);

  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && steps === null) void loadInstructions(exerciseId).then(setSteps);
      }}
    >
      <summary className="cursor-pointer font-mono text-xs uppercase tracking-wider text-muted hover:text-glow">How to</summary>
      {steps === null ? (
        <p className="mt-2 text-xs text-muted">Loading...</p>
      ) : steps.length === 0 ? (
        <p className="mt-2 text-xs text-muted">No written steps for this exercise.</p>
      ) : (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
          {steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
    </details>
  );
}
