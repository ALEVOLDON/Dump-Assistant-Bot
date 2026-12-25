import './style.css';

const translations = {
  en: {
    nav_features: 'Features',
    nav_admin: 'Admin',
    nav_commands: 'Commands',
    nav_setup: 'Setup',
    nav_github: 'GitHub',
    hero_badge: 'Open-source • Node.js 22+ • Gemini / OpenAI / Ollama',
    hero_title: 'Telegram channel assistant built for real workflows.',
    hero_desc: 'Context-aware replies in discussions, clean link and video summaries with Gemini Helium, Telegraph longreads, Gemini TTS audio posts, and a monochrome Mini App admin panel.',
    hero_cta_start: 'Quick start',
    hero_cta_github: 'View on GitHub',
    hero_docs: 'Read documentation',
    demo_caption: 'Overview v0.10.1 — architecture, models, link/video posts, Mini App, commands & security',
    subtitle_placeholder: 'Subtitles will appear here during playback',
    models_title: 'Right model for each task',
    models_desc: 'High-volume chat replies stay cheap and instant; editorial posts and longreads run on Gemini Helium with configurable thinking level.',
    m1_label: 'Chat & comments',
    m1_desc: 'Fast JSON decisions, cooldowns, noise filtering, and thread-aware replies at temperature 0.4.',
    m2_label: 'Posts & articles',
    m2_desc: 'Optional thinking level (minimal–xhigh), temperature 0.7, layout normalization, and empty-reply retry.',
    m3_label: 'AI covers',
    m3_desc: '16:9 widescreen covers without text artifacts, with Pollinations FLUX fallback.',
    m4_label: 'Audio versions',
    m4_desc: 'Converts posts into spoken scripts, encodes MP3 via ffmpeg, and attaches a silent player.',
    cap_title: 'Built for daily publishing',
    cap_desc: 'Practical tools for running a technical Telegram channel without template spam.',
    c1_title: 'Links & video analysis',
    c1_desc: 'Reads web articles, YouTube videos, and X/Twitter posts with embedded video natively via Gemini.',
    c2_title: 'Clean anti-slop prompts',
    c2_desc: 'No canned TL;DR blocks, no invented numbers, clear line breaks, and concise formatting built for Telegram captions.',
    c3_title: 'Telegraph & Habr/VC export',
    c3_desc: 'Turns drafts into Instant View articles with DM preview, LLM validation, retry, and clean Markdown export.',
    c4_title: 'Scheduled queue',
    c4_desc: 'Queue posts into configurable daily time slots, edit or regenerate drafts in DM before publishing.',
    c5_title: 'Rich HTML & fallback',
    c5_desc: 'Tables, lists, expandable blockquotes, code blocks, and LaTeX math with safe fallback to standard messages.',
    c6_title: 'Hardened security',
    c6_desc: 'Timing-safe WebApp HMAC auth, IPv4/IPv6 SSRF & DNS rebinding protection, atomic state writes, and shell-free deploys.',
    admin_title: 'Scoped Mini App admin panel',
    admin_desc: 'Only visible to OWNER_USER_IDS. Switch chat and post models, tune thinking level, inspect token usage, and publish drafts right inside Telegram.',
    commands_title: 'Commands',
    commands_desc: 'Direct control in Telegram DM for owners; guests only see onboarding and optional admin relay.',
    commands_start_desc: 'Onboarding / Owner panel',
    commands_post_desc: 'Publish markdown post',
    commands_postlink_desc: 'URL / video analysis + preview',
    commands_article_desc: 'Telegraph article + export',
    commands_postaudio_desc: 'Post + Gemini TTS audio',
    commands_tts_desc: 'Voice preview in DM',
    commands_queue_desc: 'Scheduled publishing queue',
    commands_status_desc: 'Active models & health',
    commands_usage_desc: 'Token usage stats',
    commands_toggle_desc: 'Toggle auto-replies',
    commands_ephemeral_desc: 'Private group replies',
    commands_chatid_desc: 'Current chat ID',
    setup_title: 'Quick start',
    setup_desc: 'Requires Node.js 22+ and a Gemini API key (or OpenAI-compatible / Ollama endpoint). Runs cleanly on a VPS, Docker, or a home TV box under Termux and pm2.',
    setup_step1: '1. Install & configure',
    setup_step2: '2. Minimal .env',
    faq_title: 'FAQ',
    faq_q1: 'Can I switch between Gemini, OpenAI, and Ollama?',
    faq_a1: 'Yes. Set LLM_PROVIDER to gemini, openai, or ollama in .env, or switch directly from the Mini App admin panel.',
    faq_q2: 'How is the admin panel hidden from regular users?',
    faq_a2: 'On startup the bot resets the default menu button for all guests and attaches the WebApp button exclusively to IDs in OWNER_USER_IDS. Every API request verifies Telegram initData HMAC using timingSafeEqual.',
    faq_q3: 'How does it protect against SSRF when fetching links?',
    faq_a3: 'The URL fetcher blocks private IPv4/IPv6 ranges (including mapped addresses), caps redirect hops, guards against DNS rebinding, and enforces decompression limits.',
    footer_docs: 'Docs',
    footer_support: 'Issues'
  },
  ru: {
    nav_features: 'Возможности',
    nav_admin: 'Админка',
    nav_commands: 'Команды',
    nav_setup: 'Установка',
    nav_github: 'GitHub',
    hero_badge: 'Open-source • Node.js 22+ • Gemini / OpenAI / Ollama',
    hero_title: 'Ассистент для Telegram-канала без лишнего шума.',
    hero_desc: 'Контекстные ответы в комментариях, разбор ссылок и видео на Gemini Helium, статьи в Telegraph, аудиоверсии Gemini TTS и чистая Mini App админка.',
    hero_cta_start: 'Быстрый старт',
    hero_cta_github: 'Открыть GitHub',
    hero_docs: 'Документация',
    demo_caption: 'Обзор v0.10.1 — архитектура, модели, посты из ссылок и видео, Mini App, команды и безопасность',
    subtitle_placeholder: 'Здесь появятся субтитры во время воспроизведения',
    models_title: 'Своя модель под каждую задачу',
    models_desc: 'Короткие ответы в чате остаются быстрыми и дешёвыми, а посты и статьи пишутся на Gemini Helium с настраиваемым thinking level.',
    m1_label: 'Чат и комментарии',
    m1_desc: 'Быстрые JSON-решения, кулдаун, фильтр шума и ответы в контексте ветки при temperature 0.4.',
    m2_label: 'Посты и статьи',
    m2_desc: 'Настраиваемый thinking level (minimal–xhigh), temperature 0.7, нормализация вёрстки и автоповтор при пустом ответе.',
    m3_label: 'AI-обложки',
    m3_desc: 'Широкоформатные 16:9 обложки без текстовых артефактов, с fallback на Pollinations FLUX.',
    m4_label: 'Аудиоверсии',
    m4_desc: 'Переписывает пост в разговорный скрипт, кодирует MP3 через ffmpeg и прикрепляет тихий плеер.',
    cap_title: 'Для ежедневного ведения канала',
    cap_desc: 'Практичные инструменты для технического Telegram-канала без шаблонных ИИ-блоков.',
    c1_title: 'Ссылки и видео',
    c1_desc: 'Читает веб-статьи, YouTube-видео и посты X/Twitter с вложенным видео напрямую через Gemini.',
    c2_title: 'Живые промпты',
    c2_desc: 'Без шаблонных TL;DR и выдуманных цифр, с нормальными переносами строк и лимитами под подпись в Telegram.',
    c3_title: 'Telegraph и экспорт',
    c3_desc: 'Собирает статьи в Instant View с предпросмотром в ЛС, валидацией, ретраем и экспортом в Markdown.',
    c4_title: 'Очередь публикаций',
    c4_desc: 'Ставит посты в заданные дневные слоты с возможностью поправить или переписать черновик.',
    c5_title: 'Rich HTML и fallback',
    c5_desc: 'Таблицы, списки, сворачиваемые цитаты, код и формулы LaTeX с безопасным откатом к обычному тексту.',
    c6_title: 'Безопасность',
    c6_desc: 'Timing-safe проверка WebApp HMAC, защита от SSRF (IPv4/IPv6 и DNS rebinding), атомарная запись state.json.',
    admin_title: 'Mini App админка только для владельцев',
    admin_desc: 'Видна только ID из OWNER_USER_IDS. Переключайте модели для чата и постов, thinking level, смотрите статистику токенов и публикуйте черновики.',
    commands_title: 'Команды',
    commands_desc: 'Управление прямо в ЛС бота; гости видят только знакомство и связь с автором.',
    commands_start_desc: 'Онбординг / Панель владельца',
    commands_post_desc: 'Публикация Markdown-поста',
    commands_postlink_desc: 'Разбор ссылки / видео + превью',
    commands_article_desc: 'Статья Telegraph + экспорт',
    commands_postaudio_desc: 'Пост + аудио Gemini TTS',
    commands_tts_desc: 'Тест озвучки в ЛС',
    commands_queue_desc: 'Очередь отложки',
    commands_status_desc: 'Активные модели и статус',
    commands_usage_desc: 'Статистика токенов',
    commands_toggle_desc: 'Вкл/выкл автоответов',
    commands_ephemeral_desc: 'Приватные ответы в группах',
    commands_chatid_desc: 'ID текущего чата',
    setup_title: 'Быстрый старт',
    setup_desc: 'Нужны Node.js 22+ и ключ Gemini API (либо OpenAI-совместимый / Ollama). Работает на VPS, в Docker или на домашней ТВ-приставке под Termux и pm2.',
    setup_step1: '1. Установка и запуск',
    setup_step2: '2. Минимальный .env',
    faq_title: 'Вопросы',
    faq_q1: 'Можно ли переключаться между Gemini, OpenAI и Ollama?',
    faq_a1: 'Да. Укажите LLM_PROVIDER в .env или переключайтесь прямо из Mini App админки.',
    faq_q2: 'Как админка скрыта от обычных пользователей?',
    faq_a2: 'При старте бот сбрасывает кнопку меню для гостей и показывает WebApp только ID из OWNER_USER_IDS. Каждый запрос API проверяет подпись initData через timingSafeEqual.',
    faq_q3: 'Как работает защита от SSRF при загрузке ссылок?',
    faq_a3: 'Загрузчик блокирует приватные IPv4/IPv6-диапазоны, ограничивает редиректы, защищает от DNS rebinding и лимитирует распаковку.',
    footer_docs: 'Документация',
    footer_support: 'Issues'
  }
};

