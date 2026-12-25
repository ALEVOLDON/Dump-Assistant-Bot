---
name: release-bot
description: >-
  Release checklist for bumping Dump Assistant Bot versions, rebuilding the website bundle,
  verifying documentation consistency, and running full pre-release validation.
  Use when preparing a new release or version bump.
---

# Release Runbook

## Checklist

1. **Sync version references** when bumping `X.Y.Z`:
   - `package.json` (`"version"`)
   - `website/package.json` (`"version"`)
   - `README.md` and `README.ru.md` (version badge)
   - `website/index.html` and `website/src/main.js` (header version & demo caption, if demo updated)
2. **Sync configuration docs**:
   - Confirm `.env.example`, `src/core/config.js`, `README.md`, and `README.ru.md` agree on default model names and env var descriptions.
3. **Run full verification**:
   ```bash
   npm run check
   npm test
   npm run build-site
   npm audit --omit=dev
   npm audit --prefix website
   ```
4. **Verify Docker configuration**:
   - Confirm `Dockerfile` copies all required runtime folders (`src`, `prompts`, `website/dist`) and installs required system binaries (`ffmpeg`, `git`).
5. **Commit cleanly**:
   - Use Conventional Commits in English (e.g., `chore(release): bump version to v0.10.2`).
   - Confirm `git status -s` is clean before pushing or tagging.
