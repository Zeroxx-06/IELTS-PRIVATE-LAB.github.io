# STAGE 5 SUPABASE SETUP — listening module

Everything that CAN be automated is already inside the migration. This page
lists exactly what remains manual, with menu paths. A beginner-friendly
step-by-step version with success criteria lives in
STAGE-5-MANUAL-SETUP.md.

## Applied automatically by the migration
`supabase/migrations/20261230120000_stage5_listening_module.sql` creates:
- the 8 listening tables (+ indexes, CHECKs, triggers),
- all RLS policies and column grants,
- the SECURITY DEFINER RPCs (start / submit / review / validate / status),
- the private `listening-audio` storage bucket (50 MiB, MP3/M4A/PNG/JPEG/
  WebP/SVG allow-list) and its storage policies.

## Manual steps

### 1. Apply the migration (REQUIRED)
```
npx.cmd supabase db push
```
Success: `supabase migration list` shows
`20261230120000_stage5_listening_module` as applied, and
`supabase db diff` reports no drift.

### 2. Nothing else is strictly required
The bucket, policies and RPCs are created by the migration. If the bucket
already exists in your project, the migration updates its limits in place.

### 3. (OPTIONAL) Band conversion table
Without it, results show the raw score and "band unavailable" — by design.
To enable bands for 40-mark tests, run SQL in the Supabase Dashboard
(SQL Editor → New query, paste, RUN) **as the owner**:

```sql
-- ONE example version. Verify the mapping before relying on it —
-- no conversion here is official.
INSERT INTO public.listening_band_conversions
  (table_version, raw_min, raw_max, band)
VALUES
  (1, 39, 40, 9.0),
  (1, 37, 38, 8.5),
  (1, 35, 36, 8.0),
  (1, 32, 34, 7.5),
  (1, 30, 31, 7.0),
  (1, 26, 29, 6.5),
  (1, 23, 25, 6.0),
  (1, 18, 22, 5.5),
  (1, 16, 17, 5.0),
  (1, 13, 15, 4.5),
  (1, 10, 12, 4.0),
  (1, 8,  9,  3.5),
  (1, 6,  7,  3.0),
  (1, 4,  5,  2.5),
  (1, 0,  3,  2.0);
```

The table is sealed: no client can read it directly; the scoring RPC uses the
highest `table_version` and stores which version produced each band.
To change the mapping later, insert a NEW version (do not edit old rows —
historical results keep their original version reference).

### 4. (OPTIONAL) pgTAP / local verification
See STAGE-5-TESTING.md §2 for the embedded-PostgreSQL behavioral suite.

## Common errors

| Symptom | Cause | Fix |
| --- | --- | --- |
| "The listening tables or functions are missing…" | Migration not applied | Step 1 |
| "new row violates row-level security policy" on `listening_tests` | Signed in as a student, or allowlist status ≠ active | Check `allowed_users` (status/role) |
| Audio upload fails with `invalid mime type` | File is not MP3/M4A/PNG/JPEG/WebP/SVG, or > 50 MiB | Convert/compress the file |
| Publish blocked with `part_audio_missing` | A part has no audio | Upload audio in the builder |
| Publish blocked with `numbering_gap` | Question numbers do not start at 1 or leave gaps | Fix `Next number` fields in the builder |
| Band never shows | No conversion table configured | Step 3 (optional) |
