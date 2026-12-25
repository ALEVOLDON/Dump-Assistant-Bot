
const fs = require("fs");
const { Bot } = require("grammy");
const config = require("./core/config");
const { readState, writeState, flushStateWrite } = require("./core/state");
const { PostCache } = require("./services/posts");
const { createThreadStore } = require("./utils/thread");
const { ensureRelayState } = require("./utils/relay");
const { createReplyHandler } = require("./services/reply");
const { createAutoCommentHandler } = require("./services/autoComment");
const { registerCommands } = require("./handlers/commands");
const { registerMessageHandlers } = require("./handlers/messages");
const { registerOnboardingHandlers } = require("./handlers/onboarding");
const { registerPublishingCallbacks, publishToChannel } = require("./services/publishing");
const { startQueueScheduler } = require("./services/queue");
const { logger } = require("./core/logger");
const { startServer } = require("./core/server");

if (!config.telegramBotToken) {
  throw new Error("Missing TELEGRAM_BOT_TOKEN in .env");
}

if (!fs.existsSync(config.dataDir)) {
  fs.mkdirSync(config.dataDir, { recursive: true });
}

const promptText = fs.readFileSync(config.promptPath, "utf8");
const botOptions = {
  client: {
    timeoutSeconds: 60,
  },
};
if (process.env.SOCKS_PROXY) {
  try {
    const { SocksProxyAgent } = require("socks-proxy-agent");
    botOptions.client.baseFetchConfig = {
      agent: new SocksProxyAgent(process.env.SOCKS_PROXY),
    };
  } catch (e) {
    logger.warn("socks-proxy-agent not available, proceeding without proxy");
  }
}

const bot = new Bot(config.telegramBotToken, botOptions);
const state = readState(config.statePath, { autoReplyEnabled: config.autoReplyEnabled });

// Восстановление динамических настроек из состояния в конфиг (с проверкой наличия ключа)
if (state.llmProvider) {
  const hasKey =
    (state.llmProvider === "gemini" && Boolean(config.geminiApiKey)) ||
    (state.llmProvider === "openai" && Boolean(config.openAiApiKey)) ||
    state.llmProvider === "ollama";
  if (hasKey) {
    config.llmProvider = state.llmProvider;
  } else {
    logger.warn(`[Config] Ignoring saved llmProvider "${state.llmProvider}" because its API key is missing; keeping "${config.llmProvider}".`);
  }
}

if (config.llmProvider === "gemini") {
  if (state.activeLlmModel) {
    config.geminiModel = state.activeLlmModel;
  } else if (process.env.GEMINI_MODEL) {
    config.geminiModel = process.env.GEMINI_MODEL;
  }
  config.activeLlmModel = config.geminiModel;
  state.activeLlmModel = config.geminiModel;
  if (typeof state.geminiPostModel === "string" && state.geminiPostModel.trim()) {
    config.geminiPostModel = state.geminiPostModel.trim();
  }
  if (typeof state.geminiPostThinkingLevel === "string") {
    config.geminiPostThinkingLevel = state.geminiPostThinkingLevel.trim().toLowerCase();
  }
} else if (config.llmProvider === "openai") {
  if (state.activeLlmModel) {
    config.openAiModel = state.activeLlmModel;
  } else if (process.env.OPENAI_MODEL) {
    config.openAiModel = process.env.OPENAI_MODEL;
  }
  config.activeLlmModel = config.openAiModel;
  state.activeLlmModel = config.openAiModel;
} else if (config.llmProvider === "ollama") {
  if (state.activeLlmModel) {
    config.ollamaModel = state.activeLlmModel;
  } else if (process.env.OLLAMA_MODEL) {
    config.ollamaModel = process.env.OLLAMA_MODEL;
  }
  config.activeLlmModel = config.ollamaModel;
  state.activeLlmModel = config.ollamaModel;
}
if (state.maxReplyChars !== undefined) {
  config.maxReplyChars = state.maxReplyChars;
}
if (state.threadCooldownMs !== undefined) {
  config.threadCooldownMs = state.threadCooldownMs;
}

const posts = new PostCache(config.postsPath);
const { rememberMessage, getRecentMessages } = createThreadStore(config, state);

if (state.autoReplyEnabled === undefined) {
  state.autoReplyEnabled = config.autoReplyEnabled;
  writeState(config.statePath, state);
}
ensureRelayState(state);

const { maybeReply, trimReply, isRecoverableLlmError, storeUsage } = createReplyHandler({
  config,
  state,
  posts,
  promptText,
  bot,
  rememberMessage,
  getRecentMessages
});

const { maybeReplyToPost } = createAutoCommentHandler({
  config,
  state,
  rememberMessage,
  trimReply,
  isRecoverableLlmError,
  storeUsage
});

registerOnboardingHandlers(bot, { config, state, posts });
registerPublishingCallbacks(bot, { config, state });
registerCommands(bot, { config, state, posts });
registerMessageHandlers(bot, {
  config,
  state,
  posts,
  maybeReply,
  maybeReplyToPost
});

