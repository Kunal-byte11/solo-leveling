# Supabase setup

## 1. Run the migrations (in order)

Open **SQL Editor** in the Supabase dashboard and run each file in `supabase/migrations/`
in numeric order: `0001`, `0002`, `0003`. Each file is a complete script.

Then run the two checks in `supabase/checks/`:

- `rls_enabled.sql` must return **0 rows**.
- `policies.sql` must show 4 policies per table (2 for `profiles`).

To rebuild from scratch: Database > Tables, delete the public tables, then re-run 0001 to 0003.

## 2. Create your account, then close signups

1. Authentication > Users > **Add user** > create your account (tick *Auto Confirm User*).
2. Authentication > Sign In / Providers > **Email**: keep email enabled.
3. Authentication > Sign In / Providers (or Settings): turn **off "Allow new users to sign up"**.

After that nobody else can register. Do this before sharing the deployed URL.

## 3. Test users for the RLS test

Add two more users the same way (for example `test-a@example.com` and `test-b@example.com`,
with throwaway passwords, *Auto Confirm User* on). The test signs in as each and checks that
neither can read or write the other's rows.

## 4. Environment variables

Local: `.env.local` (git-ignored). Production: Vercel > Project > Settings > Environment Variables.
See `.env.example` for the exact names. The service_role key is never needed.

## 5. Placeholder proof from Task 3

Before Task 4, tapping a quest submitted placeholder proof. If you tapped quests on your real
account, run `supabase/maintenance/remove_placeholder_proof.sql` (step 1 only looks, step 2 deletes).
Since Task 4 the app rejects that placeholder text, so it cannot happen again.

## 6. Roadmaps

`src/data/roadmaps/*.json` are generated from `../AI-engineer-tracker` in the tutor's order:
`node scripts/convert-roadmaps.mjs`. The tracker folder is only read, never changed.

## 7. Migration 0005 (watched marks and penalties)

Run `supabase/migrations/0005_watch_marks_and_penalties.sql` in the SQL Editor after 0001 to 0004. It adds:

- the `watch_marks` table (RLS on, four policies, no access for signed-out users),
- a `last_checked_day` column on `players`,
- a unique index so a day can be charged a penalty only once.

Then run both files in `supabase/checks/` again: `rls_enabled.sql` must still return 0 rows, and `policies.sql`
must now also list `watch_marks` with 4 policies. Finally run `npm run test:live`. Six extra tests that were
skipped before will run. Until you run the migration, the app still works. It shows a notice, charges no penalties
and cannot save watched marks.

The first time the app opens after the migration it charges nothing for the past. It starts checking from yesterday.

## 8. Video chapters and topics

`src/data/roadmaps/video-meta.json` holds titles, lengths and chapters read from YouTube
(`node scripts/fetch-video-meta.mjs`). `scripts/ai-playlist-plan.mjs` says which chapters teach which roadmap topic.
Chapters are matched to topics by their TITLE only. Nobody has watched the videos to confirm the content.
`node scripts/convert-roadmaps.mjs` rebuilds `ai.json` and `docs/ai-playlist.md`, and fails if a pattern matches nothing.

## 9. Migration 0006 (XP event detail)

Run `supabase/migrations/0006_xp_event_detail.sql`. It adds a `detail` column to `xp_events`. When a workout is
finished, the number of personal records and the volume bonus are saved there with the XP. XP is worked out once, at that
moment, and is never recalculated from history. It is safe to run twice. Without it the app still works and the XP is
still saved, but the record count is not.

## 10. Gym routine and exercise data

- The routine is stored in the existing `routines` table (migration 0002). No new table is needed. One routine per user.
- `src/data/gym/` holds the exercise catalogue, built by `node scripts/build-gym-catalogue.mjs` from the MIT-licensed
  `hasaneyldrm/exercises-dataset` at one pinned commit. Only text is used. No images or animations.
  The licence text is shown in the app under Settings, Credits, and in `src/data/gym/THIRD_PARTY.md`.
- Nothing from openGym's own catalogue is used, because its descriptions are under the AGPL.
- Four exercises are shown under the names lifters use (the dataset names differ). The dataset name stays searchable.
  See `DISPLAY_NAMES` in `src/lib/gym/catalogue.ts`.

## 11. Checking the database without Supabase

`npm test` includes `src/lib/db/migrations.test.ts`. It applies every migration to a throwaway local Postgres and checks
row-level security, the penalty rule, watched marks and XP detail. `npm run test:live` runs the same ideas against your real project.
## 12. Migrations 0007 and 0008 (DSA results)
Run these two files in the SQL Editor, in this order:
1. `supabase/migrations/0007_dsa_progress.sql` creates the `dsa_progress` table (results, the one-skip-per-day rule and
   the 7-day redo queue) with row-level security.
2. `supabase/migrations/0008_dsa_holiday.sql` adds the "Redid it from memory" result, a `slot` column (new, redo, memory
   or bonus), and the shorter 5-minute minimum for "Saw the solution" and "Redid it from memory" (10 minutes for the rest).
Both are safe to run twice, and 0008 keeps every row written under 0007. Until both are applied, the app shows a notice on
the DSA quest and keeps the result buttons disabled. Then run `npm run test:live`.
## 13. Holiday DSA settings
`src/lib/dsa/config.ts` holds the numbers: `DSA_DAILY_NEW` (2), `DSA_DAILY_REDO` (2) and `DSA_DAILY_MEMORY` (1).
`DSA_DAILY_RESULTS` is their sum (5) and is the daily quest's target. To go back to 2 problems after the holiday, set
`DSA_DAILY_REDO` and `DSA_DAILY_MEMORY` to 0. No migration is needed. A quest already created today keeps the title and
target it was created with, so the change shows from the next day (the quest completes at the new number either way).
## 14. Journal (no migration needed)
The Journal page (Settings, then Journal) uses the `clean_streak` and `relapse_log` tables from migration 0002, with the row-level
security from 0003. Its settings, including the salted PIN hash, live in the existing `clean_streak.data` jsonb column, so there is no
0009. The PIN is a screen lock on the page, not encryption: the account password and RLS are what protect the data. A backup file
includes the Journal entries in plain text (never the PIN), so keep it somewhere private.
