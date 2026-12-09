"use client";

import { useMemo, useState } from "react";
import { BODY_PARTS, EQUIPMENT, searchExercises, type Exercise } from "@/lib/gym/catalogue";
import { Instructions } from "./Instructions";
import { inputClass } from "./proof/ui";

type Props = {
  /** Called when an exercise is chosen. Leave out to use the list for browsing only. */
  onPick?: (e: Exercise) => void;
  /** Show a "How to" under each result. */
  showSteps?: boolean;
  /** Text for the pick button, for example "Add". */
  pickLabel?: string;
  limit?: number;
};

export function ExercisePicker({ onPick, showSteps = false, pickLabel = "Add", limit = 20 }: Props) {
  const [text, setText] = useState("");
  const [bodyPart, setBodyPart] = useState("");
  const [equipment, setEquipment] = useState("");
  const results = useMemo(
    () => searchExercises({ text, bodyPart: bodyPart || undefined, equipment: equipment || undefined, limit }),
    [text, bodyPart, equipment, limit],
  );

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <input
          className={inputClass}
          placeholder="Search, e.g. bench press"
          aria-label="Search exercises"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <select className={inputClass} aria-label="Body part" value={bodyPart} onChange={(e) => setBodyPart(e.target.value)}>
          <option value="">Any body part</option>
          {BODY_PARTS.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <select className={inputClass} aria-label="Equipment" value={equipment} onChange={(e) => setEquipment(e.target.value)}>
          <option value="">Any equipment</option>
          {EQUIPMENT.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      </div>
      {results.length === 0 ? (
        <p className="text-sm text-muted">No exercise matches that.</p>
      ) : (
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          {results.map((e) => (
            <li key={e.id} className="space-y-2 border border-line px-3 py-2 text-sm" data-exercise={e.id}>
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block capitalize">{e.name}</span>
                  <span className="font-mono text-xs text-muted">
                    {e.target} · {e.equipment}
                  </span>
                </span>
                {onPick ? (
                  <button
                    type="button"
                    onClick={() => onPick(e)}
                    aria-label={`${pickLabel} ${e.name}`}
                    className="shrink-0 border border-line px-2 py-1 font-mono text-xs uppercase hover:border-glow"
                  >
                    {pickLabel}
                  </button>
                ) : null}
              </div>
              {showSteps ? <Instructions exerciseId={e.id} /> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
