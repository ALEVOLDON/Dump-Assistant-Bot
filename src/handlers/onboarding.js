const { InlineKeyboard } = require("grammy");
const { isOwner } = require("../utils/access");
const { logger } = require("../core/logger");

// Хранилище временных состояний гостей: ожидание ввода сообщения для админа
// userId -> timestamp
const pendingAdminContacts = new Map();
const PENDING_TTL_MS = 15 * 60 * 1000; // 15 минут

// Cooldown для аудита сообщений гостей владельцу, чтобы избежать флуда
// userId -> timestamp
const auditCooldowns = new Map();
const AUDIT_COOLDOWN_MS = 60 * 1000; // 1 минута на пользователя

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function pruneMap(map, ttlMs, maxSize = 500) {
  if (map.size <= maxSize) return;
  const now = Date.now();
  for (const [key, ts] of map.entries()) {
    if (now - ts > ttlMs) {
      map.delete(key);
    }
  }
}

function setPendingContact(userId) {
  pendingAdminContacts.set(userId, Date.now());
  pruneMap(pendingAdminContacts, PENDING_TTL_MS);
}

function isPendingContact(userId) {
  const time = pendingAdminContacts.get(userId);
  if (!time) return false;
  if (Date.now() - time > PENDING_TTL_MS) {
    pendingAdminContacts.delete(userId);
    return false;
  }
  return true;
}

function clearPendingContact(userId) {
  pendingAdminContacts.delete(userId);
}

function shouldSendAudit(userId, cooldownMs = AUDIT_COOLDOWN_MS) {
  const now = Date.now();
  const last = auditCooldowns.get(userId) || 0;
  if (now - last < cooldownMs) {
    return false;
  }
  auditCooldowns.set(userId, now);
  pruneMap(auditCooldowns, Math.max(cooldownMs, AUDIT_COOLDOWN_MS));
  return true;
}

function formatAuditMessage(fromUser, userText, botReplySummary) {
  const username = fromUser.username ? `@${fromUser.username}` : (fromUser.first_name || "Пользователь");
  const userId = fromUser.id;
  return [
    `📋 [Audit DM] от ${escapeHtml(username)} (ID: ${escapeHtml(userId)})`,
    `👤 Сообщение: "${escapeHtml(userText)}"`,
    `🤖 Действие бота: ${escapeHtml(botReplySummary)}`,
    `\n<i>Чтобы ответить пользователю, сделайте Reply (Ответить) на это сообщение.</i>`
  ].join("\n");
}

function getChannelUrl(channelUsername) {
  const clean = (channelUsername || "").replace(/^@/, "").trim();
  return clean ? `https://t.me/${clean}` : "";
}

function formatChannelMention(channelUsername) {
  const clean = (channelUsername || "").replace(/^@/, "").trim();
  if (!clean) return "этого канала";
  const escaped = escapeHtml(clean);
  return `канала <a href="https://t.me/${escaped}">@${escaped}</a>`;
}

function getGuestWelcomeText(channelUsername) {
  return [
    `👋 Привет! Я AI-ассистент ${formatChannelMention(channelUsername)}.`,
    ``,
    `Здесь публикуются разборы, ссылки и материалы по IT и технологиям. Я помогаю отвечать на вопросы читателей прямо в обсуждениях публикаций.`,
    ``,
    `Выберите действие ниже:`
  ].join("\n");
}

function getGuestAboutText(channelUsername) {
  const clean = (channelUsername || "").replace(/^@/, "").trim();
  const channelRef = clean
    ? ` <a href="https://t.me/${escapeHtml(clean)}">@${escapeHtml(clean)}</a>`
    : " канала";
  return [
    `ℹ️ <b>Что умеет ассистент:</b>`,
    ``,
    `• <b>Отвечать в комментариях</b>: в обсуждениях под постами${channelRef} я отвечаю на вопросы, объясняю технические термины и цитирую факты из статей.`,
    `• <b>Разбирать ссылки</b>: читаю содержимое веб-страниц, упомянутых в публикациях, и даю краткую выжимку.`,
    `• <b>Связывать с автором</b>: если у вас есть предложение или вопрос создателю канала — используйте кнопку «Написать админу».`,
    ``,
    `💡 <b>Основная работа бота происходит в комментариях к постам канала.</b>`
  ].join("\n");
}