const VIDEO_SUBTITLES = {
  ru: [
    { start: 0.0, end: 10.8, text: 'Dump Assistant Bot v0.10.1 — open-source ассистент для Telegram-каналов и обсуждений на Node.js и Gemini Helium.' },
    { start: 10.8, end: 22.2, text: 'Под каждую задачу своя модель: Gemini 3.5 Flash Lite быстро отвечает в чатах, а Gemini Helium (medium thinking) пишет посты, разборы и статьи.' },
    { start: 22.2, end: 34.0, text: 'Отправьте ссылку, YouTube или пост из X с видео — бот вытащит факты без ИИ-воды, поправит вёрстку и пришлёт превью перед публикацией.' },
    { start: 34.0, end: 45.9, text: 'Управляйте всем из минималистичной Mini App админки: переключайте модели, thinking level, следите за токенами и публикуйте посты прямо из Telegram.' },
    { start: 45.9, end: 56.8, text: 'Простые команды для владельца и усиленная безопасность: timing-safe авторизация WebApp, защита от SSRF и DNS rebinding, атомарная запись state.json.' },
    { start: 56.8, end: 64.6, text: 'Склонируйте репозиторий, добавьте ключ Gemini API и запускайте за пару минут. Dump Assistant Bot — open source на GitHub.' }
  ],
  en: [
    { start: 0.0, end: 10.8, text: 'Dump Assistant Bot v0.10.1. An open-source Telegram assistant for channels and discussion groups, built on Node.js and powered by Gemini Helium.' },
    { start: 10.8, end: 22.2, text: 'Each task uses the right model. Gemini 3.5 Flash Lite handles fast chat replies, while Gemini Helium with medium thinking writes posts, link summaries, and longreads.' },
    { start: 22.2, end: 34.0, text: 'Drop a URL, a YouTube video, or an X post with video. The bot extracts concrete facts, avoids generic AI filler, normalizes layout, and sends a clean preview before publishing.' },
    { start: 34.0, end: 45.9, text: 'Manage everything from a quiet monochrome Mini App admin panel. Switch chat and post models, adjust thinking level, check token usage, or compose posts right from Telegram.' },
    { start: 45.9, end: 56.8, text: 'Simple commands for owners, hardened security by default: timing-safe WebApp authentication, SSRF and DNS rebinding protection, and atomic state writes.' },
    { start: 56.8, end: 64.6, text: 'Clone the repo, configure your Gemini key, and launch in minutes. Dump Assistant Bot — open source on GitHub.' }
  ]
};

