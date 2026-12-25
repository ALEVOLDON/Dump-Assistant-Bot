# Dump Assistant Bot — Agent Guide

Open-source Telegram channel & discussion assistant built on Node.js 22+ (`grammy`, `express@5`, `marked@18`) with a Vite 8 + Tailwind CSS landing page & Telegram Mini App admin panel in `website/`.

## Essential Commands

```bash
npm run check       # Syntax check all JS files in src/, test/, and .agents/hooks/
npm test            # Run all unit & regression tests (node --test test/*.test.js)
npm run build-site  # Build website/dist (landing page + Mini App admin panel)
npm start           # Run the bot and Express server (PORT=3001)
```

Always run `npm run check` and `npm test` after backend changes, and `npm run build-site` after any `website/` change.

## Architecture Overview

- `src/index.js` — Entry point, state restoration, command/menu scoping, early HTTP server start, graceful shutdown, queue scheduler.
- `src/core/` — `config.js` (env parsing + validation), `logger.js`, `server.js` (Express 5 + error handling + static `website/dist`), `state.js` (atomic debounced `data/state.json`).
- `src/middleware/auth.js` — Telegram WebApp `initData` HMAC-SHA256 verification (`crypto.timingSafeEqual`, 24h TTL, future `auth_date` guard, owner check).
- `src/routes/api.js` — Admin Mini App REST API (`/api/status`, `/api/settings`, `/api/reformat-post`, `/api/generate-post`, `/api/publish`) with pre-auth IP rate limiting + per-user limiters.
- `src/llm/` — Provider clients (`providers.js` for Gemini `systemInstruction`, OpenAI/OpenRouter fallback, Ollama), `llm.js`, and `parseDecision.js`.
- `src/handlers/` — `commands.js`, `messages.js` (DM relay, link detection, discussion captions & text), `onboarding.js` (guest menus & owner dashboard).
- `src/services/` — `publishing.js` (posts, link posts, Telegraph articles, previews, callbacks, TTS commands), `queue.js` (scheduled slots + in-flight locks), `fetcher.js` (SSRF-safe HTTP/DNS + YouTube/X metadata), `rich.js` (isolated `Marked` instances for Rich/Standard Telegram HTML), `telegraph.js`, `imageGenerator.js`, `tts.js` (Gemini TTS + `ffmpeg` MP3), `mediaStorage.js` (`SOCKS_PROXY`-aware Telegram download), `siteDeploy.js`, `posts.js`, `reply.js`, `autoComment.js`.
- `website/` — ESM Vite 8 project (`index.html` landing page + `app.html` Mini App admin UI).

## Agent Customizations in This Repo

- **Project Memory**: `.agents/memory.md` — durable decisions, model roles, invariants, and known pitfalls.
- **Scoped Rules**: `.agents/rules/security-and-invariants.md`, `.agents/rules/code-style-and-testing.md`.
- **Skills**: `.agents/skills/` (`verify-project`, `telegram-publishing-flow`, `security-audit-checklist`, `release-bot`).
- **Lifecycle Hooks**: `.agents/hooks.json` (`session-context`, `protect-secrets`, `syntax-guard`).
