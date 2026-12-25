---
name: security-audit-checklist
description: >-
  Project-specific security audit checklist for Dump Assistant Bot covering Telegram WebApp HMAC auth,
  Express API hardening, IPv4/IPv6 SSRF protection, prompt injection boundaries, proxy handling,
  and secret hygiene. Use when auditing the repository or reviewing security-sensitive changes.
---

# Security Audit Checklist

Inspect each surface systematically and report findings with exact file paths and line numbers.

## 1. WebApp Auth & Express API (`src/middleware/auth.js`, `src/core/server.js`, `src/routes/api.js`)
- Verify `BYPASS_INIT_DATA_AUTH` is strictly ignored when `NODE_ENV === "production"`.
- Verify `WebAppData` HMAC uses `crypto.timingSafeEqual`, checks `auth_date` (24h max age, no future timestamps > 5min), and verifies `OWNER_USER_IDS`.
- Verify `preAuthLimiter` runs before `authMiddleware`, `trust proxy` is enabled, `x-powered-by` is disabled, security headers are set, and malformed JSON returns JSON 400 (no stack traces).
- Verify `MODEL_NAME` validation rejects `..` everywhere and `/` for Gemini.

## 2. SSRF & External Fetching (`src/services/fetcher.js`, `src/services/mediaStorage.js`)
- Verify private IPv4 and IPv6 ranges (loopback, ULA, link-local, site-local, IPv4-mapped, SIIT, IPv4-compatible, NAT64, 6to4) are blocked in both URL parsing and DNS resolution.
- Verify DNS rebinding protection pins socket `lookup` to verified IPs and checks every redirect hop.
- Verify response byte limits, decompression `maxOutputLength`, and decompression error propagation (no raw binary fallback).
- Verify `sanitizeExtension` allowlist blocks executable/script/SVG/HTML extensions.
- Verify `SOCKS_PROXY` applies to Telegram file downloads and bot token is redacted from errors.

## 3. LLM & Prompt Injection (`src/llm/providers.js`, `prompts/assistant.md`)
- Verify Gemini uses `x-goog-api-key` header, `encodeURIComponent(model)`, and native `systemInstruction`.
- Verify untrusted text is delimited (`<user_message>`, `<link_content>`, `<draft_to_format>`).

## 4. Infrastructure & Frontend (`Dockerfile`, `website/`)
- Verify Docker runs as non-root (`USER node`), has `ffmpeg`, excludes `.env` and `data/` via `.dockerignore`.
- Verify `website/src/app.js` escapes HTML before markdown rendering and blocks `javascript:` URLs.

## Verification

Run:
```bash
npm audit --omit=dev
npm audit --prefix website
node --test test/auth.test.js test/fetcher.test.js test/mediaStorage.test.js test/auditFixes.test.js test/auditFixesV2.test.js
```