function updateVideoSubtitle() {
  const video = document.getElementById('demo-video');
  const box = document.getElementById('video-subtitle');
  if (!video || !box) return;
  const cues = VIDEO_SUBTITLES[currentLang] || VIDEO_SUBTITLES.en;
  const t = video.currentTime;
  if (t === 0 && video.paused) {
    const dict = translations[currentLang] || translations.en;
    box.innerHTML = `<span class="text-zinc-500 text-xs">${dict.subtitle_placeholder}</span>`;
    return;
  }
  const active = cues.find((c) => t >= c.start && t < c.end);
  if (active) {
    box.textContent = active.text;
  } else if (video.ended) {
    box.textContent = cues[cues.length - 1].text;
  }
}

function safeGetLang() {
  try {
    return localStorage.getItem('lang') || 'en';
  } catch {
    return 'en';
  }
}

function safeSetLang(lang) {
  try {
    localStorage.setItem('lang', lang);
  } catch {}
}

let currentLang = safeGetLang();

function applyTranslations(lang) {
  const dict = translations[lang] || translations.en;
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key] !== undefined) el.textContent = dict[key];
  });
  const langToggle = document.getElementById('lang-toggle');
  if (langToggle) langToggle.textContent = lang === 'en' ? 'RU' : 'EN';
  const adminImg = document.getElementById('admin-preview-img');
  if (adminImg) adminImg.src = lang === 'ru' ? './admin_panel_ru.png' : './admin_panel_en.jpg';
  updateVideoSubtitle();
}