bot.catch((error) => {
  logger.error("[BotError]", error.error);
});

let httpServer = null;
let queueScheduler = null;
let isShuttingDown = false;

async function gracefulShutdown(exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  if (queueScheduler) {
    queueScheduler.stop();
  }

  logger.info("🔄 Сохраняю состояние перед остановкой...");
  try {
    flushStateWrite();
    logger.info("✅ Состояние сохранено");
  } catch (error) {
    logger.error(`❌ Ошибка сохранения состояния: ${error.message}`);
  }

  try {
    await Promise.race([
      bot.stop(),
      new Promise((resolve) => setTimeout(resolve, 4000).unref())
    ]);
  } catch (error) {
    logger.warn(`⚠️ Ошибка остановки бота: ${error.message}`);
  }

  if (httpServer) {
    await new Promise((resolve) => {
      httpServer.close(() => resolve());
      setTimeout(resolve, 3000).unref();
    });
  }

  process.exit(exitCode);
}

process.on("SIGINT", () => gracefulShutdown(0));
process.on("SIGTERM", () => gracefulShutdown(0));
process.on("uncaughtException", (error) => {
  logger.error("❌ Uncaught Exception:", error);
  gracefulShutdown(1);
});
process.on("unhandledRejection", (reason, promise) => {
  logger.error("❌ Unhandled Rejection at:", promise, "reason:", reason);
});

// Start HTTP API server early so health-checks and Mini App are available during startup
httpServer = startServer({ config, state, posts, bot });

bot.start({
  async onStart(botInfo) {
    logger.info(`✓ Bot started as @${botInfo.username}`);
    logger.info(`  Allowed chats: ${config.allowAllChats ? "all" : config.allowedChatIds.join(", ")}`);
    logger.info(`  LLM: ${config.llmProvider} / ${config.activeLlmModel}`);
    logger.info(`  Posts cached: ${Object.keys(posts.cache).length}`);
    
    try {
      // Удаляем глобальные команды для всех пользователей
      await bot.api.deleteMyCommands({ scope: { type: "default" } });
      logger.info("✓ Глобальный список команд Telegram очищен");

      const adminCommands = [
        { command: "status", description: "Показать текущий статус и настройки бота" },
        { command: "post", description: "Опубликовать пост в канал" },
        { command: "postlink", description: "Сгенерировать пост по ссылке или видео" },
        { command: "postaudio", description: "Опубликовать пост + аудиоверсия (Gemini TTS)" },
        { command: "tts", description: "Проверить озвучку текста в ЛС (без публикации)" },
        { command: "article", description: "Опубликовать статью на Telegraph (Instant View)" },
        { command: "queue", description: "Показать или очистить очередь отложенных постов" },
        { command: "on", description: "Включить автоответы" },
        { command: "off", description: "Выключить автоответы" },
        { command: "ephemeral", description: "Вкл/выкл приватные ответы в группе" },
        { command: "usage", description: "Показать детализированную статистику токенов" },
        { command: "chatid", description: "Показать ID чата и треда" }
      ];

      // Устанавливаем команды персонально для каждого владельца в его ЛС с ботом
      for (const ownerId of config.ownerUserIds) {
        try {
          await bot.api.setMyCommands(adminCommands, {
            scope: { type: "chat", chat_id: ownerId }
          });
          logger.info(`✓ Список команд Telegram установлен для владельца ${ownerId}`);
        } catch (error) {
          logger.error(`❌ Ошибка при установке команд для владельца ${ownerId}:`, error);
        }
      }

      // 1. Сбрасываем дефолтную кнопку меню Telegram для всех обычных пользователей (гостей)
      try {
        await bot.api.setChatMenuButton({
          menu_button: { type: "default" }
        });
        logger.info("✓ Дефолтная кнопка меню Telegram сброшена на стандартную");
      } catch (error) {
        logger.error("❌ Ошибка при сбросе дефолтной кнопки меню Telegram:", error);
      }

      // 2. Устанавливаем кнопку меню WebApp Mini App ТОЛЬКО персонально для владельцев
      if (config.webAppUrl) {
        for (const ownerId of config.ownerUserIds) {
          try {
            await bot.api.setChatMenuButton({
              chat_id: ownerId,
              menu_button: {
                type: "web_app",
                text: "Админка",
                web_app: { url: config.webAppUrl }
              }
            });
            logger.info(`✓ Кнопка меню WebApp установлена для владельца ${ownerId}`);
          } catch (error) {
            logger.error(`❌ Ошибка при установке кнопки меню WebApp для владельца ${ownerId}:`, error);
          }
        }
      }
    } catch (error) {
      logger.error("❌ Ошибка при настройке команд Telegram:", error);
    }

    // Start scheduled post queue
    queueScheduler = startQueueScheduler({ bot, config, publishToChannel });
  }
}).catch((error) => {
  logger.error(`❌ Fatal error starting Telegram bot: ${error.message || error}`);
  gracefulShutdown(1);
});