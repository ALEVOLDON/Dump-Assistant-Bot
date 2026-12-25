# Dump Assistant Bot

[English](README.md) · [Русская версия](README.ru.md) · [Website](https://alevoldon.github.io/Dump-Assistant-Bot/)

![Version](https://img.shields.io/badge/v0.10.1-18181b?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-22+-18181b?style=flat-square&logo=node.js&logoColor=white)
![Telegram](https://img.shields.io/badge/Telegram-Bot-18181b?style=flat-square&logo=telegram&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-Helium%20%2F%20Flash%20Lite-18181b?style=flat-square)

Open-source Telegram assistant for channels and discussion groups. It caches channel posts, replies in thread context, summarizes links and videos (YouTube, X/Twitter), publishes Telegraph longreads and Gemini TTS audio versions, and ships with a scoped Mini App admin panel.

Configured for Google Gemini by default (`gemini-3.5-flash-lite` for fast chat replies, `gemini-helium` with configurable `thinkingLevel` for posts and articles). OpenAI-compatible APIs and local Ollama remain supported alternatives.

## Video Overview

[![Watch Dump Assistant Bot Video Overview](assets/presentation_poster.jpg)](https://alevoldon.github.io/Dump-Assistant-Bot/#demo)

> **65-second overview** (Gemini 3.8 Flash TTS voiceover + RU/EN subtitles under the player): [Watch on the website](https://alevoldon.github.io/Dump-Assistant-Bot/#demo)

## Features

- **Separate models per task:** `gemini-3.5-flash-lite` handles high-volume discussion replies at temperature `0.4`; `gemini-helium` (`GEMINI_POST_MODEL`, optional `GEMINI_POST_THINKING_LEVEL`) writes posts, link summaries, and longreads at temperature `0.7`.
- **Links & video analysis:** Reads web articles, YouTube videos (`fileData`), and X/Twitter posts with embedded video/images and quoted tweets (`inlineData`). Includes automatic retry on empty media responses and a layout normalizer for collapsed JSON newlines.
- **Anti-slop prompts:** Removes canned `TL;DR` headers, press-release clichés, and fabricated stats. Keeps Telegram captions concise with clear line breaks and clean Markdown.
- **Interactive preview & scheduled queue (`/queue`):** Link posts and `/article` longreads open in DM preview with **Publish / Queue / Rewrite / Author note / Cancel**. Queued posts publish automatically on configured slots (`QUEUE_SLOTS`, `QUEUE_TIMEZONE`).
- **Telegraph longreads (`/article`) & Habr/VC.ru export:** Formats drafts into Instant View articles with output validation, auto-retry, `thought`-part filtering, and one-click clean Markdown export.
- **Audio post versions (`/postaudio` & `/tts`):** Gemini 3.8 Flash TTS (`gemini-3.8-flash-tts`) with native RIFF/WAVE → MP3 encoding via `ffmpeg` (WAV fallback) attached as a silent audio player under the channel post.
- **AI cover generation:** 16:9 widescreen covers via **Gemini Nano Banana 3** (`gemini-nano-banana-3`) with Pollinations FLUX fallback, filtering out text artifacts.
- **Rich formatting (Bot API 10.2+):** Markdown → HTML (`marked`) with tables, lists, expandable blockquotes (`<blockquote expandable>`), code blocks, and LaTeX math (`tg-math`), plus automatic fallback to standard messages.
- **Context & anti-spam:** Caches channel posts and thread history, replies only to mentions, questions, and useful prompts, and supports private ephemeral replies in groups (`/ephemeral`).
- **Scoped Mini App admin panel:** Monochrome Telegram WebApp hidden from guests and scoped to `OWNER_USER_IDS`. Manage chat model, post model, thinking level, limits, token usage, and drafts.
- **Security:** `timingSafeEqual` WebApp HMAC verification, IPv4/IPv6 SSRF and DNS rebinding protection, decompression limits, atomic `state.json` writes, `x-goog-api-key` header auth, and shell-free async media deploys.
- **Owner commands:** `/article`, `/post`, `/postaudio`, `/tts`, `/postlink`, `/queue`, `/ephemeral`, `/status`, `/usage`, `/on`, `/off`, `/chatid`.
- **Flexible providers:** Works with Gemini, any OpenAI-compatible API (OpenAI, xAI, OpenRouter), or local Ollama.

## Quick Start

### 1. Installation

Requires Node.js 22+.

```bash
npm install
```

### 2. Configure `.env`

Create a local configuration file:

```bash
cp .env.example .env
```

Fill in the required fields:

```env
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
BOT_USERNAME=your_bot_username
ALLOWED_CHAT_IDS=-1001234567890
ALLOW_ALL_CHATS=false
OWNER_USER_IDS=123456789
CHANNEL_CHAT_ID=-1001234567890
CHANNEL_USERNAME=your_channel_username
WEBAPP_URL=https://your-domain.ngrok-free.app/app

LLM_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
```

Where:

- `TELEGRAM_BOT_TOKEN` - Token from [@BotFather](https://t.me/BotFather).
- `BOT_USERNAME` - Bot username without the `@`.
- `ALLOWED_CHAT_IDS` - Comma-separated list of allowed group or channel IDs.
- `ALLOW_ALL_CHATS` - Open mode for all chats. Disabled by default.
- `OWNER_USER_IDS` - Comma-separated list of Telegram IDs of bot owners.
- `CHANNEL_CHAT_ID` - Channel ID for publishing posts via `/post` (starts with `-100`).
- `CHANNEL_USERNAME` - Channel username without `@` used in onboarding links and post signatures (optional).
- `WEBAPP_URL` - Public HTTPS URL of the Mini App admin panel (scopes menu button exclusively to owners).
- `LLM_PROVIDER` - One of: `gemini`, `openai`, `ollama`.

### 3. Telegram Setup

1. In [@BotFather](https://t.me/BotFather), open `Bot Settings` -> `Group Privacy` and disable privacy mode.
2. Add the bot to your channel's discussion group.
3. Grant the bot permissions to read and send messages.
4. Start the bot:

```bash
npm start
```

### 4. Web App Admin Panel & Scoped UI

The bot includes an Express web server hosting a Telegram Mini App admin panel for adjusting AI settings (including dedicated `GEMINI_POST_MODEL` and `thinking level`), checking token usage, and publishing posts in the "Composer" tab.

![Admin Panel](assets/admin_panel_en.jpg)

#### Interface Protection & Scoped Menu Button:
* **Guests never see the admin UI**: on startup, the bot invokes `setChatMenuButton` to reset the default menu button for all regular visitors.
* **Owners receive the Web App button**: the bot scopes the Telegram `web_app` menu button exclusively to IDs in `OWNER_USER_IDS` whenever `WEBAPP_URL` is configured.
* **Quick Access on `/start`**: sending `/start` as an owner returns an inline "🛠 Панель управления" button to open the Mini App in one tap.

#### One-Click Launch on Windows:
Run the [start.example.bat](start.example.bat) file in the root directory. It automatically opens separate command prompts and runs:
1. The local bot server (`npm start` on port `3001` or as specified in `PORT`).
2. An `ngrok` tunnel mapping your dev domain.

#### Manual Launch & Tunnel Configuration:
1. Install [ngrok](https://ngrok.com) and add your authtoken:
   ```bash
   ngrok config add-authtoken <YOUR_TOKEN>
   ```
2. Start the bot:
   ```bash
   npm start
   ```
3. Open a tunnel for the bot's port (default: `3001`):
   ```bash
   ngrok http --url=your-domain.ngrok-free.app 3001
   ```
4. Set the resulting URL in `.env`:
   ```env
   WEBAPP_URL=https://your-domain.ngrok-free.app/app
   ```
   The bot will automatically scope the menu button to owners on startup.

> [!TIP]
> To access the admin panel directly via a regular web browser without Telegram authentication (only when `NODE_ENV !== "production"` — blocked in Docker/production builds), add the following to your `.env`:
> ```env
> BYPASS_INIT_DATA_AUTH=true
> ```

### 5. Private DM Onboarding (Guests vs Owners)

* **For Guests (Visitors / Subscribers):**
  - Sending `/start` presents an interactive greeting with 4 action buttons:
    - `ℹ️ Что умеет бот` — Explains comment answering, link summarization, and admin relay.
    - `📢 Открыть канал` — Direct link to the channel.
    - `❓ Задать вопрос` — Clarifies that AI Q&A occurs in channel post comments.
    - `✍️ Написать админу` — Activates message relay to the channel owner.
  - **No Owner Spam**: tapping info buttons and repeated `/start` commands generate zero notifications for the owner.
  - **Admin Contact (Relay)**: when tapping "Написать админу", the visitor's next message is forwarded to the owner. The owner can reply directly using Telegram's native Reply feature.
  - **Owner Audit for Free Text**: spontaneous visitor DMs receive a polite guidance prompt with channel buttons, and a compact audit message (`[Audit DM]`) is dispatched to the owner with rate-limiting (60s cooldown). The owner can reply to the audit message to contact the visitor.

* **BotFather Suggestions:**
  - **About:** Official AI assistant for @dump_dump. Post discussion answers, link summaries, and creator feedback.
  - **Description:** Hi! I am the AI assistant for @dump_dump. I answer questions in comment discussions, summarize links, and forward feedback to the channel author. Open the channel or tap /start!

## LLM Providers

### Gemini (Recommended)

```env
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta
LLM_TIMEOUT_MS=30000
```

Fast, requires no local hardware or GPU, supports Structured Outputs natively.

### OpenAI or Compatible API (Grok, OpenRouter, etc.)

```env
LLM_PROVIDER=openai
OPENAI_API_KEY=your_api_key
OPENAI_MODEL=gpt-4o-mini  # Alternatives: gpt-4o, o3-mini, grok-3-mini, grok-3, deepseek/deepseek-r1:free
OPENAI_BASE_URL=https://api.openai.com/v1
LLM_TIMEOUT_MS=30000
```

Supports any OpenAI `/chat/completions` compatible API endpoints:
- **OpenAI:** `gpt-4o-mini` (fast), `gpt-4o` (flagship), `o3-mini` (reasoning).
- **xAI Grok:** `grok-3-mini`, `grok-3` (set `OPENAI_BASE_URL=https://api.x.ai/v1`).
- **OpenRouter:** `deepseek/deepseek-r1:free`, `meta-llama/llama-3.3-70b-instruct:free` (set `OPENAI_BASE_URL=https://openrouter.ai/api/v1`).

### Local / Legacy Ollama

Local mode preserved for users requiring total privacy or offline LLM execution.

```bash
ollama pull qwen2.5:3b-instruct
```

```env
LLM_PROVIDER=ollama
OLLAMA_MODEL=qwen2.5:3b-instruct  # Alternatives: llama3.2:3b, deepseek-r1:1.5b
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_NUM_CTX=4096
OLLAMA_NUM_PREDICT=200
LLM_TIMEOUT_MS=120000
```

Ensures maximum privacy and works offline on your own machine.

## Migration from Ollama to Cloud

1. In `.env`, change `LLM_PROVIDER=ollama` to `LLM_PROVIDER=gemini`.
2. Add your `GEMINI_API_KEY`.
3. Set `GEMINI_MODEL=gemini-3.5-flash-lite`.
4. Reduce `LLM_TIMEOUT_MS` to `30000` (from `120000`).
5. Restart the bot.

Ollama environment variables can be left in `.env`: they are ignored unless `LLM_PROVIDER` is set to `ollama`.

## Commands

- `/article <text>` - Generate a Telegraph longread with Instant View, brand Nano Banana 3 cover, Habr/VC.ru export, and interactive DM preview before publishing.
- `/articleraw <text>` - Publish directly to Telegraph without LLM reformatting or preview.
- `/post <text>` - Publish markdown post to channel (sent via DM to the bot, supports Markdown and attaching one image).
- `/postaudio <text>` / `/postaudioraw <text>` - Publish post (with optional image) and attach a silent MP3 audio version via Gemini TTS. Supports `[voice:Charon]` override.
- `/tts <text>` - Preview Gemini TTS narration privately in DM without publishing to the channel.
- `/postlink <url>` - Analyze link (including YouTube & X/Twitter video/media) and open an interactive DM preview with Publish / Queue / Rewrite / Add note buttons. Also works by sending a bare link without the command.
- `/queue` / `/queue clear` - Inspect, publish early, delete, or clear scheduled posts in the publication queue.
- `/ephemeral <on/off>` - Enable or disable private (ephemeral) replies in groups. Shows current status if called without arguments.
- `/chatid` - Show ID of the current chat and thread.
- `/status` - Show active mode, model, and database stats.
- `/usage` - Show detailed token and request usage statistics.
- `/on` - Enable automatic replies.
- `/off` - Disable automatic replies.

Commands are restricted to user IDs defined in `OWNER_USER_IDS`.

## Behavior Settings

The core system prompt is located in `prompts/assistant.md`. You can adjust tone, style, and rules there without editing code.

Additional environment variables:

- `CHANNEL_ABOUT` - Brief description of the channel for context.
- `AUTO_REPLY_ENABLED` - Automatically enable replies on startup.
- `MAX_REPLY_CHARS` - Maximum length of the generated reply.
- `THREAD_COOLDOWN_MS` - Cooling period between replies in the same thread.
- `RECENT_MESSAGES_LIMIT` - Number of previous messages loaded for context.
- `URL_FETCH_TIMEOUT_MS` - Timeout for web scraping.
- `WEBSITE_REPO_PATH` - Path to Vercel website folder (e.g., `portfolio-clone`).
- `MEDIA_PUBLIC_BASE_URL` - Public URL for uploaded media (e.g., `https://alevoldon.com/media`).
- `MEDIA_AUTO_DEPLOY` - Automatically commit and push media to Git (`true`/`false`).
- `GEMINI_POST_MODEL` - Dedicated Gemini model for channel posts, link summaries, and articles (default: `gemini-helium`).
- `GEMINI_POST_THINKING_LEVEL` - Optional thinking level for Gemini post and article generation (`minimal`, `low`, `medium`, `high`, `xhigh`).
- `GEMINI_IMAGE_MODEL` - Gemini image model for AI covers (default: `gemini-nano-banana-3`).
- `GEMINI_TTS_MODEL` - Gemini TTS model for `/postaudio` and `/tts` (default: `gemini-3.8-flash-tts`).
- `GEMINI_TTS_VOICE` - Prebuilt voice name: `Orus` (default), `Charon`, `Puck`, `Fenrir`, `Kore`, `Aoede`, `Zephyr`.
- `LINK_POST_PREVIEW` / `ARTICLE_PREVIEW` - Require interactive DM confirmation before publishing link posts / `/article` (default: `true`).
- `QUEUE_SLOTS` / `QUEUE_TIMEZONE` - Scheduled posting slots (default: `10:30,15:00,19:30`, `Europe/Moscow`).
- `APPEND_CHANNEL_SIGNATURE` - Automatically append `📢 @channel` footer to posts and articles (default: `true`).
- `LOG_LEVEL` - Logging level: `error`, `warn`, `info`, `debug`.

## Verification

Run lint check and tests:

```bash
npm run check
npm test
```

For the website landing page:

```bash
cd website
npm run build
```

## Deployment

### Docker

```bash
cp .env.example .env
# fill in .env

docker compose up -d --build
```

The `data/` folder is mounted as a volume to persist state and post caches between restarts.

### Running on VPS

```bash
npm ci --omit=dev
npm start
```

Use `pm2`, `systemd`, or similar tool for background daemon management. The bot saves state in `data/state.json` on exit.

### CI/CD

The repository includes GitHub Actions (`.github/workflows/ci.yml`): syntax checks, unit tests, and landing page build verification.
