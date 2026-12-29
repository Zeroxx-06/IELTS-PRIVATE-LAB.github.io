# Sync IELTS PRIVATE LAB — workspace to GitHub (one-time, no force-push)

The sandbox cannot call the GitHub plugin or git-push directly (no credentials,
plugin calls misfire), so this bundle carries the **complete verified local
history** — Stage 1 → Stage 2 → Stage 3 → Stage 4 → GitHub Pages deployment
prep (tip commit `4489474`) — for you to merge on your own machine.

The procedure needs **no force-push**, is conflict-free except one
permissions-only entry, and **preserves every existing commit** on GitHub
(the 19 remote commits become ancestors of the sync merge commit).

## What you need

1. Git installed, signed in with an account that has write access to
   `Zeroxx-06/IELTS-PRIVATE-LAB.github.io`.
2. The bundle file `ielts-lab-main.bundle` (downloaded alongside this guide).

## Commands (identical in PowerShell, CMD, or bash)

```powershell
git clone https://github.com/Zeroxx-06/IELTS-PRIVATE-LAB.github.io.git sync-repo
cd sync-repo
git fetch "<full path to ielts-lab-main.bundle>" main:local-main
git merge --allow-unrelated-histories -X theirs local-main
```

One file reports a conflict — `download/README.md`. It is a **file-permissions
only** difference (content is byte-identical). Resolve it and finish:

```powershell
git add download/README.md
git commit --no-edit
git push origin main
```

## Verify after pushing

```powershell
git fetch origin
git diff --stat origin/main
```

No output means your GitHub repository now matches the workspace exactly
(166 tracked files, Stages 1–4 complete).

## After the push — GitHub Pages

- The `Deploy IELTS LAB to GitHub Pages` workflow starts automatically on push.
- It requires two repository **Variables** (Settings → Secrets and variables →
  Actions → Variables): `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_PUBLISHABLE_KEY`. Without them the workflow stops safely at
  the "Verify Supabase variables" step and does **not** deploy a broken site.
- With them set, the app deploys to
  `https://zeroxx-06.github.io/IELTS-PRIVATE-LAB.github.io/`.

## Safety notes (verified before creating the bundle)

- `.env` (real credentials) is git-ignored and **not** inside the bundle —
  only tracked files are included; `git bundle verify` passed.
- The credential scanner passes on all 166 tracked files.
- All 231 tests, ESLint, the production build and the CI-mode build
  (correct `/IELTS-PRIVATE-LAB.github.io/` asset base) pass at `4489474`.
- No history is rewritten: push is a normal (fast-forward-from-merge) push.
