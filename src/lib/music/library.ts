import { trackName } from "./name";

/**
 * Your music, kept in this browser's own storage (IndexedDB), on this device only. Nothing is uploaded: not to the server, not to
 * Supabase, not to GitHub. You add the files yourself, so there is no copy of them on any public site.
 */
export type Track = { id: string; name: string; type: string; size: number; addedAt: number };
type Stored = Track & { blob: Blob };

export const MAX_TRACK_BYTES = 120 * 1024 * 1024;
export const MAX_TRACKS = 60;
const ACCEPTED = /^(audio\/|video\/(mp4|webm|x-matroska))/;
const ACCEPTED_NAME = /\.(mp3|m4a|aac|wav|ogg|opus|flac|mp4|webm|mkv)$/i;
const DB_NAME = "solo-music";
const STORE = "tracks";

export type AddResult = { added: Track[]; skipped: { name: string; why: string }[] };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("This browser cannot keep music on the device."));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open the music storage."));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error("Could not use the music storage."));
      tx.onabort = () => reject(tx.error ?? new Error("The music storage was full or was cancelled."));
    });
  } finally {
    db.close();
  }
}

const meta = ({ id, name, type, size, addedAt }: Stored): Track => ({ id, name, type, size, addedAt });

/** Every track, oldest first, without the audio itself. */
export async function listTracks(): Promise<Track[]> {
  const all = await run<Stored[]>("readonly", (s) => s.getAll());
  return all.map(meta).sort((a, b) => a.addedAt - b.addedAt || a.name.localeCompare(b.name));
}

/** The audio of one track, or null if it was removed. */
export async function getBlob(id: string): Promise<Blob | null> {
  const found = await run<Stored | undefined>("readonly", (s) => s.get(id));
  return found?.blob ?? null;
}

export async function removeTrack(id: string): Promise<void> {
  await run("readwrite", (s) => s.delete(id));
}

/** Whether a file looks like music or a video with sound. */
export const isMusicFile = (f: Pick<File, "name" | "type">): boolean => ACCEPTED.test(f.type) || (f.type === "" && ACCEPTED_NAME.test(f.name));

/** Adds the files. A file that is not audio, is too big, or is already there is skipped, and the reason is given. */
export async function addTracks(files: readonly File[]): Promise<AddResult> {
  const have = await listTracks();
  const result: AddResult = { added: [], skipped: [] };
  const seen = new Set(have.map((t) => `${t.name}|${t.size}`));
  let count = have.length;
  for (const file of files) {
    const name = trackName(file.name);
    if (!isMusicFile(file)) result.skipped.push({ name: file.name, why: "That is not an audio file." });
    else if (file.size === 0) result.skipped.push({ name: file.name, why: "That file is empty." });
    else if (file.size > MAX_TRACK_BYTES) result.skipped.push({ name: file.name, why: "That file is over 120 MB." });
    else if (seen.has(`${name}|${file.size}`)) result.skipped.push({ name: file.name, why: "Already added." });
    else if (count >= MAX_TRACKS) result.skipped.push({ name: file.name, why: `The library holds up to ${MAX_TRACKS} tracks.` });
    else {
      const track: Stored = { id: crypto.randomUUID(), name, type: file.type || "audio/mpeg", size: file.size, addedAt: Date.now(), blob: file };
      await run("readwrite", (s) => s.put(track));
      seen.add(`${name}|${file.size}`);
      count++;
      result.added.push(meta(track));
    }
  }
  return result;
}