document.addEventListener('DOMContentLoaded', () => {
  applyTranslations(currentLang);

  const video = document.getElementById('demo-video');
  if (video) {
    // Keep native overlay captions off so text on the video is never covered
    for (const track of Array.from(video.textTracks || [])) {
      track.mode = 'disabled';
    }
    video.addEventListener('timeupdate', updateVideoSubtitle);
    video.addEventListener('seeked', updateVideoSubtitle);
    video.addEventListener('play', updateVideoSubtitle);
    video.addEventListener('ended', updateVideoSubtitle);
  }

  const langToggle = document.getElementById('lang-toggle');
  if (langToggle) {
    langToggle.addEventListener('click', () => {
      currentLang = currentLang === 'en' ? 'ru' : 'en';
      safeSetLang(currentLang);
      applyTranslations(currentLang);
    });
  }

  const menuToggle = document.getElementById('menu-toggle');
  const mobileMenu = document.getElementById('mobile-menu');
  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', () => {
      const isHidden = mobileMenu.classList.toggle('hidden');
      menuToggle.setAttribute('aria-expanded', String(!isHidden));
    });
    mobileMenu.querySelectorAll('.mobile-nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        mobileMenu.classList.add('hidden');
        menuToggle.setAttribute('aria-expanded', 'false');
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !mobileMenu.classList.contains('hidden')) {
        mobileMenu.classList.add('hidden');
        menuToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }
});
