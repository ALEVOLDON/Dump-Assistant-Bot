---
description: Code style, module conventions, and testing standards for Dump Assistant Bot
---

# Code Style & Testing Rules

1. **Module Systems**
   - `src/`, `test/`, `scripts/`, and `.agents/hooks/` use **CommonJS** (`require` / `module.exports`).
   - `website/` uses **ES Modules** (`import` / `export`) and Vite 8 (`import.meta.dirname`, never `__dirname`).

2. **Logging**
   - Use `logger` from `src/core/logger.js` in all runtime modules (`src/services/`, `src/handlers/`, `src/llm/`, `src/routes/`, `src/core/state.js`, `src/core/server.js`).
   - Avoid `console.log`/`console.warn`/`console.error` outside `src/core/logger.js` and early startup validation in `src/core/config.js`.
   - Never log raw `req.url` query strings or raw user PII when `anonymizeId` or `req.path` suffices.

3. **Configuration**
   - Empty env strings (`KEY=`) must fall back to defaults (`readNumber` checks `raw.trim() === ""`).
   - Do not hardcode personal channel usernames, domains, or IDs as defaults in `src/`.

4. **Testing & Verification**
   - Place tests in `test/*.test.js` using built-in `node:test` and `node:assert/strict`.
   - Set `process.env.NODE_ENV = "test"` at the top of any test file that transitively imports `src/core/config.js`.
   - Mock `globalThis.fetch` and Telegram `bot.api` cleanly, restoring originals in `finally`.
   - Clean up temporary directories (`fs.mkdtempSync` + `fs.rmSync(..., { recursive: true, force: true })`) in `finally`.
   - After changes, run:
     - `npm run check`
     - `npm test`
     - `npm run build-site` (when `website/` files change)
