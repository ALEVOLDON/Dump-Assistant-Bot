const fs = require("fs");
const path = require("path");
const { logger } = require("./logger");

const DEFAULT_STATE = {
  autoReplyEnabled: true,
  ephemeralRepliesEnabled: false,
  usage: {
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0
  },
  threads: {},
  history: {},
  relayTargets: {}
};

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function readState(filePath, defaults = {}) {
  ensureDir(filePath);
  const baseDefault = {
    ...structuredClone(DEFAULT_STATE),
    ...(defaults && typeof defaults === "object" ? defaults : {})
  };

  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(baseDefault, null, 2));
    return baseDefault;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const safeParsed = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    const isPlainObj = (v) => Boolean(v && typeof v === "object" && !Array.isArray(v));
    return {
      ...baseDefault,
      ...safeParsed,
      usage: {
        ...structuredClone(DEFAULT_STATE).usage,
        ...(isPlainObj(safeParsed.usage) ? safeParsed.usage : {})
      },
      threads: isPlainObj(safeParsed.threads) ? safeParsed.threads : {},
      history: isPlainObj(safeParsed.history) ? safeParsed.history : {},
      relayTargets: isPlainObj(safeParsed.relayTargets) ? safeParsed.relayTargets : {}
    };
  } catch (error) {
    logger.error(`[State] Corrupted state file ${filePath} (${error.message}). Backing up and resetting.`);
    try {
      fs.copyFileSync(filePath, `${filePath}.corrupt.${Date.now()}`);
    } catch {}
    fs.writeFileSync(filePath, JSON.stringify(baseDefault, null, 2));
    return baseDefault;
  }
}

function writeState(filePath, state) {
  ensureDir(filePath);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2));
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {}
    throw err;
  }
}

let writeTimer = null;
let pendingPath = null;
let pendingState = null;

function scheduleStateWrite(filePath, state, delayMs = 500) {
  pendingPath = filePath;
  pendingState = state;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    const targetPath = pendingPath;
    const targetState = pendingState;
    writeTimer = null;
    pendingPath = null;
    pendingState = null;
    if (!targetPath || !targetState) return;
    try {
      writeState(targetPath, targetState);
    } catch (err) {
      logger.error("[State] Failed to write state:", err.message);
    }
  }, delayMs);
  if (typeof writeTimer.unref === "function") {
    writeTimer.unref();
  }
}

function flushStateWrite() {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  const targetPath = pendingPath;
  const targetState = pendingState;
  pendingPath = null;
  pendingState = null;
  if (targetPath && targetState) {
    writeState(targetPath, targetState);
  }
}

module.exports = {
  readState,
  writeState,
  scheduleStateWrite,
  flushStateWrite
};
