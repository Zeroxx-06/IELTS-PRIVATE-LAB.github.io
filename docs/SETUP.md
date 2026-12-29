# IELTS LAB — PRIVATE EDITION · Setup (Windows PowerShell)

This is the complete beginner walkthrough. The coding agent has already created all files, installed dependencies, and run the tests; you only do the account setup, keys, and verification. Perform the steps in order and do not skip ahead.

> **Already past Stage 1?** Stage 2 (database, owner bootstrap, Google
> provider and first sign-in test) has its own walkthrough:
> **[docs/STAGE-2-SUPABASE-SETUP.md](docs/STAGE-2-SUPABASE-SETUP.md)**.
>
> **Stage 3 needs no new setup.** The dashboard, profile and preferences
> pages run on the tables Stage 2 already created — no new migration, no
> new environment variable. Sign in with an approved account and open
> **Preferences** to save your test type, target band and timezone.
> The Stage 3 walkthrough (features, tests, troubleshooting the
> post-login connection issue) lives in
> **[docs/STAGE-3-IMPLEMENTATION.md](docs/STAGE-3-IMPLEMENTATION.md)**.
>
> **Stage 4 adds ONE manual step:** applying the question-bank migration
> (`supabase db push`). Everything else is automatic. The exact PowerShell
> commands, the content walkthrough and the import/export format live in
> **[docs/STAGE-4-QUESTION-BANK.md](docs/STAGE-4-QUESTION-BANK.md)**, §8-§11.

---

## Step 1 — Install Node.js

1. Open https://nodejs.org in your browser and download the Windows installer (.msi) for **Node 24 LTS** (or Node 26 LTS) — both are active LTS versions. Node 20 is no longer supported and must not be used.
2. Run the installer and click Next through every screen with the default options.
3. Open PowerShell and verify:

```powershell
node -v    # expect v24.x or v26.x
npm -v     # expect 11.x or newer
```

## Step 2 — Open the project folder

The project files already exist in your workspace. If you ever need to recreate or re-enter the folder, this sequence is safe to run again at any time — `New-Item -ItemType Directory -Force` creates the folder only if it is missing and changes nothing if it already exists:

```powershell
Set-Location $HOME\Documents
New-Item -ItemType Directory -Force -Path ielts-lab-private
Set-Location ielts-lab-private
```

Open this folder in your AI coding tool when you run a stage prompt.

## Step 3 — Create the free Supabase project

1. Go to https://supabase.com, click "Start your project", and sign up (using your Google account is fine).
2. Click "New project". Name: `ielts-lab-private`.
3. Database Password: click "Generate a password", then COPY it and save it in a private note on your computer. You will not put it in the app, but you may need it later for direct database access.
4. Region: choose the one closest to you, for example Mumbai (ap-south-1) or Singapore (ap-southeast-1).
5. Plan: Free. Click "Create new project" and wait 1-3 minutes while it provisions.

## Step 4 — Copy your two browser-safe values

1. In the Supabase dashboard, open the **Connect** button at the top of the project page, or go to Project Settings (gear icon) → API Keys → "Publishable and secret API keys".
2. Copy the **Project URL** — it looks like `https://YOUR_PROJECT_REF.supabase.co`.
3. Copy the **Publishable key** — it starts with `sb_publishable_`.
   - `sb_publishable_...` is the browser-safe key. It is designed to be used in browser code. It is not your private secret; real protection comes from Row Level Security, which is added in Stage 2.
   - `sb_secret_...` is the PRIVATE secret key. NEVER put it in frontend code, NEVER put it in `.env.local` with a `VITE_` prefix, and NEVER commit it to GitHub. If a secret key is ever pasted into the app or committed by mistake, treat it as compromised and rotate it in the Supabase dashboard.
   - Do NOT copy the legacy "anon public" JWT key (the long key starting with `eyJ`). If you see a legacy `service_role` key listed, ignore it — never copy it into the app either. NEVER commit any key to GitHub.
4. Do NOT configure Google OAuth yet — that belongs to Stage 2.

## Step 5 — Create .env.local in the project folder

