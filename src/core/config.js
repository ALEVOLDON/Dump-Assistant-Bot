const path = require("path");
const dotenv = require("dotenv");

dotenv.config();

function parseIdList(value) {
  return (value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => Number(item))
    .filter((item) => Number.isFinite(item));
}

function readBoolean(name, fallback) {
  const value = process.env[name];

  if (value === undefined) {
    return fallback;
  }

  return value.toLowerCase() === "true";
}

function readNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || String(raw).trim() === "") {
    return fallback;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

const dataDir = path.join(process.cwd(), "data");
const llmProvider = (process.env.LLM_PROVIDER || "gemini").toLowerCase();

function getActiveLlmModel(provider, config) {
  if (provider === "gemini") return config.geminiModel;
  if (provider === "openai") return config.openAiModel;
  if (provider === "ollama") return config.ollamaModel;
  return "";
}

module.exports = {
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || "",
  llmProvider,
  // Gemini API
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  geminiPostModel: (process.env.GEMINI_POST_MODEL || "gemini-helium").trim(),
  geminiPostThinkingLevel: (process.env.GEMINI_POST_THINKING_LEVEL || "").trim().toLowerCase(),
  geminiImageModel: process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3",
  geminiTtsModel: process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts",
  geminiTtsVoice: process.env.GEMINI_TTS_VOICE || "Orus",
  geminiBaseUrl: (process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, ""),
  imageProvider: (process.env.IMAGE_PROVIDER || "gemini").toLowerCase(),
  imageStylePreset: (process.env.IMAGE_STYLE_PRESET || "cyber").toLowerCase(),
  // OpenAI API
  openAiApiKey: process.env.OPENAI_API_KEY || "",
  openAiModel: process.env.OPENAI_MODEL || "gpt-4o-mini",
  openAiBaseUrl: (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, ""),
  ollamaModel: process.env.OLLAMA_MODEL || "qwen2.5:3b-instruct",
  ollamaBaseUrl: (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, ""),
  llmTimeoutMs: readNumber("LLM_TIMEOUT_MS", 120000),
  ollamaNumCtx: readNumber("OLLAMA_NUM_CTX", 4096),
  ollamaNumPredict: readNumber("OLLAMA_NUM_PREDICT", 200),
  botUsername: (process.env.BOT_USERNAME || "").replace(/^@/, "").toLowerCase(),
  allowedChatIds: parseIdList(process.env.ALLOWED_CHAT_IDS),
  allowAllChats: readBoolean("ALLOW_ALL_CHATS", false),
  ownerUserIds: parseIdList(process.env.OWNER_USER_IDS),
  channelChatId: process.env.CHANNEL_CHAT_ID || "",
  channelAbout: process.env.CHANNEL_ABOUT || "",
  channelUsername: (process.env.CHANNEL_USERNAME || "").replace(/^@/, "").trim(),
  webAppUrl: (process.env.WEBAPP_URL || "").trim(),
  autoReplyEnabled: readBoolean("AUTO_REPLY_ENABLED", true),
  maxReplyChars: readNumber("MAX_REPLY_CHARS", 260),
  threadCooldownMs: readNumber("THREAD_COOLDOWN_MS", 90_000),
  recentMessagesLimit: readNumber("RECENT_MESSAGES_LIMIT", 8),
  urlFetchTimeoutMs: readNumber("URL_FETCH_TIMEOUT_MS", 8000),
  websiteRepoPath: process.env.WEBSITE_REPO_PATH || "",
  mediaStorageDir: process.env.MEDIA_STORAGE_DIR || "",
  mediaPublicBaseUrl: (process.env.MEDIA_PUBLIC_BASE_URL || "").replace(/\/$/, ""),
  mediaAutoDeploy: readBoolean("MEDIA_AUTO_DEPLOY", true),
  linkPostAutoCover: readBoolean("LINK_POST_AUTO_COVER", false),
  linkPostPreview: readBoolean("LINK_POST_PREVIEW", true),
  articlePreview: readBoolean("ARTICLE_PREVIEW", true),
  appendChannelSignature: readBoolean("APPEND_CHANNEL_SIGNATURE", true),
  queueSlots: (process.env.QUEUE_SLOTS || "10:30,15:00,19:30")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  queueTimezone: (process.env.QUEUE_TIMEZONE || "Europe/Moscow").trim(),
  dataDir,
  port: readNumber("PORT", 3001),
  promptPath: path.join(process.cwd(), "prompts", "assistant.md"),
  statePath: path.join(dataDir, "state.json"),
  postsPath: path.join(dataDir, "posts.json"),
  queuePath: path.join(dataDir, "queue.json")
};

// Валидация конфигурации (после создания объекта)
const config = module.exports;
config.activeLlmModel = getActiveLlmModel(config.llmProvider, config);

function validateConfig() {
  if (process.env.NODE_ENV === "test") {
    return;
  }
  const errors = [];
  const validProviders = new Set(["gemini", "openai", "ollama"]);
  
  if (!config.telegramBotToken) {
    errors.push("TELEGRAM_BOT_TOKEN обязателен");
  } else if (!config.telegramBotToken.match(/^\d+:[a-zA-Z0-9_-]{30,64}$/)) {
    errors.push("TELEGRAM_BOT_TOKEN имеет неверный формат");
  }
  
  if (!config.botUsername) {
    errors.push("BOT_USERNAME обязателен");
  }
  
  if (config.ownerUserIds.length === 0) {
    errors.push("OWNER_USER_IDS должен содержать хотя бы один ID");
  }

  if (config.allowedChatIds.length === 0 && !config.allowAllChats) {
    errors.push("ALLOWED_CHAT_IDS обязателен. Если нужен открытый режим, установите ALLOW_ALL_CHATS=true");
  }

  if (!validProviders.has(config.llmProvider)) {
    errors.push("LLM_PROVIDER должен быть одним из: gemini, openai, ollama");
  }

  if (config.llmProvider === "gemini" && !config.geminiApiKey) {
    errors.push("GEMINI_API_KEY обязателен при LLM_PROVIDER=gemini");
  }
  
  if (config.llmProvider === "openai" && !config.openAiApiKey) {
    errors.push("OPENAI_API_KEY обязателен при LLM_PROVIDER=openai");
  }
  
  if (config.llmProvider === "ollama" && !config.ollamaBaseUrl) {
    errors.push("OLLAMA_BASE_URL обязателен при LLM_PROVIDER=ollama");
  }
  
  if (!config.channelChatId) {
    console.warn("⚠️  CHANNEL_CHAT_ID не задан — команда /post не сможет публиковать в канал.");
  } else if (!String(config.channelChatId).startsWith("-100")) {
    errors.push("CHANNEL_CHAT_ID должен быть ID канала (начинается с -100)");
  }

  if (config.websiteRepoPath && !config.mediaStorageDir) {
    config.mediaStorageDir = path.join(path.resolve(config.websiteRepoPath), "public", "media");
  }

  if (config.mediaStorageDir && !config.mediaPublicBaseUrl) {
    console.warn("⚠️  MEDIA_PUBLIC_BASE_URL не задан — /post не сможет встраивать медиа по публичному URL.");
  }

  if (errors.length > 0) {
    console.error("❌ Ошибки конфигурации:");
    errors.forEach(error => console.error(`  - ${error}`));
    console.error("\nПроверьте файл .env");
    process.exit(1);
  }
}

validateConfig();
