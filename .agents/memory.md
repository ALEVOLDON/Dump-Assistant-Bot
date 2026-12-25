# Project Memory — Dump Assistant Bot

Durable technical context for AI agents working in this repository. Keep this file factual, concise, and up to date when architecture or invariants change.

## Runtime & Module System

- **Node.js**: `>=22` (native `fetch`, `AbortSignal.timeout`, `node:test`, `node:assert/strict`, `structuredClone`).
- **Backend (`src/`, `test/`, `scripts/`)**: CommonJS (`"type": "commonjs"` in root `package.json`).
- **Frontend (`website/`)**: ES Modules (`"type": "module"` in `website/package.json`), Vite 8 (`import.meta.dirname` in `vite.config.js`), Tailwind CSS 3, Lucide icons.
- **Container (`Dockerfile`)**: Multi-stage `node:22-alpine` build installing `ffmpeg` (for Gemini TTS MP3 encoding) and `git` (for optional media auto-deploy), running as non-root `node` user with `/api/health` healthcheck.

## Default Model Roles

- **Chat & discussion replies**: `GEMINI_MODEL` (default `gemini-3.5-flash-lite`, temperature `0.4`).
- **Channel posts, link summaries & Telegraph articles**: `GEMINI_POST_MODEL` (default `gemini-helium`, optional `GEMINI_POST_THINKING_LEVEL`, temperature `0.7`).
- **AI covers (16:9)**: `GEMINI_IMAGE_MODEL` (default `gemini-nano-banana-3`, fallback Pollinations FLUX).
- **Audio post versions (`/postaudio`, `/tts`)**: `GEMINI_TTS_MODEL` (default `gemini-3.8-flash-tts`, voice `Orus`, RIFF/WAVE or PCM → MP3 via `ffmpeg`, WAV fallback).
- **Alternatives**: OpenAI-compatible APIs (OpenAI, xAI Grok, OpenRouter with `org/model` namespaced IDs) and local Ollama (`num_predict` automatically raised to `>=2048` when `noSuffix: true`).

## Critical Architectural Invariants

1. **Test isolation for `config.js`**: `src/core/config.js` calls `validateConfig()` at require-time and exits unless `process.env.NODE_ENV === "test"`. Always set `process.env.NODE_ENV = "test"` before requiring modules that import `config.js`.
2. **Media hosting only for Rich Messages**: In `publishToChannel()`, `needsRich` (`hasTable || hasLatex`) is computed *before* website media hosting/git deploy. Plain posts send Telegram `file_id` / `ogImage` natively without committing to `WEBSITE_REPO_PATH`.
3. **Concurrency locks**:
   - `pendingDrafts` and `pendingArticleDrafts` set `draft.inProgress = true` synchronously before any `await` to block double-click duplicate publishing.
   - `queue.js` exports `acquireQueueItemLock` / `releaseQueueItemLock` shared between `processDueQueueItems` and the `queue:pub` callback.
4. **Isolated `Marked` parsers**: `src/services/rich.js` uses separate `richMarked` and `standardMarked` instances (`new Marked(...)`) — never reintroduce shared mutable renderer flags.
5. **Gemini prompt separation**: `createGeminiDecision` sends system instructions in `systemInstruction` and user content + media in `contents[0].parts`.
6. **SSRF & DNS rebinding**: `src/services/fetcher.js` validates URLs, resolves all DNS records, rejects domains returning any private IPv4/IPv6 (including mapped/SIIT/IPv4-compatible/ULA/link-local/site-local), pins lookup to verified IPs, prioritizes IPv4 with fallback across safe IPs, caps redirects/bytes/decompression, and rejects corrupted compressed streams.
7. **Telegram WebApp auth**: `src/middleware/auth.js` verifies `WebAppData` HMAC with `crypto.timingSafeEqual`, checks `auth_date` age (`<= 24h`, not > 5min in future), requires `OWNER_USER_IDS` membership, and blocks `BYPASS_INIT_DATA_AUTH` in `NODE_ENV=production`.
8. **No personal defaults in open-source code**: `CHANNEL_USERNAME` defaults to `""` (never hardcode personal usernames like `dump_dump` in `src/`).
9. **Relay & service IDs**: Never store Telegram anonymous/channel service IDs (`1087968824`, `136817688`) in `state.relayTargets`.

## Known Constraints & Non-Goals

- `fetcher.js` only extracts `text/*` responses (plus YouTube oEmbed/watch page and fxtwitter/vxtwitter APIs); PDFs are not parsed.
- `pendingDrafts`, `pendingArticleDrafts`, `pendingNoteByUser`, and `articleExportCache` live in RAM (bounded to 100 entries + 24h TTL) and reset on restart.
- `data/` (`state.json`, `posts.json`, `queue.json`) and `.env` contain runtime state/secrets and must never be committed or overwritten carelessly.
