---
name: telegram-publishing-flow
description: >-
  Guide for safely modifying Telegram channel publishing, Rich HTML rendering, Telegraph articles,
  link/video post generation, AI covers, Gemini TTS audio versions, and the scheduled queue.
  Use when editing src/services/publishing.js, rich.js, telegraph.js, queue.js, tts.js, or imageGenerator.js.
---

# Telegram Publishing Flow Runbook

Use this checklist before and after changing any publishing or formatting code.

## Key Flows & Files

- **Standard vs Rich posting**: `src/services/publishing.js` (`publishToChannel`)
  - `needsRich = hasTable || hasLatex` must be evaluated **before** `hostMediaForPost` / `hostWebMediaForPost`.
  - Standard posts must not trigger git commits/Vercel deploys; they send native Telegram `file_id` / `ogImage` / `InputFile`.
  - Standard photo captions must be truncated with `truncateHtmlSafely(html, 1024)`.
  - Standard text messages must respect Telegram's 4096-character limit (long `/post` drafts route to `/article`).
- **Markdown → Telegram HTML**: `src/services/rich.js`
  - Keep `richMarked` and `standardMarked` as separate `new Marked(...)` instances.
  - Preserve `<blockquote expandable>` (`**>` syntax) and escaped entities inside `<tg-math>` / `<tg-math-block>`.
- **Telegraph Instant View**: `src/services/telegraph.js`
  - Verify tag tokenization handles hyphenated tags (`<tg-math>`) and flattens tables without nested `<p><p>`.
  - Only allow safe `href`/`src` schemes (`http://`, `https://`, `mailto:`, `/`, `#`).
- **Interactive Previews & Queue**: `src/services/publishing.js` & `src/services/queue.js`
  - Acquire `draft.inProgress = true` (or `acquireQueueItemLock(id)`) synchronously before the first `await`, and release in `finally`.
  - Wrap error-path `editMessageText` calls with `.catch(() => {})` and clamp error text to `<= 3500` chars.
- **Channel Signature**:
  - Apply `appendChannelSignature(text, config)` consistently (it is idempotent and respects `config.appendChannelSignature` and non-empty `config.channelUsername`).

## Verification

Run targeted tests after edits:
```bash
node --test test/publishing.test.js test/queueAndGrowth.test.js test/telegraph.test.js test/tts.test.js test/expandableBlockquote.test.js test/auditFixesV2.test.js
```
Then run `npm run check` and `npm test`.
