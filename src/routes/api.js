const express = require("express");
const { fetchUrlContent } = require("../services/fetcher");
const { 
  publishToChannel, 
  reformatPostWithLlm, 
  generatePostFromLinkContent 
} = require("../services/publishing");
const { writeState } = require("../core/state");
const { logger } = require("../core/logger");

const MODEL_NAME_RE = /^[a-zA-Z0-9._:-]{1,100}$/;
const ALLOWED_THINKING_LEVELS = new Set(["", "minimal", "low", "medium", "high", "xhigh"]);
const MAX_TEXT_LENGTH = 20000;
const MAX_URL_LENGTH = 2048;

function createRateLimiter({ windowMs, maxRequests }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = String(req.user?.id || req.ip || "anon");
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 500) {
        for (const [k, v] of hits) {
          if (now >= v.resetAt) hits.delete(k);
        }
      }
      return next();
    }
    if (entry.count >= maxRequests) {
      return res.status(429).json({ error: "Too many requests" });
    }
    entry.count += 1;
    return next();
  };
}

function createApiRouter({ config, state, posts, bot }) {
  const router = express.Router();
  const { createAuthMiddleware } = require("../middleware/auth");
  const authMiddleware = createAuthMiddleware({ config });
  const generalLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });
  const heavyLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 12 });

  // Все роуты API требуют валидации Telegram WebApp initData
  router.use(authMiddleware);
  router.use(generalLimiter);

  // Получить текущие настройки и статус бота
  router.get("/status", (req, res) => {
    res.json({
      autoReplyEnabled: state.autoReplyEnabled,
      llmProvider: config.llmProvider,
      activeLlmModel: config.activeLlmModel,
      models: {
        gemini: config.geminiModel,
        openai: config.openAiModel,
        ollama: config.ollamaModel
      },
      geminiPostModel: config.geminiPostModel,
      geminiPostThinkingLevel: config.geminiPostThinkingLevel,
      maxReplyChars: config.maxReplyChars,
      threadCooldownMs: config.threadCooldownMs,
      usage: state.usage,
      botInfo: {
        username: config.botUsername,
      },
      channelChatId: config.channelChatId,
      hasChannel: Boolean(config.channelChatId),
      // Информация об авторизованном пользователе
      user: req.user || null
    });
  });

  // Обновить настройки бота
  router.post("/settings", (req, res) => {
    try {
      const { 
        autoReplyEnabled, 
        llmProvider, 
        activeLlmModel,
        geminiPostModel,
        geminiPostThinkingLevel,
        maxReplyChars, 
        threadCooldownMs 
      } = req.body || {};

      // Validate all fields before mutating state/config
      const nextProvider = llmProvider !== undefined ? llmProvider : config.llmProvider;
      if (llmProvider !== undefined) {
        const validProviders = new Set(["gemini", "openai", "ollama"]);
        if (!validProviders.has(llmProvider)) {
          return res.status(400).json({ error: "Invalid LLM provider" });
        }
        if (llmProvider === "gemini" && !config.geminiApiKey) {
          return res.status(400).json({ error: "Gemini API key is missing" });
        }
        if (llmProvider === "openai" && !config.openAiApiKey) {
          return res.status(400).json({ error: "OpenAI API key is missing" });
        }
      }

      let nextModel;
      if (activeLlmModel !== undefined) {
        if (typeof activeLlmModel !== "string" || !MODEL_NAME_RE.test(activeLlmModel.trim())) {
          return res.status(400).json({ error: "Invalid activeLlmModel" });
        }
        nextModel = activeLlmModel.trim();
      }

      let nextPostModel;
      if (geminiPostModel !== undefined) {
        if (typeof geminiPostModel !== "string" || !MODEL_NAME_RE.test(geminiPostModel.trim())) {
          return res.status(400).json({ error: "Invalid geminiPostModel" });
        }
        nextPostModel = geminiPostModel.trim();
      }

      let nextThinkingLevel;
      if (geminiPostThinkingLevel !== undefined) {
        if (typeof geminiPostThinkingLevel !== "string") {
          return res.status(400).json({ error: "Invalid geminiPostThinkingLevel" });
        }
        const normalizedLevel = geminiPostThinkingLevel.trim().toLowerCase();
        if (!ALLOWED_THINKING_LEVELS.has(normalizedLevel)) {
          return res.status(400).json({ error: "Invalid geminiPostThinkingLevel" });
        }
        nextThinkingLevel = normalizedLevel;
      }

      let nextMaxChars;
      if (maxReplyChars !== undefined) {
        const num = Number(maxReplyChars);
        if (!Number.isInteger(num) || num < 20 || num > 4096) {
          return res.status(400).json({ error: "maxReplyChars must be an integer between 20 and 4096" });
        }
        nextMaxChars = num;
      }

      let nextCooldownMs;
      if (threadCooldownMs !== undefined) {
        const num = Number(threadCooldownMs);
        if (!Number.isInteger(num) || num < 0 || num > 3600000) {
          return res.status(400).json({ error: "threadCooldownMs must be an integer between 0 and 3600000" });
        }
        nextCooldownMs = num;
      }

      // Apply validated updates atomically before persisting
      if (autoReplyEnabled !== undefined) {
        state.autoReplyEnabled = Boolean(autoReplyEnabled);
      }
      if (llmProvider !== undefined) {
        state.llmProvider = nextProvider;
        config.llmProvider = nextProvider;
        if (activeLlmModel === undefined) {
          const defaultForProvider =
            nextProvider === "gemini"
              ? config.geminiModel
              : nextProvider === "openai"
                ? config.openAiModel
                : config.ollamaModel;
          state.activeLlmModel = defaultForProvider;
          config.activeLlmModel = defaultForProvider;
        }
      }
      if (nextModel !== undefined) {
        state.activeLlmModel = nextModel;
        config.activeLlmModel = nextModel;
        if (config.llmProvider === "gemini") {
          config.geminiModel = nextModel;
        } else if (config.llmProvider === "openai") {
          config.openAiModel = nextModel;
        } else if (config.llmProvider === "ollama") {
          config.ollamaModel = nextModel;
        }
      }
      if (nextPostModel !== undefined) {
        state.geminiPostModel = nextPostModel;
        config.geminiPostModel = nextPostModel;
      }
      if (nextThinkingLevel !== undefined) {
        state.geminiPostThinkingLevel = nextThinkingLevel;
        config.geminiPostThinkingLevel = nextThinkingLevel;
      }
      if (nextMaxChars !== undefined) {
        state.maxReplyChars = nextMaxChars;
        config.maxReplyChars = nextMaxChars;
      }
      if (nextCooldownMs !== undefined) {
        state.threadCooldownMs = nextCooldownMs;
        config.threadCooldownMs = nextCooldownMs;
      }

      // Сохраняем обновленное состояние в файл
      writeState(config.statePath, state);
      logger.info("[API] Settings updated successfully via Web App");

      res.json({
        ok: true,
        settings: {
          autoReplyEnabled: state.autoReplyEnabled,
          llmProvider: config.llmProvider,
          activeLlmModel: config.activeLlmModel,
          geminiPostModel: config.geminiPostModel,
          geminiPostThinkingLevel: config.geminiPostThinkingLevel,
          maxReplyChars: config.maxReplyChars,
          threadCooldownMs: config.threadCooldownMs
        }
      });
    } catch (err) {
      logger.error("[API] Failed to update settings:", err);
      res.status(500).json({ error: "Failed to update settings" });
    }
  });

  // Автоформатирование черновика с помощью ИИ
  router.post("/reformat-post", heavyLimiter, async (req, res) => {
    const { text } = req.body || {};
    if (typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Text is empty" });
    }
    if (text.length > MAX_TEXT_LENGTH) {
      return res.status(400).json({ error: `Text exceeds maximum length (${MAX_TEXT_LENGTH})` });
    }

    try {
      logger.info("[API] Reformatting draft via LLM...");
      const reformatted = await reformatPostWithLlm(config, text, state);
      res.json({ reformatted });
    } catch (err) {
      logger.error("[API] Reformat error:", err);
      res.status(500).json({ error: "Failed to reformat post" });
    }
  });

  // Генерация поста по ссылке с помощью ИИ
  router.post("/generate-post", heavyLimiter, async (req, res) => {
    const { url } = req.body || {};
    if (typeof url !== "string" || !url.trim()) {
      return res.status(400).json({ error: "URL is empty" });
    }
    if (url.length > MAX_URL_LENGTH) {
      return res.status(400).json({ error: "URL is too long" });
    }

    try {
      logger.info(`[API] Fetching content for URL: ${url}`);
      const content = await fetchUrlContent(url, config.urlFetchTimeoutMs);
      if (!content) {
        return res.status(400).json({ error: "Failed to extract web content from URL" });
      }

      logger.info("[API] Generating post content from URL via LLM...");
      const generated = await generatePostFromLinkContent(config, url, content, state);
      res.json({ generated });
    } catch (err) {
      logger.error("[API] Post generation error:", err);
      res.status(500).json({ error: "Failed to generate post from URL" });
    }
  });

  // Публикация поста в канал
  router.post("/publish", heavyLimiter, async (req, res) => {
    const { text } = req.body || {};
    if (typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Text is empty" });
    }
    if (text.length > MAX_TEXT_LENGTH) {
      return res.status(400).json({ error: `Text exceeds maximum length (${MAX_TEXT_LENGTH})` });
    }

    if (!config.channelChatId) {
      return res.status(400).json({ error: "CHANNEL_CHAT_ID is not configured in .env" });
    }

    try {
      logger.info("[API] Publishing post from Web App...");
      // Передаем пустой msg для публикации обычного текста (без прикрепленного медиафайла Telegram)
      const { postLink, mediaSentSeparately } = await publishToChannel(bot, config, text, {});
      res.json({
        ok: true,
        postLink,
        mediaSentSeparately
      });
    } catch (err) {
      logger.error("[API] Publish error:", err);
      res.status(500).json({ error: "Failed to publish post" });
    }
  });

  return router;
}

module.exports = createApiRouter;
