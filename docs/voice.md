# Voice (Task 8)

The app says a short motivational line, in a deep, heavy narrator voice, at five moments. There are 4 to 6 lines for each moment, and one
is picked at random each time (never the same line twice in a row). The lines are made once, on your computer, and saved as MP3 files.
The browser only gets the finished files, never a key.

| Moment | Files | Example |
|---|---|---|
| The daily quest popup opens | `daily-1` to `daily-6` | Notification. A new day. A new gate. Rise, and clear it. |
| The level-up screen opens | `levelup-1` to `levelup-4` | Level up. You are stronger than you were yesterday. |
| The rank-up screen opens | `rankup-1` to `rankup-4` | Rank up. You were not born strong. You became strong, one day at a time. |
| The penalty screen opens | `penalty-1` to `penalty-4` | Warning. Penalty quest issued. You fell today. Rise tomorrow, stronger. |
| The wait-it-out timer ends | `timesup-1` to `timesup-4` | Time's up. The urge has passed. You are the one in control. |

The wording, the voice and the deepening are in `src/lib/voice/lines.json`. The files are in `public/audio/voice/` and are kept in git,
so Vercel serves them. The lines are original. They are written in the System's tone and do not quote any anime, show or person.

## How it gets its deep voice
1. The voice service (Gnani Timbre v3.0, voice "Arko", a deep baritone, at speed 0.8) says the line. `<pauses>` marks a dramatic beat.
2. `ffmpeg` then deepens it: the pitch comes down about three semitones with the speed kept (`deepen.pitch` 0.84), the low end is lifted
   (`bass_db`), the level is evened out, a short echo adds room, and every line gets the same loudness (`loudness_lufs`).
`ffmpeg` must be installed on the computer that makes the files. The phone and the website do not need it.

## Choosing or changing the voice
`node --env-file=.env.local scripts/audition-voice.mjs` makes one line in 10 voices into the git-ignored `audition/` folder. Listen,
pick one, then set `gnani.voice` (or switch to Sarvam) in `lines.json`, and run `generate-voice.mjs --force`. Make it deeper with a lower
`deepen.pitch` (0.8 is about four semitones; below 0.75 it starts to sound like a growl).

## Making or changing the lines
1. Put `GNANI_API_KEY` and/or `SARVAM_API_KEY` in `.env.local` (never in Vercel, never `NEXT_PUBLIC_`).
2. `node --env-file=.env.local scripts/generate-voice.mjs --provider gnani`
   - It makes only the lines that are missing or whose wording, voice or deepening changed, so running it again costs nothing.
   - `--force` makes every line again. `--only daily-1,levelup-2` picks lines. `--dry-run` shows the plan and needs no key.
   - `--provider auto` (the default) tries Gnani first and Sarvam if Gnani fails. Use `--provider gnani` to keep one voice for every line.
   - Lines whose id is no longer in `lines.json` are deleted from the folder.
3. Commit `public/audio/voice/`. The tests fail if the files do not match `lines.json`.

## In the app
Settings has a Voice switch. It is off until you turn it on, and "Play a sample" lets you hear one first. Phones play web sound only after
the page has been tapped, so a line that is blocked waits for your next tap (up to 8 seconds). Silent mode can mute it.
