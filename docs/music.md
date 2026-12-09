# Music

Your own songs, played inside the app. They live in your browser on the device (IndexedDB, database `solo-music`).
Nothing is uploaded: not to the server, Supabase, Vercel or GitHub.

## Add songs
1. Open Settings, Music (`/settings/music`), tap **Add files**, pick audio (MP3, M4A, WAV, FLAC, OGG) or MP4/WebM videos with sound.
2. Do this on each device. A phone has its own library. If the browser clears site storage, add the files again.
3. Limits: 120 MB per file, 60 tracks.

## Make small MP3s from videos (optional, laptop only)
Put the videos in `music/` and run `node scripts/prepare-music.mjs` (needs ffmpeg). MP3s are written to `music-audio/`.
`--force` redoes all, `--dry-run` only lists. Both folders are in `.gitignore`.

## Where it plays
- A floating bar above the menu on every screen once a track is loaded.
- Inline in the gym workout and in wait-it-out (when you have music).
- Lock-screen and headphone buttons through the Media Session API, where the phone supports it.
- Volume, shuffle and repeat are remembered. While the voice speaks the music drops to 25%, then comes back.

## Copyright
The songs are kept out of git and the site on purpose (`/music/`, `/music-audio/`, `/audition/` are ignored, and a test fails
if any audio other than `public/audio/voice/` is tracked).

## Later option
Sync across devices with a private Supabase Storage bucket. It needs a new migration (0009) that you run yourself.