Create a file named exactly `.env.local` containing exactly these two lines with your own values pasted in:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY
```

Optional PowerShell helper:

```powershell
New-Item -ItemType File -Path .env.local -Force
notepad .env.local
```

Save and close. `.env.example` (already in the project) carries the same two lines with placeholders instead of your real values — it is the template and must never contain real values. If the app is running, restart it (`Ctrl+C`, then `npm run dev`) so the new values load.

## Step 6 — Run the app

```powershell
npm install
npm run dev
```

Open http://localhost:5173 in your browser. The dev server prints the local address when it starts.

## Step 7 — Visual verification (about 2 minutes)

- The dark IELTS LAB shell appears with the sidebar and the welcome page ("Make every practice session count.").
- Sidebar links navigate; unbuilt modules show honest "Not built yet" pages with the stage number; an unknown URL shows the Not Found page.
- The System status card on the Overview says **Supabase: Connected** (green). If it says **Unreachable**, re-check Step 5 values and make sure the Supabase project is not paused (free-tier projects pause after inactivity — restore from the dashboard). If it says **Unconfigured**, `.env.local` is missing or misspelled.
- Press F12 — the browser console must show no red errors.
- Shrink the window to phone width: the sidebar becomes a hamburger drawer.

## Step 8 — Verify the Git work (the coding agent performs the commit; you only verify)

The coding agent has already made the Stage 1 commit and must have preserved any existing history and remotes. Verify its work in PowerShell:

```powershell
git rev-parse --is-inside-work-tree    # must print: true
git log --oneline -5
git status
git check-ignore .env.local
git ls-files .env.local
```

What each check must show:

- `git rev-parse --is-inside-work-tree` prints `true` — the folder is a Git repository.
- `git log --oneline -5` lists the Stage 1 commit as the most recent one. If the folder was already a Git repository before Stage 1, your pre-existing commits must still appear below it.
- `git status` must NOT list `.env.local` anywhere. It may show your own pre-existing uncommitted changes — those belong to you, must remain untouched, and must not be staged or committed by anyone.
- `git check-ignore .env.local` prints `.env.local` — proof that the file is ignored.
- `git ls-files .env.local` prints NOTHING — proof that the file is not tracked.

If any check fails — especially if `.env.local` is listed by `git status` or printed by `git ls-files` — STOP. Do not push anything to GitHub. Tell the coding agent to fix `.gitignore` and untrack the file before you continue with Step 9.

## Step 9 — Private GitHub repository (needed for deployment in Stage 13)

1. Go to https://github.com, sign in, click "New repository", name it `ielts-lab-private`, select **Private**, do NOT add a README, .gitignore, or license, then click "Create repository".
2. Back in PowerShell:

```powershell
# Only if git remote -v shows no suitable origin yet (a manual owner step; the coding agent never changes remotes):
git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/ielts-lab-private.git
# Only for a freshly initialized repository (skip if the repo already had a branch with history):
git branch -M main
git push -u origin main
```

If the folder already was a Git repository, keep its existing remote (never rename or delete it) and its current branch name, and push that branch instead (`git push -u origin <CURRENT_BRANCH_NAME>`).

3. Open the repository page on GitHub and confirm `.env.local` is NOT in the file list. If it is, do not share the repository and tell the coding agent at the start of Stage 2 to purge it from history.

## Step 10 — Stop here

Do not run any SQL, do not enable any auth provider, do not deploy. When every Stage 1 acceptance criterion passes, request the Stage 2 prompt.

---

## Troubleshooting

**"Supabase: Unreachable" on the Overview page.** Free-tier Supabase projects pause after inactivity — open https://supabase.com/dashboard, select the project, and click "Restore project". Also check your internet connection, then press "Check again" on the card.

**"Unconfigured" or the Setup page appears.** `.env.local` is missing, misspelled, or in the wrong folder. It must sit next to `package.json`, with both variable names spelled exactly as in `.env.example`. Restart the dev server after fixing it.

**The Setup page says the key looks like a secret key (`sb_secret_...`).** You copied the wrong key. Return to Step 4 and copy the **publishable** key (`sb_publishable_...`). If a secret key was ever pasted into the app or committed, treat it as compromised and rotate it in the Supabase dashboard.

**The Setup page says the key looks like a legacy JWT-style key (`eyJ...`).** You copied the legacy "anon public" key. Use the current publishable key (`sb_publishable_...`) instead.

**Port already in use when running `npm run dev`.** Another process holds port 5173. Stop it, or run `npm run dev -- --port 5174` and open the address the server prints.

**`npm install` fails.** Confirm Node 24+ (`node -v`), delete `node_modules` and `package-lock.json`, and run `npm install` again.

---

## Stage 2 and later — Will be added in Stage 2

Database migrations, Row Level Security policies, Google-only sign-in with the approved-email allowlist, and storage configuration are documented in Stage 2. Nothing in this stage touches the database.
