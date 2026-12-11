<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Cloud & Google Drive Sync Rules

1. **GitHub is the primary source of truth** for source code. Never commit `node_modules/`, `.venv/`, `.next/`, `dist/`, or `.env` / `.env.local` secret files.
2. **Auto-sync to GitHub & Google Drive after every coding task:**
   - Stage, commit, and push your changes to the current GitHub branch (`git add -A && git commit -m "..." && git push`).
   - Every push automatically triggers `.github/workflows/sync-to-gdrive.yml`, which mirrors the updated project files into `MyDrive/Antigravity_Live_Projects/<repo-name>/` via `rclone`.
   - If `git push` is unavailable in the current environment and the `gdrive` CLI is authenticated, package a clean source `.zip` (excluding `node_modules/`, `.venv/`, `.next/`, `.git/`, and `.env*` secrets) and upload it to Google Drive.
