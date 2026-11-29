const fs = require("fs");
const path = require("path");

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

function readState(filePath) {
  ensureDir(filePath);

  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(DEFAULT_STATE, null, 2));
    return structuredClone(DEFAULT_STATE);
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      usage: {
        ...structuredClone(DEFAULT_STATE).usage,
        ...(parsed.usage || {})
      },
      threads: parsed.threads || {},
      history: parsed.history || {},
      relayTargets: parsed.relayTargets || {}
    };
  } catch (error) {
    fs.writeFileSync(filePath, JSON.stringify(DEFAULT_STATE, null, 2));
    return structuredClone(DEFAULT_STATE);
  }
}

function writeState(filePath, state) {
  ensureDir(filePath);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2));
  try {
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
    writeTimer = null;
    try {
      writeState(pendingPath, pendingState);
    } catch (err) {
      console.error("[State] Failed to write state:", err.message);
    }
  }, delayMs);
}

function flushStateWrite() {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  if (pendingPath && pendingState) {
    writeState(pendingPath, pendingState);
  }
}

module.exports = {
  readState,
  writeState,
  scheduleStateWrite,
  flushStateWrite
};