function getGuestAskText(channelUsername) {
  const clean = (channelUsername || "").replace(/^@/, "").trim();
  const stepOne = clean
    ? `1. Откройте канал <a href="https://t.me/${escapeHtml(clean)}">@${escapeHtml(clean)}</a>.`
    : `1. Откройте канал.`;
  return [
    `❓ <b>Как задать вопрос:</b>`,
    ``,
    `ИИ-ассистент лучше всего ориентируется в контексте конкретных тем, поэтому ответы работают в комментариях канала:`,
    ``,
    stepOne,
    `2. Найдите нужный пост и откройте «Комментарии».`,
    `3. Задайте ваш вопрос (или упомяните @бот). Я отвечу с учётом темы публикации!`,
    ``,
    `Если у вас личный вопрос создателю канала — нажмите «Написать админу» ниже.`
  ].join("\n");
}

function getGuestContactText() {
  return [
    `✍️ <b>Связь с администратором канала</b>`,
    ``,
    `Напишите ваше сообщение следующим ответом в этот чат (можно прикрепить текст или медиа).`,
    `Я сразу передам его автору канала.`,
    ``,
    `<i>Для отмены нажмите кнопку ниже.</i>`
  ].join("\n");
}

function getOwnerWelcomeText(config, state) {
  const autoReply = state?.autoReplyEnabled ? "🟢 Включены" : "🔴 Выключены";
  return [
    `👑 <b>Панель управления Dump Assistant</b>`,
    ``,
    `Вы авторизованы как владелец бота.`,
    `Автоответы в комментариях: ${autoReply}`,
    `Провайдер LLM: <code>${escapeHtml(config.llmProvider)}</code> (${escapeHtml(config.activeLlmModel)})`,
    ``,
    `<b>Основные команды:</b>`,
    `• <code>/post &lt;текст&gt;</code> — опубликовать пост в канал`,
    `• <code>/postlink &lt;url&gt;</code> — собрать пост из ссылки или видео`,
    `• <code>/postaudio &lt;текст&gt;</code> — пост + аудиоверсия (Gemini TTS)`,
    `• <code>/tts &lt;текст&gt;</code> — тест озвучки в ЛС (без публикации)`,
    `• <code>/article &lt;текст&gt;</code> — статья на Telegraph (Instant View)`,
    `• <code>/queue</code> — очередь отложенных публикаций`,
    `• <code>/status</code> — подробный статус и метрики`,
    `• <code>/on</code> / <code>/off</code> — включить/выключить автоответы`,
    `• <code>/ephemeral on|off</code> — приватные ответы в группе`,
    `• <code>/usage</code> — статистика расхода токенов`,
    `• <code>/chatid</code> — узнать ID текущего чата`,
    ``,
    `<i>Чтобы ответить на сообщение пользователя, сделайте обычный Telegram Reply на пересланное уведомление.</i>`
  ].join("\n");
}

function buildGuestMainKeyboard(channelUsername) {
  const channelUrl = getChannelUrl(channelUsername);
  const kb = new InlineKeyboard().text("ℹ️ Что умеет бот", "onboarding:about");
  if (channelUrl) {
    kb.url("📢 Открыть канал", channelUrl);
  }
  return kb
    .row()
    .text("❓ Задать вопрос", "onboarding:ask")
    .text("✍️ Написать админу", "onboarding:contact_admin");
}

function buildGuestAboutKeyboard(channelUsername) {
  const channelUrl = getChannelUrl(channelUsername);
  const kb = new InlineKeyboard();
  if (channelUrl) {
    kb.url("📢 Перейти в канал", channelUrl);
  }
  return kb
    .text("✍️ Написать админу", "onboarding:contact_admin")
    .row()
    .text("« Назад в меню", "onboarding:menu");
}

function buildGuestAskKeyboard(channelUsername) {
  const channelUrl = getChannelUrl(channelUsername);
  const kb = new InlineKeyboard();
  if (channelUrl) {
    kb.url("📢 Перейти в канал", channelUrl);
  }
  return kb
    .text("✍️ Написать админу", "onboarding:contact_admin")
    .row()
    .text("« Назад в меню", "onboarding:menu");
}

function buildGuestCancelKeyboard() {
  return new InlineKeyboard()
    .text("« Отмена", "onboarding:cancel_contact");
}

