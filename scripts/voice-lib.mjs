// The parts of the voice script that do not touch the network or the disk, so they can be tested.
import { createHash } from "node:crypto";

export const GNANI_URL = "https://api.vachana.ai/api/v1/tts/inference";
export const SARVAM_URL = "https://api.sarvam.ai/text-to-speech";
export const PROVIDERS = ["gnani", "sarvam"];

/** The request for Gnani (Timbre). The key goes in a header, never in the body or the URL. */
export function gnaniRequest(config, text, apiKey) {
  const c = config.gnani;
  return {
    url: GNANI_URL,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key-ID": apiKey },
      body: JSON.stringify({
        text,
        voice: c.voice,
        model: c.model,
        language: c.language,
        ...(c.speed && c.speed !== 1 ? { speed: c.speed } : {}),
        audio_config: c.audio_config,
      }),
    },
  };
}

/** The request for Sarvam (Bulbul). */
export function sarvamRequest(config, text, apiKey) {
  const c = config.sarvam;
  return {
    url: SARVAM_URL,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
      body: JSON.stringify({
        text,
        language_code: c.language_code,
        speaker: c.speaker,
        model: c.model,
        output_audio_codec: c.output_audio_codec,
        speech_sample_rate: c.speech_sample_rate,
        ...(c.pace !== undefined ? { pace: c.pace } : {}),
        ...(c.pitch !== undefined ? { pitch: c.pitch } : {}),
        ...(c.loudness !== undefined ? { loudness: c.loudness } : {}),
      }),
    },
  };
}

export const buildRequest = (provider, config, text, apiKey) => (provider === "gnani" ? gnaniRequest : sarvamRequest)(config, text, apiKey);

/** The voice name, for the manifest. */
export const voiceOf = (provider, config) => (provider === "gnani" ? config.gnani.voice : config.sarvam.speaker);

/** Changes whenever the wording, the voice settings or the deepening change, so only those lines are made again. */
export function fingerprint(provider, config, text) {
  return createHash("sha256").update(JSON.stringify([provider, config[provider], config.deepen ?? null, text])).digest("hex").slice(0, 16);
}

/** True for MP3 data: an ID3 tag, or an MPEG frame sync. */
export function looksLikeMp3(bytes) {
  if (!bytes || bytes.length < 4) return false;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return true;
  return bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
}

/** Gnani answers with the audio itself. Sarvam answers with JSON holding base64 audio. Both come back as bytes. */
export function audioFromResponse(provider, body) {
  if (provider === "gnani") return Buffer.from(body);
  const json = JSON.parse(Buffer.from(body).toString("utf8"));
  const first = json?.audios?.[0];
  if (typeof first !== "string" || first.length === 0) throw new Error("The response had no audio");
  return Buffer.from(first, "base64");
}

/** Which providers to try, in order. "auto" tries Gnani first, then Sarvam, using whichever keys exist. */
export function providerOrder(choice, keys) {
  const wanted = choice === "auto" ? PROVIDERS : [choice];
  return wanted.filter((p) => keys[p]);
}

/**
 * What to do for each line: make it, or skip it because its file is there and was made with the same wording and the same
 * voice settings. `have` maps a line id to { provider, fingerprint } from the manifest. `exists(id)` says whether the file is there.
 */
export function plan(lines, have, exists, { force = false, only = null, config }) {
  return lines
    .filter((l) => !only || only.includes(l.id))
    .map((l) => {
      const h = have[l.id];
      const done = !force && exists(l.id) && Boolean(h) && PROVIDERS.includes(h.provider) && h.fingerprint === fingerprint(h.provider, config, l.text);
      return { id: l.id, text: l.text, action: done ? "skip" : "make" };
    });
}

/** Hides a key if it ever ends up in a message. */
export function redact(message, secrets) {
  let out = String(message);
  for (const s of secrets) if (s && s.length >= 6) out = out.split(s).join("[hidden]");
  return out;
}

/** The names of the keys that are set, never their values. */
export function keysFrom(env) {
  return { gnani: env.GNANI_API_KEY || "", sarvam: env.SARVAM_API_KEY || "" };
}

/**
 * The ffmpeg arguments that make a voice deeper and weightier, like a heavy anime narrator: the pitch comes down (a ratio below 1;
 * 0.84 is about three semitones) with the speed kept, the low end is lifted, the level is evened out, a short echo gives it
 * room, and the loudness is the same for every line. Returns null when `deepen` is off.
 */
export function deepenArgs(deepen, input, output) {
  if (!deepen || deepen.enabled === false) return null;
  // A short echo: each delay (in milliseconds) gets a quieter repeat than the one before.
  const delays = deepen.echo_ms ?? [];
  const echo = delays.length ? `,aecho=0.8:0.55:${delays.join("|")}:${delays.map((_, i) => (i === 0 ? 0.22 : 0.12)).join("|")}` : "";
  const filter = [
    `rubberband=pitch=${deepen.pitch}:tempo=1:formant=shifted`,
    `bass=g=${deepen.bass_db}:f=${deepen.bass_hz}:w=0.6`,
    `acompressor=threshold=-20dB:ratio=3:attack=5:release=80:makeup=2`,
  ].join(",") + echo + `,loudnorm=I=${deepen.loudness_lufs}:TP=-1.5:LRA=7`;
  return ["-y", "-hide_banner", "-loglevel", "error", "-i", input, "-af", filter, "-ac", "1", "-ar", String(deepen.sample_rate), "-c:a", "libmp3lame", "-b:a", deepen.bitrate, output];
}
