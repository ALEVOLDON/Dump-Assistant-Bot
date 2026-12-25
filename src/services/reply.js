const { createAssistantDecision } = require("../llm/llm");
const { sendRichMessageWithFallback } = require("./rich");
const { analyzeMessage } = require("../utils/analysis");
const { getPostContext, buildUserPrompt } = require("../utils/context");
const { getThreadKey, sanitizeText, extractText } = require("../utils/message");
const { storeRelayTarget } = require("../utils/relay");
const { scheduleStateWrite } = require("../core/state");
const { logger } = require("../core/logger");

const MAX_STORED_THREADS = 500;

function trimReply(config, text) {
  const s = (text || "")
    .split("\n")
    .map(line => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .trim();
  const maxChars = Number.isFinite(Number(config?.maxReplyChars)) && Number(config.maxReplyChars) >= 2
    ? Number(config.maxReplyChars)
    : 260;
  if (s.length <= maxChars) return s;

  let cut = s.slice(0, maxChars - 1).trimEnd();
  // Prefer cutting on a whitespace boundary when close to limit
  const lastSpace = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("\n"));
  if (lastSpace > maxChars * 0.65) {
    cut = cut.slice(0, lastSpace).trimEnd();
  }
  // Close unclosed fenced code blocks or strip dangling incomplete markdown markers
  const fenceCount = (cut.match(/```/g) || []).length;
  if (fenceCount % 2 === 1) {
    const lastFence = cut.lastIndexOf("```");
    cut = cut.slice(0, lastFence).trimEnd();
  } else {
    const backtickCount = (cut.match(/`/g) || []).length;
    if (backtickCount % 2 === 1) {
      cut = cut.slice(0, cut.lastIndexOf("`")).trimEnd();
    }
  }
  return `${cut}…`;
}

function isRecoverableLlmError(error) {
  const msg = String(error?.message || "");
  const code = String(error?.code || "");
  const name = String(error?.name || "");
  return (
    msg.includes("Ollama API error") ||
    msg.includes("Ollama timeout") ||
    msg.includes("Gemini API error") ||
    msg.includes("Gemini timeout") ||
    msg.includes("OpenAI API error") ||
    msg.includes("OpenAI timeout") ||
    msg.includes("insufficient_quota") ||
    msg.includes("fetch failed") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("ECONNRESET") ||
    msg.includes("ETIMEDOUT") ||
    msg.includes("ENOTFOUND") ||
    code === "ECONNREFUSED" ||
    code === "ECONNRESET" ||
    code === "ETIMEDOUT" ||
    code === "ENOTFOUND" ||
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    name === "AbortError" ||
    name === "TimeoutError"
  );
}

function storeUsage(state, usage) {
  if (!state || !usage) return;
  if (!state.usage || typeof state.usage !== "object") {
    state.usage = { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  }
  const toNum = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  state.usage.requests = toNum(state.usage.requests) + 1;
  state.usage.promptTokens = toNum(state.usage.promptTokens) + toNum(usage.promptTokens);
  state.usage.completionTokens = toNum(state.usage.completionTokens) + toNum(usage.completionTokens);
  state.usage.totalTokens = toNum(state.usage.totalTokens) + toNum(usage.totalTokens);
}

function createReplyHandler({ config, state, posts, promptText, bot, rememberMessage, getRecentMessages }) {
  async function maybeReply(ctx) {
    const message = ctx.message || ctx.msg;
    if (!message) return;

    const text = sanitizeText(extractText(message));
    const decision = analyzeMessage(config, state, message, text);

    if (!decision.skip) {
      rememberMessage(message, "user", text);
    }

    if (decision.skip) {
      logger.debug(`Skip thread=${getThreadKey(message)} reason=${decision.reason}`);
      return;
    }

    const { forceReply } = decision;
    const postContext = await getPostContext(config, posts, message, text);

    if (postContext.postText) {
      logger.debug(`Context thread=${getThreadKey(message)} post=${postContext.postText.slice(0, 60)}...`);
    }
    if (Object.keys(postContext.urlContents).length > 0) {
      logger.debug(`Context loaded ${Object.keys(postContext.urlContents).length} URL(s)`);
    }

    let replyText = "";
    let result = null;

    try {
      const response = await createAssistantDecision(config, {
        systemPrompt: promptText,
        userPrompt: buildUserPrompt(config, message, text, forceReply, postContext, getRecentMessages),
        forceReply
      });

      result = response.result;
      storeUsage(state, response.usage);

      if (!result.should_reply) {
        logger.debug(`Silent thread=${getThreadKey(message)} reason=${result.reason || "llm_no"}`);
        scheduleStateWrite(config.statePath, state);
        return;
      }

      replyText = trimReply(config, result.reply_text || "");
    } catch (error) {
      if (!isRecoverableLlmError(error)) throw error;
      logger.error(`LLM Error: ${error.message}`);
      if (forceReply) {
        replyText = "На связи. Напишите вопрос подробнее.";
      }
    }

    if (!replyText) {
      logger.debug(`Silent thread=${getThreadKey(message)} reason=empty_reply`);
      scheduleStateWrite(config.statePath, state);
      return;
    }

    const isRealUser = message.from?.id && message.from.id !== 1087968824 && message.from.id !== 136817688;
    const receiverUserId = (state.ephemeralRepliesEnabled && message.chat.type !== "private" && isRealUser)
      ? message.from.id
      : null;
    await sendRichMessageWithFallback(ctx, replyText, message.message_id, receiverUserId);
    logger.info(`Reply sent thread=${getThreadKey(message)} force=${forceReply} ephemeral=${Boolean(receiverUserId)}`);

    const notifyOwnerId = config.ownerUserIds[0];
    if (notifyOwnerId && message.chat.type !== "private") {
      const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const authorName = message.from?.username
        ? `@${message.from.username}`
        : (message.from?.first_name || `ID:${message.from?.id}`);
      const chatTitle = message.chat.title || String(message.chat.id);
      const fromId = message.from?.id;
      const notifyText =
        `🔔 <b>Ответил в группе</b> (${esc(chatTitle)})${state.ephemeralRepliesEnabled ? " (приватно)" : ""}\n` +
        `👤 ${esc(authorName)} (ID: ${fromId}): ${esc(text.slice(0, 200))}\n` +
        `🤖 Бот: ${esc(replyText.slice(0, 200))}\n\n` +
        `↩️ <i>Ответьте на это сообщение чтобы написать пользователю в личку</i>`;
      bot.api
        .sendMessage(notifyOwnerId, notifyText, {
          parse_mode: "HTML",
          disable_notification: false
        })
        .then((sent) => {
          if (sent?.message_id && isRealUser) {
            storeRelayTarget(config.statePath, state, sent.message_id, fromId);
          }
        })
        .catch((e) => logger.error(`Notify Error: ${e.message}`));
    }

    rememberMessage(message, "assistant", replyText);
    state.threads[getThreadKey(message)] = {
      lastReplyAt: Date.now(),
      lastReason: result?.reason || "forced_or_fallback",
      lastRisk: result?.risk || "low"
    };
    const threadEntries = Object.entries(state.threads);
    if (threadEntries.length > MAX_STORED_THREADS) {
      threadEntries
        .sort((a, b) => (a[1]?.lastReplyAt || 0) - (b[1]?.lastReplyAt || 0))
        .slice(0, threadEntries.length - MAX_STORED_THREADS)
        .forEach(([key]) => delete state.threads[key]);
    }
    scheduleStateWrite(config.statePath, state);
  }

  return { maybeReply, trimReply, isRecoverableLlmError, storeUsage };
}

module.exports = { createReplyHandler, trimReply, isRecoverableLlmError, storeUsage };