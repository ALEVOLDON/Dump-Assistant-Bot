const { InlineKeyboard } = require("grammy");
const { isOwner } = require("../utils/access");
const { writeState } = require("../core/state");
const { readQueue, clearQueue, formatScheduledTime } = require("../services/queue");

function registerCommands(bot, { config, state, posts }) {
  bot.command("status", async (ctx) => {
    if (!isOwner(config, ctx.from?.id)) return;
    const u = state.usage;
    await ctx.reply([
      `auto_reply: ${state.autoReplyEnabled ? "on" : "off"}`,
      `ephemeral_replies: ${state.ephemeralRepliesEnabled ? "on" : "off"}`,
      `provider: ${config.llmProvider}`,
      `model: ${config.activeLlmModel}`,
      `post_model: ${config.geminiPostModel || config.activeLlmModel}`,
      `queue_items: ${readQueue(config.queuePath).length}`,
      `queue_slots: ${(config.queueSlots || []).join(", ")} (${config.queueTimezone || "Europe/Moscow"})`,
      `requests: ${u.requests}`,
      `tokens_total: ${u.totalTokens}`,
      `posts_cached: ${Object.keys(posts.cache).length}`
    ].join("\n"));
  });

  bot.command("on", async (ctx) => {
    if (!isOwner(config, ctx.from?.id)) return;
    state.autoReplyEnabled = true;
    writeState(config.statePath, state);
    await ctx.reply("Автоответы включены.");
  });

  bot.command("off", async (ctx) => {
    if (!isOwner(config, ctx.from?.id)) return;
    state.autoReplyEnabled = false;
    writeState(config.statePath, state);
    await ctx.reply("Автоответы выключены.");
  });

  bot.command("ephemeral", async (ctx) => {
    if (!isOwner(config, ctx.from?.id)) return;
    const arg = (ctx.message?.text || "").trim().split(/\s+/)[1]?.toLowerCase();
    if (arg === "on") {
      state.ephemeralRepliesEnabled = true;
      writeState(config.statePath, state);
      await ctx.reply("Приватные ответы в группе включены.");
    } else if (arg === "off") {
      state.ephemeralRepliesEnabled = false;
      writeState(config.statePath, state);
      await ctx.reply("Приватные ответы в группе выключены.");
    } else {
      await ctx.reply(`Приватные ответы в группе: ${state.ephemeralRepliesEnabled ? "on" : "off"}\nИспользуйте '/ephemeral on' или '/ephemeral off' для изменения.`);
    }
  });

  bot.command("usage", async (ctx) => {
    if (!isOwner(config, ctx.from?.id)) return;
    await ctx.reply(JSON.stringify(state.usage, null, 2));
  });

  bot.command("chatid", async (ctx) => {
    if (!isOwner(config, ctx.from?.id)) return;
    const threadId = ctx.message?.message_thread_id || 0;
    await ctx.reply([
      `chat_id: ${ctx.chat.id}`,
      `chat_type: ${ctx.chat.type}`,
      `thread_id: ${threadId}`
    ].join("\n"));
  });

  bot.command("queue", async (ctx) => {
    if (!isOwner(config, ctx.from?.id)) return;
    const arg = (ctx.message?.text || "").trim().split(/\s+/)[1]?.toLowerCase();

    if (arg === "clear") {
      const removedCount = clearQueue(config.queuePath);
      await ctx.reply(`🗑 Очередь очищена (удалено постов: ${removedCount}).`);
      return;
    }

    const items = readQueue(config.queuePath);
    if (items.length === 0) {
      await ctx.reply(
        `🕒 Очередь пуста.\nСлоты публикации: ${(config.queueSlots || []).join(", ")} (${config.queueTimezone || "Europe/Moscow"}).`
      );
      return;
    }

    const lines = [
      `🕒 <b>Очередь публикаций (${items.length}):</b>`,
      `Слоты: <code>${(config.queueSlots || []).join(", ")}</code> (${config.queueTimezone || "Europe/Moscow"})`,
      ""
    ];
    const kb = new InlineKeyboard();
    items.slice(0, 8).forEach((item, idx) => {
      const when = formatScheduledTime(item.scheduledAt, config.queueTimezone);
      const firstLine = (item.postText || "").split("\n")[0].replace(/^[#*`_\s]+/, "").slice(0, 55);
      const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      lines.push(`${idx + 1}. <code>${esc(when)}</code> — ${esc(firstLine)}`);
      kb.text(`🚀 #${idx + 1}`, `queue:pub:${item.id}`).text(`🗑 #${idx + 1}`, `queue:del:${item.id}`).row();
    });
    lines.push("", "Очистить всё: <code>/queue clear</code>");

    await ctx.reply(lines.join("\n"), { parse_mode: "HTML", reply_markup: kb });
  });
}

module.exports = { registerCommands };