# Dump Assistant Bot

[English](README.md) · [Русская версия](README.ru.md) · [Сайт](https://alevoldon.github.io/Dump-Assistant-Bot/)

![Version](https://img.shields.io/badge/v0.10.2-18181b?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-22+-18181b?style=flat-square&logo=node.js&logoColor=white)
![Telegram](https://img.shields.io/badge/Telegram-Bot-18181b?style=flat-square&logo=telegram&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-Helium%20%2F%20Flash%20Lite-18181b?style=flat-square)

Open-source ассистент для Telegram-каналов и групп обсуждений. Кэширует посты, отвечает в контексте ветки, разбирает ссылки и видео (YouTube, X/Twitter), верстает статьи в Telegraph, делает аудиоверсии через Gemini TTS и включает минималистичную Mini App админку.

По умолчанию настроен на Google Gemini (`gemini-3.5-flash-lite` для быстрых ответов в чате, `gemini-helium` с настраиваемым `thinkingLevel` для постов и статей). OpenAI-совместимые API и локальная Ollama тоже поддерживаются.

## Видеообзор

[![Смотреть видеообзор Dump Assistant Bot](assets/presentation_poster.jpg)](https://alevoldon.github.io/Dump-Assistant-Bot/#demo)

> **Обзор за 65 секунд** (озвучка Gemini 3.8 Flash TTS + синхронизированные RU/EN субтитры под плеером): [Смотреть на сайте](https://alevoldon.github.io/Dump-Assistant-Bot/#demo)

## Возможности

- **Своя модель под каждую задачу:** `gemini-3.5-flash-lite` отвечает в комментариях при `temperature: 0.4`; `gemini-helium` (`GEMINI_POST_MODEL`, опциональный `GEMINI_POST_THINKING_LEVEL`) пишет посты, разборы ссылок и статьи при `temperature: 0.7`.
- **Ссылки и видео:** читает веб-статьи, YouTube-ролики (`fileData`) и посты X/Twitter с вложенным видео/картинками и цитатами (`inlineData`). Есть автоповтор при пустом ответе с медиа и нормализатор вёрстки на случай склеенных переводов строк в JSON.
- **Живые промпты без шаблонов:** убраны навязанные блоки `TL;DR`, канцелярит и выдумывание цифр. Тексты собираются с нормальными отступами и укладываются в лимит подписи Telegram.
- **Предпросмотр и очередь (`/queue`):** посты по ссылкам и статьи `/article` открываются в ЛС с кнопками **«Опубликовать / В очередь / Переписать / Свой коммент / Отмена»**. Очередь выходит по слотам (`QUEUE_SLOTS`, `QUEUE_TIMEZONE`).
- **Статьи Telegraph (`/article`) и экспорт для Habr / VC.ru:** вёрстка лонгридов с Instant View, валидацией ответа, ретраем, фильтрацией `thought`-частей и выгрузкой чистого Markdown в один клик.
- **Аудиоверсии (`/postaudio` и `/tts`):** Gemini 3.8 Flash TTS (`gemini-3.8-flash-tts`) с корректным кодированием RIFF/WAVE → MP3 через `ffmpeg` (WAV fallback) и тихим плеером под постом.
- **AI-обложки:** широкоформатные 16:9 иллюстрации через **Gemini Nano Banana 3** (`gemini-nano-banana-3`) с fallback на Pollinations FLUX, без текстовых артефактов.
- **Rich-форматирование (Bot API 10.2+):** Markdown → HTML (`marked`) с таблицами, списками, сворачиваемыми цитатами (`<blockquote expandable>`), блоками кода и формулами LaTeX (`tg-math`), плюс откат к обычным сообщениям.
- **Контекст и антиспам:** кэширует посты канала и историю веток, отвечает только на вопросы и обращения, поддерживает приватные эфемерные ответы в группах (`/ephemeral`).
- **Mini App админка только для владельцев:** монохромный Telegram WebApp, скрытый от гостей (`OWNER_USER_IDS`). Переключение моделей для чата и постов, `thinking level`, лимиты, статистика токенов и черновики.
- **Безопасность:** проверка подписи WebApp через `crypto.timingSafeEqual`, защита от SSRF (IPv4/IPv6 и DNS rebinding), лимит распаковки, атомарная запись `state.json`, заголовок `x-goog-api-key` и асинхронный деплой без shell-интерполяции.
- **Команды владельца:** `/article`, `/post`, `/postaudio`, `/tts`, `/postlink`, `/queue`, `/ephemeral`, `/status`, `/usage`, `/on`, `/off`, `/chatid`.
- **Гибкие провайдеры:** Gemini, любой OpenAI-совместимый API (OpenAI, xAI, OpenRouter) или локальная Ollama.

## Быстрый старт

### 1. Установка

Нужен Node.js 22+.

```bash
npm install
```

### 2. Настройка `.env`

Создайте локальный конфиг:

```bash
cp .env.example .env
```

Заполните обязательные значения:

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

Где:

- `TELEGRAM_BOT_TOKEN` - токен от [@BotFather](https://t.me/BotFather).
- `BOT_USERNAME` - username бота без `@`.
- `ALLOWED_CHAT_IDS` - ID разрешенных групп или каналов, через запятую.
- `ALLOW_ALL_CHATS` - открытый режим для всех чатов. По умолчанию выключен.
- `OWNER_USER_IDS` - Telegram ID владельцев, через запятую.
- `CHANNEL_CHAT_ID` - ID канала для публикации через `/post` (начинается с `-100`).
- `CHANNEL_USERNAME` - юзернейм канала без `@` для ссылок онбординга и подписи постов (опционально).
- `WEBAPP_URL` - публичный URL Mini App админки (устанавливает кнопку меню только для владельцев).
- `LLM_PROVIDER` - один из `gemini`, `openai`, `ollama`.

### 3. Подключение Telegram

1. В `@BotFather` откройте `Bot Settings` -> `Group Privacy` и выключите privacy mode.
2. Добавьте бота в группу обсуждений канала.
3. Дайте боту права, нужные для чтения сообщений и отправки ответов.
4. Запустите:

```bash
npm start
```

### 4. Панель управления (Admin Panel) и скрытие от гостей

У бота есть веб-панель управления (Telegram Web App / Mini App), которая позволяет настраивать параметры ИИ (включая отдельную модель для постов и `thinking level`), смотреть статистику использования токенов и создавать/публиковать посты во вкладке «Постинг».

![Панель управления](assets/admin_panel_ru.png)

#### Защита интерфейса и персональная кнопка меню:
* **Гости никогда не видят кнопку админки**: при старте бота вызов Telegram API `setChatMenuButton` сбрасывает кнопку по умолчанию для всех обычных пользователей.
* **Владельцы видят кнопку Web App**: бот персонально настраивает кнопку меню Telegram (`web_app`) исключительно для Telegram ID из `OWNER_USER_IDS`, если в `.env` указан `WEBAPP_URL`.
* **Быстрый доступ по `/start`**: в личных сообщениях владельца команда `/start` также присылает inline-кнопку «🛠 Панель управления» для открытия админки в один клик.

#### Быстрый запуск на Windows в один клик:
Запустите файл [start.example.bat](start.example.bat) в корневой папке проекта. Он автоматически откроет консоли и запустит:
1. Локальный веб-сервер бота (`npm start` на порту `3001` или указанном в `PORT` в `.env`).
2. Туннель `ngrok` на ваш выделенный домен (или бесплатный случайный домен).

#### Ручной запуск и настройка туннелирования:
1. Установите [ngrok](https://ngrok.com) и добавьте ваш токен авторизации:
   ```bash
   ngrok config add-authtoken <ВАШ_ТОКЕН>
   ```
2. Запустите бота:
   ```bash
   npm start
   ```
3. Запустите туннель для порта бота (по умолчанию `3001`):
   ```bash
   ngrok http --url=your-domain.ngrok-free.app 3001
   ```
4. Укажите полученную ссылку в `.env`:
   ```env
   WEBAPP_URL=https://your-domain.ngrok-free.app/app
   ```
   При запуске бот сам зарегистрирует кнопку админки персонально для владельцев.

> [!TIP]
> Чтобы войти в админку напрямую через обычный веб-браузер без Telegram-авторизации (работает только при `NODE_ENV !== "production"` — в production/Docker заблокировано), добавьте в ваш файл `.env` параметр:
> ```env
> BYPASS_INIT_DATA_AUTH=true
> ```

### 5. Онбординг в ЛС (Гости vs Владельцы)

* **Для гостей (читателей):**
  - По команде `/start` открывается интерактивное приветствие с кнопками:
    - `ℹ️ Что умеет бот` — объяснение функций (ответы в комментариях, ссылки, связь с админом).
    - `📢 Открыть канал` — прямая ссылка на канал.
    - `❓ Задать вопрос` — инструкция о том, что ИИ отвечает в комментариях под публикациями.
    - `✍️ Написать админу` — активация режима отправки сообщения создателю канала.
  - **Без спама владельцу**: нажатия на инфо-кнопки и повторные `/start` не отправляют никаких уведомлений владельцу.
  - **Связь с автором (Relay)**: если гость нажимает «Написать админу» и пишет сообщение, оно пересылается владельцу. Владелец может ответить гостю простым Telegram Reply на уведомление.
  - **Аудит содержательных сообщений**: если гость пишет свободный текст в ЛС, бот подсказывает перейти в комментарии канала, а владельцу отправляет компактный лог аудита (`[Audit DM]`) с защитой от флуда (cooldown 60 секунд). Владелец может ответить на сообщение аудита через Reply.

* **Рекомендации для BotFather (описание бота):**
  - **About:** Официальный AI-ассистент канала @dump_dump. Разбор публикаций, ответы на вопросы в комментариях и связь с автором.
  - **Description:** Привет! Я AI-ассистент канала @dump_dump. Отвечаю на технические вопросы в обсуждениях к публикациям, делаю выжимки ссылок и передаю вопросы создателю. Откройте канал или нажмите /start!

## Провайдеры LLM

### Gemini, рекомендуемый режим

```env
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta
LLM_TIMEOUT_MS=30000
```

Этот режим подходит для обычного запуска: не требует GPU, быстрее стартует и проще разворачивается на сервере.

### OpenAI или совместимый API (Grok, OpenRouter и др.)

```env
LLM_PROVIDER=openai
OPENAI_API_KEY=your_api_key
OPENAI_MODEL=gpt-4o-mini  # Варианты: gpt-4o, o3-mini, grok-3-mini, grok-3, deepseek/deepseek-r1:free
OPENAI_BASE_URL=https://api.openai.com/v1
LLM_TIMEOUT_MS=30000
```

Поддерживаются любые эндпоинты, совместимые со спецификацией OpenAI `/chat/completions`:
- **OpenAI:** `gpt-4o-mini` (быстрая), `gpt-4o` (флагман), `o3-mini` (рассуждения).
- **xAI Grok:** `grok-3-mini`, `grok-3` (укажите `OPENAI_BASE_URL=https://api.x.ai/v1`).
- **OpenRouter:** `deepseek/deepseek-r1:free`, `meta-llama/llama-3.3-70b-instruct:free` (укажите `OPENAI_BASE_URL=https://openrouter.ai/api/v1`).

### Local / Legacy Ollama

Локальный режим сохранен для тех, кому важны приватность и запуск без внешнего LLM API.

```bash
ollama pull qwen2.5:3b-instruct
```

```env
LLM_PROVIDER=ollama
OLLAMA_MODEL=qwen2.5:3b-instruct  # Альтернативы: llama3.2:3b, deepseek-r1:1.5b
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_NUM_CTX=4096
OLLAMA_NUM_PREDICT=200
LLM_TIMEOUT_MS=120000
```

Для Ollama нужен установленный локальный сервер Ollama. Качество и скорость зависят от модели и железа.

## Миграция с Ollama на облако

1. В `.env` замените `LLM_PROVIDER=ollama` на `LLM_PROVIDER=gemini`.
2. Добавьте `GEMINI_API_KEY`.
3. Установите `GEMINI_MODEL=gemini-3.5-flash-lite`.
4. Уменьшите `LLM_TIMEOUT_MS` до `30000`, если раньше стояло `120000`.
5. Перезапустите бота.

Ollama-переменные можно оставить в `.env`: они не используются, пока `LLM_PROVIDER` не равен `ollama`.

## Команды

- `/article <текст>` - сверстать лонгрид на Telegraph с Instant View, обложкой Nano Banana 3, экспортом для Habr/VC.ru и предпросмотром в ЛС перед публикацией.
- `/articleraw <текст>` - опубликовать статью на Telegraph напрямую без ИИ-редактирования и предпросмотра.
- `/post <текст>` - опубликовать пост в канале (отправляется в ЛС боту, поддерживает Markdown и прикрепление одного фото).
- `/postaudio <текст>` / `/postaudioraw <текст>` - опубликовать пост (с опциональным фото) и прикрепить тихим аудио-плеером озвучку через Gemini TTS. Поддерживается выбор голоса `[voice:Charon]`.
- `/tts <текст>` - протестировать озвучку текста через Gemini TTS в ЛС без публикации в канал.
- `/postlink <url>` - проанализировать ссылку (включая видео YouTube и X/Twitter) и открыть предпросмотр в ЛС с кнопками «Опубликовать / В очередь / Переписать / Свой коммент». Также работает, если просто отправить ссылку без команды.
- `/queue` / `/queue clear` - посмотреть, опубликовать досрочно, удалить посты или очистить очередь отложенных публикаций.
- `/ephemeral <on/off>` - включить или выключить режим приватных (эфемерных) ответов в группах. При вызове без параметров показывает текущий статус.
- `/chatid` - показать ID текущего чата и треда.
- `/status` - показать активный режим, модель и статистику.
- `/usage` - показать счетчики запросов и токенов.
- `/on` - включить автоответы.
- `/off` - выключить автоответы.

Команды выполняются только для пользователей из `OWNER_USER_IDS`.

## Настройка поведения

Основной промпт лежит в `prompts/assistant.md`. Через него можно изменить тон, стиль и правила ответа без правки кода.

Дополнительные параметры:

- `CHANNEL_ABOUT` - краткое описание канала для контекста.
- `AUTO_REPLY_ENABLED` - включение автоответов при старте.
- `MAX_REPLY_CHARS` - максимальная длина ответа.
- `THREAD_COOLDOWN_MS` - пауза между ответами в одном треде.
- `RECENT_MESSAGES_LIMIT` - сколько последних сообщений учитывать.
- `URL_FETCH_TIMEOUT_MS` - таймаут загрузки страниц по ссылкам.
- `WEBSITE_REPO_PATH` - путь к репозиторию сайта на Vercel (например `portfolio-clone`).
- `MEDIA_PUBLIC_BASE_URL` - публичный URL медиа, например `https://alevoldon.com/media`.
- `MEDIA_AUTO_DEPLOY` - автоматически коммитить и пушить новые медиа в репозиторий сайта (`true`/`false`).
- `GEMINI_POST_MODEL` - выделенная модель Gemini для постов, ссылок и статей (по умолчанию `gemini-helium`).
- `GEMINI_POST_THINKING_LEVEL` - опциональный уровень размышлений для генерации постов и статей (`minimal`, `low`, `medium`, `high`, `xhigh`).
- `GEMINI_IMAGE_MODEL` - модель генерации AI-обложек (по умолчанию `gemini-nano-banana-3`).
- `GEMINI_TTS_MODEL` - модель Gemini TTS для `/postaudio` и `/tts` (по умолчанию `gemini-3.8-flash-tts`).
- `GEMINI_TTS_VOICE` - голос озвучки: `Orus` (по умолчанию), `Charon`, `Puck`, `Fenrir`, `Kore`, `Aoede`, `Zephyr`.
- `LINK_POST_PREVIEW` / `ARTICLE_PREVIEW` - включают предпросмотр с подтверждением в ЛС для ссылок и `/article` (по умолчанию `true`).
- `QUEUE_SLOTS` / `QUEUE_TIMEZONE` - слоты отложенного постинга (по умолчанию `10:30,15:00,19:30`, `Europe/Moscow`).
- `APPEND_CHANNEL_SIGNATURE` - автоматически добавлять подпись `📢 @channel` в конец постов и статей (по умолчанию `true`).
- `LOG_LEVEL` - уровень логов: `error`, `warn`, `info`, `debug`.

## Проверка

```bash
npm run check
npm test
```

Для сайта:

```bash
cd website
npm run build
```

## Деплой

### Docker

```bash
cp .env.example .env
# заполните .env

docker compose up -d --build
```

Папка `data/` монтируется как volume — состояние бота и кэш постов сохраняются между перезапусками.

### Без Docker

На VPS с Node.js 22+:

```bash
npm ci --omit=dev
npm start
```

Для фонового запуска используйте `systemd`, `pm2` или аналог. При остановке бот сохраняет `data/state.json`.

### CI

В репозитории настроен GitHub Actions (`.github/workflows/ci.yml`): синтаксическая проверка, unit-тесты и сборка лендинга.
