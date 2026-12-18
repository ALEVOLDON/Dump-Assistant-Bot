const { getThreadKey, sanitizeText } = require("./message");

const MAX_RUNTIME_THREADS = 100;

function createThreadStore(config, state) {
  const runtimeHistory = new Map();

  function cleanupRuntimeHistory() {
    while (runtimeHistory.size > MAX_RUNTIME_THREADS) {
      const oldestKey = runtimeHistory.keys().next().value;
      if (oldestKey === undefined) break;
      runtimeHistory.delete(oldestKey);
    }
  }

  function rememberMessage(message, role, text) {
    const key = getThreadKey(message);
    const current = runtimeHistory.get(key) || [];
    current.push({
      role,
      user: role === "assistant" ? "бот" : sanitizeText(message.from?.username || message.from?.first_name || "user"),
      text: sanitizeText(text).slice(0, 300)
    });
    // Refresh insertion order so Map acts as LRU by real activity
    runtimeHistory.delete(key);
    runtimeHistory.set(key, current.slice(-config.recentMessagesLimit));
    cleanupRuntimeHistory();
  }

  function getRecentMessages(message) {
    return runtimeHistory.get(getThreadKey(message)) || [];
  }

  return { runtimeHistory, rememberMessage, getRecentMessages };
}

module.exports = { createThreadStore, MAX_RUNTIME_THREADS };