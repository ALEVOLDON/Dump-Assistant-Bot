const fs = require("fs");
const https = require("https");
const path = require("path");
const crypto = require("crypto");
const { logger } = require("../core/logger");
const { deployWebsiteFile } = require("./siteDeploy");
const { downloadSafeBinary } = require("./fetcher");

const EXTENSION_BY_MEDIA_TYPE = {
  photo: ".jpg",
  video: ".mp4",
  animation: ".gif",
  document: ".bin"
};

function isMediaStorageConfigured(config) {
  return Boolean(config.mediaStorageDir && config.mediaPublicBaseUrl);
}

const ALLOWED_EXTENSIONS = new Set([
  ".jpg", ".jpeg", ".png", ".webp", ".gif",
  ".mp4", ".webm", ".mov", ".m4v",
  ".mp3", ".ogg", ".wav", ".m4a",
  ".pdf", ".txt", ".md"
]);

function sanitizeExtension(fileName, mediaType) {
  const fromName = path.extname(fileName || "").toLowerCase();
  if (ALLOWED_EXTENSIONS.has(fromName)) {
    return fromName;
  }
  return EXTENSION_BY_MEDIA_TYPE[mediaType] || ".bin";
}

function buildStoredFileName(mediaType, fileName) {
  const now = new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const suffix = crypto.randomBytes(4).toString("hex");
  const ext = sanitizeExtension(fileName, mediaType);
  return path.posix.join("telegram", year, month, `${stamp}-${suffix}${ext}`);
}

function buildPublicMediaUrl(config, storedRelativePath) {
  const base = config.mediaPublicBaseUrl.replace(/\/$/, "");
  const normalized = String(storedRelativePath).replace(/\\/g, "/").replace(/^\/+/, "");
  return `${base}/${normalized}`;
}

function downloadViaHttpsAgent(downloadUrl, agent, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const req = https.get(downloadUrl, { agent, timeout: timeoutMs }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        reject(new Error(`${res.statusCode} ${res.statusMessage || ""}`.trim()));
        return;
      }
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve(Buffer.concat(chunks)));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error(`Timeout after ${timeoutMs}ms`)));
    req.on("error", reject);
  });
}

async function downloadTelegramFile(bot, config, mediaFileId) {
  const file = await bot.api.getFile(mediaFileId);
  const downloadUrl = `https://api.telegram.org/file/bot${config.telegramBotToken}/${file.file_path}`;
  const redact = (msg) => String(msg || "").replaceAll(config.telegramBotToken, "[REDACTED]");

  if (process.env.SOCKS_PROXY) {
    try {
      const { SocksProxyAgent } = require("socks-proxy-agent");
      const agent = new SocksProxyAgent(process.env.SOCKS_PROXY);
      return await downloadViaHttpsAgent(downloadUrl, agent, 30000);
    } catch (err) {
      throw new Error(`Failed to download file from Telegram: ${redact(err.message || err)}`);
    }
  }

  let downloadResponse;
  try {
    downloadResponse = await fetch(downloadUrl, { signal: AbortSignal.timeout(30000) });
  } catch (err) {
    throw new Error(`Failed to download file from Telegram: ${redact(err.message || err)}`);
  }
  if (!downloadResponse.ok) {
    throw new Error(`Failed to download file from Telegram: ${downloadResponse.status} ${downloadResponse.statusText}`);
  }
  const arrayBuffer = await downloadResponse.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function saveMediaBuffer(config, buffer, mediaType, fileName) {
  const relativePath = buildStoredFileName(mediaType, fileName);
  const absolutePath = path.join(config.mediaStorageDir, relativePath);
  await fs.promises.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.promises.writeFile(absolutePath, buffer);
  return { absolutePath, relativePath };
}

async function hostMediaForPost(bot, config, { mediaFileId, mediaType, fileName }) {
  if (!isMediaStorageConfigured(config)) {
    throw new Error("Media storage is not configured (MEDIA_STORAGE_DIR / MEDIA_PUBLIC_BASE_URL)");
  }

  const buffer = await downloadTelegramFile(bot, config, mediaFileId);
  const { absolutePath, relativePath } = await saveMediaBuffer(config, buffer, mediaType, fileName);
  const publicUrl = buildPublicMediaUrl(config, relativePath);

  logger.info(`[Media] Saved ${mediaType} to ${absolutePath}`);

  if (config.mediaAutoDeploy && config.websiteRepoPath) {
    try {
      await deployWebsiteFile(config, absolutePath);
    } catch (deployError) {
      logger.error(`[Media] Auto-deploy failed (non-fatal): ${deployError.message}`);
    }
  }

  return { publicUrl, relativePath, absolutePath };
}

async function hostWebMediaForPost(config, webUrl, mediaType, fileName) {
  if (!isMediaStorageConfigured(config)) {
    throw new Error("Media storage is not configured (MEDIA_STORAGE_DIR / MEDIA_PUBLIC_BASE_URL)");
  }

  const buffer = await downloadSafeBinary(webUrl, config.urlFetchTimeoutMs || 8000);

  const { absolutePath, relativePath } = await saveMediaBuffer(config, buffer, mediaType, fileName);
  const publicUrl = buildPublicMediaUrl(config, relativePath);

  logger.info(`[Media] Saved web media from ${webUrl} to ${absolutePath}`);

  if (config.mediaAutoDeploy && config.websiteRepoPath) {
    try {
      await deployWebsiteFile(config, absolutePath);
    } catch (deployError) {
      logger.error(`[Media] Auto-deploy failed (non-fatal): ${deployError.message}`);
    }
  }

  return { publicUrl, relativePath, absolutePath };
}

module.exports = {
  isMediaStorageConfigured,
  sanitizeExtension,
  buildStoredFileName,
  buildPublicMediaUrl,
  hostMediaForPost,
  hostWebMediaForPost
};