function buildOwnerMainKeyboard(webAppUrl) {
  const keyboard = new InlineKeyboard();
  if (webAppUrl) {
    keyboard.webApp("🛠 Панель управления (Mini App)", webAppUrl).row();
  }
  keyboard.text("📊 Проверить статус", "onboarding:owner_status");
  return keyboard;
}

function registerOnboardingHandlers(bot, deps) {
  const { config, state, posts } = deps;

  // Обработчик команды /start
  bot.command("start", async (ctx) => {
    if (ctx.chat.type !== "private") return;
    const fromId = ctx.from?.id;

    if (isOwner(config, fromId)) {
      await ctx.reply(getOwnerWelcomeText(config, state), {
        parse_mode: "HTML",
        reply_markup: buildOwnerMainKeyboard(config.webAppUrl)
      });
      return;
    }

    // Сбрасываем режим связи с админом, если был активен
    clearPendingContact(fromId);

    await ctx.reply(getGuestWelcomeText(config.channelUsername), {
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: buildGuestMainKeyboard(config.channelUsername)
    });
  });

  // Обработчики Inline-кнопок
  bot.callbackQuery(/^onboarding:/, async (ctx) => {
    const action = ctx.callbackQuery.data;
    const fromId = ctx.from?.id;
    const isUserOwner = isOwner(config, fromId);

    try {
      await ctx.answerCallbackQuery();
    } catch (e) {
      // Игнорируем устаревший query
    }

    if (action === "onboarding:menu") {
      clearPendingContact(fromId);
      try {
        await ctx.editMessageText(getGuestWelcomeText(config.channelUsername), {
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: buildGuestMainKeyboard(config.channelUsername)
        });
      } catch (e) {
        // Если сообщение не изменилось
      }
      return;
    }

    if (action === "onboarding:about") {
      clearPendingContact(fromId);
      try {
        await ctx.editMessageText(getGuestAboutText(config.channelUsername), {
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: buildGuestAboutKeyboard(config.channelUsername)
        });
      } catch (e) {
        // Игнорируем ошибку одинакового контента
      }
      return;
    }

    if (action === "onboarding:ask") {
      clearPendingContact(fromId);
      try {
        await ctx.editMessageText(getGuestAskText(config.channelUsername), {
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: buildGuestAskKeyboard(config.channelUsername)
        });
      } catch (e) {
        // Игнорируем ошибку одинакового контента
      }
      return;
    }

    if (action === "onboarding:contact_admin") {
      setPendingContact(fromId);
      try {
        await ctx.editMessageText(getGuestContactText(), {
          parse_mode: "HTML",
          reply_markup: buildGuestCancelKeyboard()
        });
      } catch (e) {
        await ctx.reply(getGuestContactText(), {
          parse_mode: "HTML",
          reply_markup: buildGuestCancelKeyboard()
        });
      }
      return;
    }

    if (action === "onboarding:cancel_contact") {
      clearPendingContact(fromId);
      try {
        await ctx.editMessageText(getGuestWelcomeText(config.channelUsername), {
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: buildGuestMainKeyboard(config.channelUsername)
        });
      } catch (e) {
        // Игнорируем ошибку
      }
      return;
    }

    if (action === "onboarding:owner_status") {
      if (!isUserOwner) return;
      const u = state?.usage || { requests: 0, totalTokens: 0 };
      const statusText = [
        `📊 <b>Текущий статус:</b>`,
        `• Автоответы: ${state.autoReplyEnabled ? "ON" : "OFF"}`,
        `• Провайдер: ${escapeHtml(config.llmProvider)} (${escapeHtml(config.activeLlmModel)})`,
        `• Запросов: ${u.requests}`,
        `• Токенов: ${u.totalTokens}`,
        `• Постов в кэше: ${posts?.cache ? Object.keys(posts.cache).length : 0}`
      ].join("\n");

      await ctx.reply(statusText, { parse_mode: "HTML" });
      return;
    }
  });
}

module.exports = {
  registerOnboardingHandlers,
  setPendingContact,
  isPendingContact,
  clearPendingContact,
  shouldSendAudit,
  formatAuditMessage,
  getGuestWelcomeText,
  getGuestAboutText,
  getGuestAskText,
  getGuestContactText,
  getOwnerWelcomeText,
  buildGuestMainKeyboard,
  buildGuestAboutKeyboard,
  buildGuestAskKeyboard,
  buildGuestCancelKeyboard,
  buildOwnerMainKeyboard
};
