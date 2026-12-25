---
description: Security, concurrency, and data-integrity invariants for Dump Assistant Bot
---

# Security & Invariants Rules

1. **Never touch real secrets or live state files casually**
   - Never commit, log, or paste secrets from `.env`.
   - Redact `config.telegramBotToken` from any error message originating from Telegram file URLs.
   - Always use `x-goog-api-key` headers for Gemini API requests (never pass API keys in URL query strings).
   - Always `encodeURIComponent()` model names interpolated into Gemini endpoint URLs.

2. **Model & API input validation**
   - Validate all fields in `POST /api/settings` atomically before mutating `config` or `state`.
   - Reject `..` in all model identifiers. Allow `/` only for non-Gemini providers (OpenRouter/Ollama namespaced models).
   - Keep `preAuthLimiter` mounted **before** `authMiddleware` on `/api`.
   - Enforce Telegram's 4096-character limit on standard non-rich posts in `/api/publish` and `/post`.

3. **SSRF & Network Safety**
   - All untrusted URL fetching must go through `src/services/fetcher.js` (`fetchUrlMetadata`, `fetchUrlContent`, `downloadSafeBinary`).
   - Do not bypass `isSafeUrl` / `resolveSafeAddresses` or swallow decompression errors.
   - Respect `process.env.SOCKS_PROXY` for Telegram API and Telegram file downloads (`mediaStorage.js`).

4. **HTML, Markdown & Telegraph Safety**
   - Escape all untrusted user/metadata strings inserted into Telegram HTML messages (`escapeHtml`).
   - Keep HTML entities escaped inside `<tg-math>` / `<tg-math-block>`.
   - Reject non-`http(s)` / `mailto:` / relative `href`/`src` attributes in `telegraph.js` and `website/src/app.js`.

5. **Concurrency & Persistence**
   - Persist `state.json`, `posts.json`, and `queue.json` only via atomic temp-file + `renameSync`.
   - Any Telegram inline callback that publishes or mutates external state must acquire a synchronous in-flight lock (`draft.inProgress` or `acquireQueueItemLock`) before its first `await` and release it in `finally`.
