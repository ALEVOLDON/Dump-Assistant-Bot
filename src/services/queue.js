const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { logger } = require("../core/logger");

function readQueue(queuePath) {
  try {
    if (!queuePath || !fs.existsSync(queuePath)) return [];
    const raw = fs.readFileSync(queuePath, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    logger.warn(`[Queue] Failed to read queue (${err.message}). Returning empty list.`);
    return [];
  }
}

function writeQueue(queuePath, items) {
  const dir = path.dirname(queuePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${queuePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(items, null, 2), "utf8");
  try {
    fs.renameSync(tmpPath, queuePath);
  } catch (err) {
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

function parseSlotTime(slotStr) {
  const match = String(slotStr || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

function getZonedDateParts(date, timeZone) {
  let dtf;
  try {
    dtf = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
  } catch {
    dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
  }
  const parts = {};
  for (const part of dtf.formatToParts(date)) {
    if (part.type !== "literal") {
      parts[part.type] = Number(part.value);
    }
  }
  if (parts.hour === 24) parts.hour = 0;
  return parts;
}

function zonedTimeToUtcDate(year, month, day, hour, minute, timeZone) {
  const targetUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = new Date(targetUtcMs);

  for (let i = 0; i < 3; i++) {
    const p = getZonedDateParts(guess, timeZone);
    const actualAsUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second || 0, 0);
    const diffMs = targetUtcMs - actualAsUtcMs;
    if (diffMs === 0) break;
    guess = new Date(guess.getTime() + diffMs);
  }

  return guess;
}

function computeNextSlot(slots, timeZone = "Europe/Moscow", existingItems = [], now = new Date()) {
  const parsedSlots = (Array.isArray(slots) ? slots : [])
    .map(parseSlotTime)
    .filter(Boolean)
    .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));

  const effectiveSlots = parsedSlots.length > 0
    ? parsedSlots
    : [{ hour: 10, minute: 30 }, { hour: 15, minute: 0 }, { hour: 19, minute: 30 }];

  const minLeadMs = 5 * 60 * 1000;
  const occupiedTimestamps = existingItems
    .map((item) => Date.parse(item.scheduledAt))
    .filter((ts) => Number.isFinite(ts));

  const nowParts = getZonedDateParts(now, timeZone);
  const baseDateUtc = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day));

  for (let dayOffset = 0; dayOffset < 30; dayOffset++) {
    const dayDate = new Date(baseDateUtc.getTime() + dayOffset * 24 * 60 * 60 * 1000);
    const year = dayDate.getUTCFullYear();
    const month = dayDate.getUTCMonth() + 1;
    const day = dayDate.getUTCDate();

    for (const slot of effectiveSlots) {
      const candidate = zonedTimeToUtcDate(year, month, day, slot.hour, slot.minute, timeZone);
      const candidateMs = candidate.getTime();
      if (candidateMs < now.getTime() + minLeadMs) continue;

      const isOccupied = occupiedTimestamps.some((ts) => Math.abs(ts - candidateMs) < 10 * 60 * 1000);
      if (!isOccupied) {
        return candidate;
      }
    }
  }

  return new Date(now.getTime() + 60 * 60 * 1000);
}

function formatSlotForUser(isoString, timeZone = "Europe/Moscow") {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  try {
    const formatted = new Intl.DateTimeFormat("ru-RU", {
      timeZone,
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(date);
    return `${formatted} (${timeZone})`;
  } catch {
    return date.toISOString();
  }
}

function cleanupItemMedia(item) {
  if (item?.coverPath && fs.existsSync(item.coverPath)) {
    try {
      fs.unlinkSync(item.coverPath);
    } catch {}
  }
}

function enqueuePost(queuePathOrConfig, payload = {}, configArg = {}, now = new Date()) {
  const isConfigObj = queuePathOrConfig && typeof queuePathOrConfig === "object";
  const queuePath = isConfigObj ? queuePathOrConfig.queuePath : queuePathOrConfig;
  const config = isConfigObj ? queuePathOrConfig : configArg;
  const { postText, sourceUrl = null, customMedia = null, ownerChatId = null, scheduledAt = null } = payload;

  const items = readQueue(queuePath);
  const id = `q_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
  const slots = config.queueSlots || ["10:30", "15:00", "19:30"];
  const timeZone = config.queueTimezone || "Europe/Moscow";
  const scheduledDate = scheduledAt ? new Date(scheduledAt) : computeNextSlot(slots, timeZone, items, now);

  let serializedMedia = null;
  let coverPath = null;

  if (customMedia) {
    if (customMedia.coverBuffer && Buffer.isBuffer(customMedia.coverBuffer)) {
      const mediaDir = path.join(path.dirname(queuePath), "queue_media");
      if (!fs.existsSync(mediaDir)) {
        fs.mkdirSync(mediaDir, { recursive: true });
      }
      const ext = path.extname(customMedia.fileName || "cover.png") || ".png";
      coverPath = path.join(mediaDir, `${id}${ext}`);
      fs.writeFileSync(coverPath, customMedia.coverBuffer);
      serializedMedia = { fileName: customMedia.fileName || `cover${ext}` };
    } else if (customMedia.ogImage) {
      serializedMedia = { ogImage: customMedia.ogImage };
    }
  }

  const entry = {
    id,
    postText,
    sourceUrl: sourceUrl || null,
    customMedia: serializedMedia,
    coverPath,
    ownerChatId: ownerChatId || null,
    scheduledAt: scheduledDate.toISOString(),
    createdAt: now.toISOString(),
    attempts: 0
  };

  items.push(entry);
  items.sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
  writeQueue(queuePath, items);
  return entry;
}

function listQueue(queuePath) {
  return readQueue(queuePath).sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
}

function getQueuedPost(queuePath, id) {
  const items = readQueue(queuePath);
  return items.find((item) => item.id === id) || null;
}

function removeQueuedPost(queuePath, id, { keepMedia = false } = {}) {
  const items = readQueue(queuePath);
  const target = items.find((item) => item.id === id);
  if (!target) return null;
  if (!keepMedia) {
    cleanupItemMedia(target);
  }
  const remaining = items.filter((item) => item.id !== id);
  writeQueue(queuePath, remaining);
  return target;
}

function removeFromQueue(queuePath, id) {
  return Boolean(removeQueuedPost(queuePath, id));
}

function restoreCustomMedia(item, { cleanup = true } = {}) {
  let customMedia = item?.customMedia ? { ...item.customMedia } : null;
  if (item?.coverPath && fs.existsSync(item.coverPath)) {
    customMedia = {
      ...(customMedia || {}),
      coverBuffer: fs.readFileSync(item.coverPath),
      fileName: customMedia?.fileName || path.basename(item.coverPath)
    };
    if (cleanup) {
      cleanupItemMedia(item);
    }
  }
  return customMedia;
}

function clearQueue(queuePath) {
  const items = readQueue(queuePath);
  for (const item of items) {
    cleanupItemMedia(item);
  }
  writeQueue(queuePath, []);
  return items.length;
}

async function publishQueuedItem(item, { bot, config, publishToChannel }) {
  const customMedia = restoreCustomMedia(item, { cleanup: false });
  return publishToChannel(bot, config, item.postText, null, customMedia, item.sourceUrl);
}

const inFlightQueueIds = new Set();

function acquireQueueItemLock(id) {
  if (!id || inFlightQueueIds.has(id)) return false;
  inFlightQueueIds.add(id);
  return true;
}

function releaseQueueItemLock(id) {
  if (id) inFlightQueueIds.delete(id);
}

function isQueueItemLocked(id) {
  return Boolean(id && inFlightQueueIds.has(id));
}

async function processDueQueueItems({ bot, config, queuePath, publishToChannel, now = new Date() }) {
  const effectiveQueuePath = queuePath || config?.queuePath;
  const items = readQueue(effectiveQueuePath);
  if (items.length === 0) return { published: 0, failed: 0 };

  const due = items.filter((item) => Date.parse(item.scheduledAt) <= now.getTime());
  if (due.length === 0) return { published: 0, failed: 0 };

  let published = 0;
  let failed = 0;

  for (const item of due) {
    if (!acquireQueueItemLock(item.id)) continue;
    try {
      // Re-read before acting so concurrent deletions or early publishes are respected
      if (!readQueue(effectiveQueuePath).some((x) => x.id === item.id)) continue;

      const { postLink } = await publishQueuedItem(item, { bot, config, publishToChannel });
      cleanupItemMedia(item);
      const latest = readQueue(effectiveQueuePath).filter((x) => x.id !== item.id);
      writeQueue(effectiveQueuePath, latest);
      published++;
      logger.info(`[Queue] Published queued post ${item.id}: ${postLink}`);

      if (item.ownerChatId && bot?.api?.sendMessage) {
        await bot.api.sendMessage(
          item.ownerChatId,
          `🕒 Пост из очереди опубликован!\nСсылка: ${postLink}`
        ).catch(() => {});
      }
    } catch (err) {
      failed++;
      const attempts = (item.attempts || 0) + 1;
      logger.error(`[Queue] Failed to publish ${item.id} (attempt ${attempts}): ${err.message}`);

      const latest = readQueue(effectiveQueuePath);
      const latestIdx = latest.findIndex((x) => x.id === item.id);
      if (attempts >= 3) {
        cleanupItemMedia(item);
        if (latestIdx !== -1) {
          latest.splice(latestIdx, 1);
          writeQueue(effectiveQueuePath, latest);
        }
        if (item.ownerChatId && bot?.api?.sendMessage) {
          await bot.api.sendMessage(
            item.ownerChatId,
            `❌ Не удалось опубликовать пост из очереди после 3 попыток (${item.id}):\n${err.message}`
          ).catch(() => {});
        }
      } else if (latestIdx !== -1) {
        latest[latestIdx] = {
          ...latest[latestIdx],
          attempts,
          scheduledAt: new Date(now.getTime() + 10 * 60 * 1000).toISOString()
        };
        writeQueue(effectiveQueuePath, latest);
      }
    } finally {
      releaseQueueItemLock(item.id);
    }
  }

  return { published, failed };
}

function startQueueScheduler({ bot, config, queuePath, publishToChannel, intervalMs = 30000 }) {
  const effectiveQueuePath = queuePath || config?.queuePath;
  let isProcessing = false;

  const tick = async () => {
    if (isProcessing) return;
    isProcessing = true;
    try {
      await processDueQueueItems({ bot, config, queuePath: effectiveQueuePath, publishToChannel });
    } catch (err) {
      logger.error(`[Queue] Scheduler tick error: ${err.message}`);
    } finally {
      isProcessing = false;
    }
  };

  const timer = setInterval(tick, intervalMs);
  if (typeof timer.unref === "function") {
    timer.unref();
  }

  return {
    tick,
    stop() {
      clearInterval(timer);
    }
  };
}

module.exports = {
  readQueue,
  writeQueue,
  parseSlotTime,
  computeNextSlot,
  formatSlotForUser,
  formatScheduledTime: formatSlotForUser,
  enqueuePost,
  listQueue,
  getQueuedPost,
  removeFromQueue,
  removeQueuedPost,
  cleanupItemMedia,
  restoreCustomMedia,
  clearQueue,
  publishQueuedItem,
  processDueQueueItems,
  startQueueScheduler,
  acquireQueueItemLock,
  releaseQueueItemLock,
  isQueueItemLocked
};
