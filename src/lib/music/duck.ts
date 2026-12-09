/**
 * "Ducking": while the voice speaks, the music turns down so the voice can be heard, then comes back up.
 * The voice calls setDucked(true) when a line starts and setDucked(false) when it ends. The music player listens.
 */
export const DUCK_LEVEL = 0.25;
let ducked = false;
const listeners = new Set<(on: boolean) => void>();
export const isDucked = (): boolean => ducked;
export function setDucked(on: boolean): void {
  if (on === ducked) return;
  ducked = on;
  listeners.forEach((l) => l(on));
}
export function onDuck(l: (on: boolean) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
/** For tests. */
export const resetDuckForTests = (): void => {
  ducked = false;
  listeners.clear();
};
