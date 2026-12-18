const { isOwner, isChannelOwner, isAllowedChat } = require("./access");
const { getThreadKey } = require("./message");

const GROUP_ANONYMOUS_BOT_ID = 1087968824;
const CHANNEL_BOT_ID = 136817688;

function isDirectAddress(config, text) {
  if (config.botUsername) {
    const escaped = String(config.botUsername).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`@${escaped}(?![a-z0-9_])`, "i").test(text)) return true;
  }
  return /(?:^|\s)(админ\w*|модер\w*|бот)(?:\s|[,!?.]|$)/iu.test(text);
}

function isQuestion(text) {
  return /\?/.test(text) ||
    /(?:^|\s)(как|почему|зачем|где|когда|чем|кто|куда|откуда|сколько|расскажи|объясни|поясни|помоги|подскажи)(?:\s|[,!?.]|$)/iu.test(text);
}

function isNoise(text) {
  if (text.length < 3) return true;
  return /^(ok|ок|ага|угу|мм|да|нет|лол|ха+|\+1|👍|🔥|❤️|👎|\.+|!+)$/i.test(text);
}

function analyzeMessage(config, state, message, text) {
  if (!isAllowedChat(config, message.chat.id)) return { skip: true, reason: "chat_not_allowed" };
  if (!state.autoReplyEnabled) return { skip: true, reason: "auto_reply_disabled" };

  const fromId = message.from?.id;
  if (message.from?.is_bot && fromId !== GROUP_ANONYMOUS_BOT_ID && fromId !== CHANNEL_BOT_ID) {
    return { skip: true, reason: "bot_message" };
  }

  if (!text) return { skip: true, reason: "empty_text" };
  if (isNoise(text)) return { skip: true, reason: "noise" };

  const threadKey = getThreadKey(message);
  const threadState = state.threads[threadKey];
  if (threadState?.lastReplyAt && Date.now() - threadState.lastReplyAt < 3000) {
    return { skip: true, reason: "hard_cooldown_dos_protection" };
  }

  if (config.botUsername && message.reply_to_message?.from?.username?.toLowerCase() === config.botUsername) {
    return { skip: false, forceReply: true };
  }

  if (isOwner(config, message.from?.id) || isChannelOwner(config, message.sender_chat)) {
    return { skip: false, forceReply: true };
  }

  if (isDirectAddress(config, text)) {
    return { skip: false, forceReply: true };
  }

  if (isQuestion(text)) {
    return { skip: false, forceReply: false };
  }

  if (threadState?.lastReplyAt && Date.now() - threadState.lastReplyAt < config.threadCooldownMs) {
    return { skip: true, reason: "cooldown" };
  }

  return { skip: false, forceReply: false };
}

module.exports = {
  isDirectAddress,
  isQuestion,
  isNoise,
  analyzeMessage
};