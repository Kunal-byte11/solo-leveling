// @vitest-environment node
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_TRACKS, MAX_TRACK_BYTES, addTracks, getBlob, isMusicFile, listTracks, removeTrack } from "./library";

const file = (name: string, bytes = 1000, type = "audio/mpeg") => new File([new Uint8Array(bytes).fill(7)], name, { type });
beforeEach(async () => {
  for (const t of await listTracks()) await removeTrack(t.id);
});

describe("the music library on the device", () => {
  it("starts empty", async () => {
    expect(await listTracks()).toEqual([]);
  });
  it("adds a file, with a clean name, and keeps its sound", async () => {
    const r = await addTracks([file("NEFFEX - Fight Back [Official Video] No.37.mp3", 4321)]);
    expect(r.skipped).toEqual([]);
    expect(r.added).toHaveLength(1);
    expect(r.added[0]).toMatchObject({ name: "NEFFEX - Fight Back", size: 4321 });
    const [t] = await listTracks();
    expect(t.id).toBe(r.added[0].id);
    expect("blob" in t).toBe(false); // listing never carries the audio itself
    const blob = await getBlob(t.id);
    expect(blob?.size).toBe(4321);
  });
  it("keeps tracks between visits (every call opens the storage afresh), oldest first", async () => {
    await addTracks([file("b.mp3")]);
    await new Promise((r) => setTimeout(r, 5));
    await addTracks([file("a.mp3")]);
    expect((await listTracks()).map((t) => t.name)).toEqual(["b", "a"]);
  });
  it("adds several at once, and reports each one it skips with the reason", async () => {
    const r = await addTracks([file("ok.mp3"), file("notes.txt", 50, "text/plain"), file("empty.mp3", 0), file("ok2.m4a", 10, "audio/mp4")]);
    expect(r.added.map((t) => t.name)).toEqual(["ok", "ok2"]);
    expect(r.skipped).toEqual([
      { name: "notes.txt", why: "That is not an audio file." },
      { name: "empty.mp3", why: "That file is empty." },
    ]);
  });
  it("takes videos with sound (mp4, webm) and files the browser gave no type for", async () => {
    expect(isMusicFile({ name: "a.mp4", type: "video/mp4" })).toBe(true);
    expect(isMusicFile({ name: "a.webm", type: "video/webm" })).toBe(true);
    expect(isMusicFile({ name: "a.flac", type: "" })).toBe(true);
    expect(isMusicFile({ name: "a.mkv", type: "" })).toBe(true);
    expect(isMusicFile({ name: "a.exe", type: "application/octet-stream" })).toBe(false);
    expect(isMusicFile({ name: "photo.png", type: "image/png" })).toBe(false);
    expect(isMusicFile({ name: "a.txt", type: "" })).toBe(false);
  });
  it("does not add the same file twice", async () => {
    await addTracks([file("Song.mp3", 500)]);
    const again = await addTracks([file("Song.mp3", 500)]);
    expect(again.added).toEqual([]);
    expect(again.skipped).toEqual([{ name: "Song.mp3", why: "Already added." }]);
    expect(await listTracks()).toHaveLength(1);
    // the same name with a different size is a different recording
    expect((await addTracks([file("Song.mp3", 501)])).added).toHaveLength(1);
    // and the same file twice in one go
    const both = await addTracks([file("Twice.mp3", 9), file("Twice.mp3", 9)]);
    expect(both.added).toHaveLength(1);
  });
  it("refuses a file over 120 MB", async () => {
    const big = { name: "huge.mp3", type: "audio/mpeg", size: MAX_TRACK_BYTES + 1 } as File;
    const r = await addTracks([big]);
    expect(r.added).toEqual([]);
    expect(r.skipped[0].why).toBe("That file is over 120 MB.");
  });
  it("holds up to 60 tracks", async () => {
    await addTracks(Array.from({ length: MAX_TRACKS }, (_, i) => file(`t${i}.mp3`, 10 + i)));
    const r = await addTracks([file("one-more.mp3", 7)]);
    expect(r.added).toEqual([]);
    expect(r.skipped[0].why).toMatch(/up to 60 tracks/);
  });
  it("removes a track and its sound", async () => {
    const { added } = await addTracks([file("a.mp3"), file("b.mp3", 2000)]);
    await removeTrack(added[0].id);
    expect((await listTracks()).map((t) => t.name)).toEqual(["b"]);
    expect(await getBlob(added[0].id)).toBeNull();
  });
  it("answers null for a track that is not there, and removing it is harmless", async () => {
    expect(await getBlob("nope")).toBeNull();
    await expect(removeTrack("nope")).resolves.toBeUndefined();
  });
});
