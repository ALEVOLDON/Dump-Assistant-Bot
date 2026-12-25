---
name: verify-project
description: >-
  Run the full verification suite for Dump Assistant Bot (syntax checks, unit/regression tests,
  dependency security audits, website Vite build, and git hygiene). Use after code or config changes
  or before creating commits and releases.
---

# Verify Project

Run all project checks to confirm code, tests, dependencies, and the website bundle are healthy.

## Steps

1. Run syntax checks across `src/`, `test/`, and `.agents/hooks/`:
   ```bash
   npm run check
   ```
2. Run the full `node:test` suite:
   ```bash
   npm test
   ```
3. If any file in `website/` was modified (or before release), build the website and confirm zero Vite warnings:
   ```bash
   npm run build-site
   ```
4. Check production and website dependencies for vulnerabilities:
   ```bash
   npm audit --omit=dev
   npm audit --prefix website
   ```
5. Inspect git status and diff to verify no secrets (`.env`), runtime data (`data/`), or temporary files are staged:
   ```bash
   git status -s
   ```

## Success Criteria

- `npm run check` exits `0` with all files passing.
- `npm test` exits `0` with `fail 0`.
- `npm run build-site` exits `0` with no Vite config warnings.
- `npm audit` reports `0 vulnerabilities` (or any advisory is explicitly documented).
- Working tree contains only intended changes.
