process.env.NODE_ENV = "test";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { sanitizeExtension } = require("../src/services/mediaStorage");
const { markdownToHtml } = require("../src/services/rich");
const { readState, scheduleStateWrite, flushStateWrite } = require("../src/core/state");
const { writeQueue, readQueue, getQueuedPost, enqueuePost, removeQueuedPost } = require("../src/services/queue");
const { parseDecisionJson } = require("../src/llm/parseDecision");
const { isChannelOwner } = require("../src/utils/access");
const { isSafeUrl } = require("../src/services/fetcher");
const { createAuthMiddleware } = require("../src/middleware/auth");
const { storeUsage } = require("../src/services/reply");

describe("Audit Fixes Regression Tests", () => {
  it("blocks dangerous extensions in mediaStorage.sanitizeExtension", () => {
    assert.equal(sanitizeExtension("evil.html", "document"), ".bin");
    assert.equal(sanitizeExtension("xss.svg", "photo"), ".jpg");
    assert.equal(sanitizeExtension("payload.js", "document"), ".bin");
    assert.equal(sanitizeExtension("shell.php", "document"), ".bin");
    assert.equal(sanitizeExtension("cover.webp", "photo"), ".webp");
    assert.equal(sanitizeExtension("clip.mp4", "video"), ".mp4");
    assert.equal(sanitizeExtension("doc.pdf", "document"), ".pdf");
  });

  it("keeps HTML entities escaped inside <tg-math*> tags", () => {
    const html = markdownToHtml("$$a < b && c > d$$", true);
    assert.match(html, /<tg-math-block>.*&lt;.*&amp;&amp;.*&gt;.*<\/tg-math-block>/);
  });

  it("respects defaults.autoReplyEnabled and backs up corrupted state.json", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-audit-state-"));
    try {
      const statePath = path.join(tmpDir, "state.json");
      const fresh = readState(statePath, { autoReplyEnabled: false });
      assert.equal(fresh.autoReplyEnabled, false);

      fs.writeFileSync(statePath, "{not valid json", "utf8");
      const recovered = readState(statePath, { autoReplyEnabled: true });
      assert.equal(recovered.autoReplyEnabled, true);
      const files = fs.readdirSync(tmpDir);
      assert.ok(files.some((f) => f.startsWith("state.json.corrupt.")));

      scheduleStateWrite(statePath, { ...recovered, autoReplyEnabled: false }, 5000);
      flushStateWrite();
      assert.equal(readState(statePath).autoReplyEnabled, false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("supports getQueuedPost and atomic queue writes without losing items", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-audit-queue-"));
    try {
      const queuePath = path.join(tmpDir, "queue.json");
      const entry = enqueuePost(queuePath, { postText: "Hello queue" }, {});
      assert.equal(getQueuedPost(queuePath, entry.id)?.postText, "Hello queue");
      writeQueue(queuePath, readQueue(queuePath));
      assert.equal(removeQueuedPost(queuePath, entry.id)?.id, entry.id);
      assert.equal(getQueuedPost(queuePath, entry.id), null);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("preserves literal \\n and \\t inside code spans in parseDecisionJson", () => {
    const raw = JSON.stringify({
      should_reply: true,
      reply_text: 'Text line\\n```js\nconsole.log("a\\nb");\n```',
      reason: "ok"
    });
    const parsed = parseDecisionJson(raw);
    assert.match(parsed.reply_text, /Text line\n```js/);
    assert.ok(parsed.reply_text.includes('console.log("a\\nb");'));
  });

  it("matches channelChatId in isChannelOwner and blocks expanded IPv6/localhost SSRF", () => {
    assert.equal(isChannelOwner({ channelChatId: "-100123", ownerUserIds: [42] }, { id: -100123, type: "channel" }), true);
    assert.equal(isChannelOwner({ channelChatId: "-100123", ownerUserIds: [42] }, { id: -100999, type: "channel" }), false);
    assert.equal(isSafeUrl("http://localhost./secret"), false);
    assert.equal(isSafeUrl("http://sub.localhost/secret"), false);
    assert.equal(isSafeUrl("http://[febf::1]/"), false);
    assert.equal(isSafeUrl("http://[2002:7f00:1::]/"), false);
  });

  it("rejects future auth_date and guards storeUsage against NaN", () => {
    const crypto = require("crypto");
    const token = "123456:ABCDEF";
    const mw = createAuthMiddleware({ config: { telegramBotToken: token, ownerUserIds: [1] } });
    const futureDate = Math.floor(Date.now() / 1000) + 3600;
    const params = new URLSearchParams({ auth_date: String(futureDate), user: JSON.stringify({ id: 1 }) });
    const dcs = Array.from(params.keys()).sort().map((k) => `${k}=${params.get(k)}`).join("\n");
    const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
    params.set("hash", crypto.createHmac("sha256", secret).update(dcs).digest("hex"));

    let statusCode = 0;
    mw({ headers: { "x-telegram-init-data": params.toString() } }, { status(c) { statusCode = c; return this; }, json() { return this; } }, () => { statusCode = 200; });
    assert.equal(statusCode, 401);

    const st = { usage: { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 } };
    storeUsage(st, { promptTokens: undefined, completionTokens: NaN, totalTokens: 50 });
    assert.equal(st.usage.requests, 1);
    assert.equal(st.usage.promptTokens, 0);
    assert.equal(st.usage.completionTokens, 0);
    assert.equal(st.usage.totalTokens, 50);
  });

  it("validates model names atomically in POST /api/settings", () => {
    const express = require("express");
    const http = require("http");
    const createApiRouter = require("../src/routes/api");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-audit-api-"));
    const prevBypass = process.env.BYPASS_INIT_DATA_AUTH;
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "test";
    process.env.BYPASS_INIT_DATA_AUTH = "true";

    const cfg = {
      llmProvider: "gemini",
      geminiApiKey: "k",
      geminiModel: "gemini-3.5-flash-lite",
      geminiPostModel: "gemini-helium",
      geminiPostThinkingLevel: "medium",
      activeLlmModel: "gemini-3.5-flash-lite",
      maxReplyChars: 260,
      threadCooldownMs: 90000,
      ownerUserIds: [1],
      statePath: path.join(tmpDir, "state.json")
    };
    const st = { autoReplyEnabled: true, usage: { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 } };
    const app = express();
    app.use(express.json());
    app.use("/api", createApiRouter({ config: cfg, state: st, posts: {}, bot: {} }));

    return new Promise((resolve, reject) => {
      const server = app.listen(0, "127.0.0.1", () => {
        const port = server.address().port;
        const body = JSON.stringify({ maxReplyChars: 500, activeLlmModel: "../evil?key=1" });
        const req = http.request({ hostname: "127.0.0.1", port, path: "/api/settings", method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } }, (res) => {
          res.resume();
          res.on("end", () => {
            server.close();
            fs.rmSync(tmpDir, { recursive: true, force: true });
            process.env.BYPASS_INIT_DATA_AUTH = prevBypass;
            process.env.NODE_ENV = prevEnv;
            try {
              assert.equal(res.statusCode, 400);
              assert.equal(cfg.maxReplyChars, 260); // atomic: not mutated on error
              assert.equal(cfg.activeLlmModel, "gemini-3.5-flash-lite");
              resolve();
            } catch (e) { reject(e); }
          });
        });
        req.on("error", reject);
        req.end(body);
      });
    });
  });
});
