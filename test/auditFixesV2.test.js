process.env.NODE_ENV = "test";
const { describe, it, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { execFileSync } = require("child_process");

const { createApp } = require("../src/core/server");
const { createGeminiDecision, createOpenAiDecision, createOllamaDecision } = require("../src/llm/providers");
const { isSafeUrl, stripHtml } = require("../src/services/fetcher");
const { htmlToTelegraphNodes } = require("../src/services/telegraph");
const { markdownToHtml } = require("../src/services/rich");
const { trimReply } = require("../src/services/reply");
const { publishToChannel, registerPublishingCallbacks, handleArticleCommand } = require("../src/services/publishing");
const { enqueuePost, processDueQueueItems, acquireQueueItemLock, releaseQueueItemLock } = require("../src/services/queue");
const { registerMessageHandlers } = require("../src/handlers/messages");
const { getGuestWelcomeText, buildGuestMainKeyboard } = require("../src/handlers/onboarding");

function httpRequest(port, { method = "GET", reqPath = "/", headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const payload = body !== null ? Buffer.from(body, "utf8") : null;
    const reqHeaders = { ...headers };
    if (payload && !reqHeaders["Content-Length"]) {
      reqHeaders["Content-Length"] = payload.length;
    }
    const req = http.request({ hostname: "127.0.0.1", port, path: reqPath, method, headers: reqHeaders }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString("utf8")
        });
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe("Full Audit Fixes v2 Regression Tests", () => {
  it("treats empty numeric env vars as fallback and does not hardcode dump_dump in config.js", () => {
    const out = execFileSync(
      process.execPath,
      [
        "-e",
        "const cfg = require('./src/core/config'); console.log(JSON.stringify({ port: cfg.port, maxReplyChars: cfg.maxReplyChars, llmTimeoutMs: cfg.llmTimeoutMs, channelUsername: cfg.channelUsername }));"
      ],
      {
        cwd: path.join(__dirname, ".."),
        env: {
          ...process.env,
          NODE_ENV: "test",
          PORT: "",
          MAX_REPLY_CHARS: "   ",
          LLM_TIMEOUT_MS: "",
          CHANNEL_USERNAME: ""
        },
        encoding: "utf8"
      }
    );
    const parsed = JSON.parse(out.trim().split("\n").pop());
    assert.equal(parsed.port, 3001);
    assert.equal(parsed.maxReplyChars, 260);
    assert.equal(parsed.llmTimeoutMs, 120000);
    assert.equal(parsed.channelUsername, "");
  });

  it("allows OpenRouter slash models for openai, blocks '..' and Gemini slashes, enforces 4096 publish limit, and handles bad JSON", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-audit-v2-api-"));
    const prevBypass = process.env.BYPASS_INIT_DATA_AUTH;
    process.env.BYPASS_INIT_DATA_AUTH = "true";

    const cfg = {
      llmProvider: "openai",
      geminiApiKey: "k-gem",
      openAiApiKey: "k-oa",
      geminiModel: "gemini-3.5-flash-lite",
      geminiPostModel: "gemini-helium",
      geminiPostThinkingLevel: "",
      openAiModel: "gpt-4o-mini",
      ollamaModel: "qwen2.5:3b-instruct",
      activeLlmModel: "gpt-4o-mini",
      maxReplyChars: 260,
      threadCooldownMs: 90000,
      ownerUserIds: [1],
      channelChatId: "-1001234567",
      channelUsername: "mychan",
      appendChannelSignature: true,
      statePath: path.join(tmpDir, "state.json")
    };
    const st = { autoReplyEnabled: true, usage: { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 } };
    const sentTexts = [];
    const bot = {
      api: {
        sendMessage: async (_chatId, text) => {
          sentTexts.push(text);
          return { message_id: 1, chat: { id: -1001234567, username: "mychan" } };
        }
      }
    };

    const app = createApp({ config: cfg, state: st, posts: {}, bot });
    const server = await new Promise((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const { port } = server.address();

    try {
      // 1. OpenRouter model with slash is accepted for openai
      const okOpenRouter = await httpRequest(port, {
        method: "POST",
        reqPath: "/api/settings",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ llmProvider: "openai", activeLlmModel: "deepseek/deepseek-r1:free" })
      });
      assert.equal(okOpenRouter.status, 200);
      assert.equal(cfg.activeLlmModel, "deepseek/deepseek-r1:free");
      assert.equal(okOpenRouter.headers["referrer-policy"], "no-referrer");
      assert.equal(okOpenRouter.headers["x-content-type-options"], "nosniff");

      // 2. Path traversal '..' is rejected even for openai
      const badDots = await httpRequest(port, {
        method: "POST",
        reqPath: "/api/settings",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ llmProvider: "openai", activeLlmModel: "a..b/model" })
      });
      assert.equal(badDots.status, 400);

      // 3. Slash is rejected for gemini
      const badGeminiSlash = await httpRequest(port, {
        method: "POST",
        reqPath: "/api/settings",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ llmProvider: "gemini", activeLlmModel: "foo/bar" })
      });
      assert.equal(badGeminiSlash.status, 400);

      // 4. Malformed JSON returns JSON 400 instead of HTML stack trace
      const badJson = await httpRequest(port, {
        method: "POST",
        reqPath: "/api/settings",
        headers: { "Content-Type": "application/json" },
        body: "{not-valid-json"
      });
      assert.equal(badJson.status, 400);
      assert.equal(JSON.parse(badJson.body).error, "Invalid JSON payload");

      // 5. Publish > 4096 plain text returns 400
      const tooLong = await httpRequest(port, {
        method: "POST",
        reqPath: "/api/publish",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "x".repeat(4200) })
      });
      assert.equal(tooLong.status, 400);

      // 6. Publish valid post appends channel signature
      const okPub = await httpRequest(port, {
        method: "POST",
        reqPath: "/api/publish",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Hello channel" })
      });
      assert.equal(okPub.status, 200);
      assert.ok(sentTexts[0].includes("@mychan"));
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
      process.env.BYPASS_INIT_DATA_AUTH = prevBypass;
    }
  });

  it("uses systemInstruction in Gemini, retries OpenAI without response_format on 400, and raises Ollama num_predict for long-form", async () => {
    const originalFetch = globalThis.fetch;

    try {
      // Gemini systemInstruction check
      let geminiBody = null;
      globalThis.fetch = mock.fn(async (_url, opts) => {
        geminiBody = JSON.parse(opts.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: JSON.stringify({ should_reply: true, reply_text: "ok", reason: "ok" }) }] } }]
          })
        };
      });

      await createGeminiDecision(
        { geminiApiKey: "k", geminiModel: "gemini-3.5-flash-lite", geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta", llmTimeoutMs: 5000 },
        { systemPrompt: "SYS_PROMPT", userPrompt: "USER_PROMPT", forceReply: true }
      );
      assert.ok(geminiBody.systemInstruction.parts[0].text.includes("SYS_PROMPT"));
      assert.equal(geminiBody.contents[0].parts[0].text, "USER_PROMPT");

      // OpenAI fallback without response_format on 400
      let oaCalls = 0;
      const oaBodies = [];
      globalThis.fetch = mock.fn(async (_url, opts) => {
        oaCalls++;
        oaBodies.push(JSON.parse(opts.body));
        if (oaCalls === 1) {
          return { ok: false, status: 400, text: async () => "Unsupported parameter: response_format json_object" };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [{ message: { content: JSON.stringify({ should_reply: true, reply_text: "retried", reason: "ok" }) } }]
          })
        };
      });

      const oaRes = await createOpenAiDecision(
        { openAiApiKey: "k", openAiModel: "deepseek/deepseek-r1:free", openAiBaseUrl: "https://openrouter.ai/api/v1", llmTimeoutMs: 5000 },
        { systemPrompt: "SYS", userPrompt: "USER", forceReply: true }
      );
      assert.equal(oaCalls, 2);
      assert.deepEqual(oaBodies[0].response_format, { type: "json_object" });
      assert.equal(oaBodies[1].response_format, undefined);
      assert.equal(oaRes.result.reply_text, "retried");

      // Ollama raises num_predict for noSuffix long-form posts
      let ollamaBody = null;
      globalThis.fetch = mock.fn(async (_url, opts) => {
        ollamaBody = JSON.parse(opts.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            message: { content: JSON.stringify({ should_reply: true, reply_text: "long post", reason: "ok" }) }
          })
        };
      });

      await createOllamaDecision(
        { ollamaBaseUrl: "http://127.0.0.1:11434", ollamaModel: "qwen2.5:3b-instruct", ollamaNumCtx: 4096, ollamaNumPredict: 200, llmTimeoutMs: 5000 },
        { systemPrompt: "SYS", userPrompt: "USER", forceReply: true, noSuffix: true }
      );
      assert.ok(ollamaBody.options.num_predict >= 2048);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("blocks additional private IPv6 forms and decodes HTML entities in stripHtml", () => {
    assert.equal(isSafeUrl("http://[::7f00:1]/"), false);
    assert.equal(isSafeUrl("http://[::ffff:0:7f00:1]/"), false);
    assert.equal(isSafeUrl("http://[100::1]/"), false);
    assert.equal(isSafeUrl("http://[fec0::1]/"), false);

    const html = '<meta content="A &quot;Quote&quot; &amp; Title" property="og:title"><p>Tom&#39;s &amp; Jerry</p>';
    const stripped = stripHtml(html);
    assert.ok(stripped.includes('ЗАГОЛОВОК: A "Quote" & Title'));
    assert.ok(stripped.includes("Tom's & Jerry"));
  });

  it("converts tg-math, tables, and strips unsafe hrefs cleanly in htmlToTelegraphNodes", () => {
    const html = '<p><tg-math>x &lt; y</tg-math></p><tg-math-block>E = mc^2</tg-math-block><table><tr><th>Col</th></tr><tr><td>Val</td></tr></table><a href="javascript:alert(1)">bad</a>';
    const nodes = htmlToTelegraphNodes(html);
    const json = JSON.stringify(nodes);
    assert.ok(json.includes('"tag":"code"'));
    assert.ok(json.includes('"tag":"pre"'));
    assert.ok(!json.includes("javascript:alert"));
    assert.ok(!json.includes("<tg-math"));
  });

  it("does not host/deploy media to website storage for standard non-rich posts", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-nomedia-host-"));
    const mediaDir = path.join(tmpDir, "media");
    const mockBot = {
      api: {
        getFile: mock.fn(async () => {
          throw new Error("getFile must not be called for standard non-rich posts!");
        }),
        sendPhoto: mock.fn(async () => ({
          message_id: 77,
          chat: { id: -100123, username: "chan" }
        }))
      }
    };
    const cfg = {
      channelChatId: "-100123",
      mediaStorageDir: mediaDir,
      mediaPublicBaseUrl: "https://example.com/media",
      mediaAutoDeploy: true,
      websiteRepoPath: tmpDir
    };

    try {
      const res = await publishToChannel(mockBot, cfg, "Simple post with photo", { photo: [{ file_id: "file_abc" }] });
      assert.equal(res.mediaDeployed, false);
      assert.equal(mockBot.api.getFile.mock.callCount(), 0);
      assert.equal(mockBot.api.sendPhoto.mock.callCount(), 1);
      assert.equal(fs.existsSync(mediaDir), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("respects queue item locks to prevent duplicate publishing", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-queue-lock-"));
    const queuePath = path.join(tmpDir, "queue.json");
    try {
      const entry = enqueuePost(queuePath, {
        postText: "Locked post",
        scheduledAt: new Date(Date.now() - 60_000).toISOString()
      });

      assert.equal(acquireQueueItemLock(entry.id), true);
      assert.equal(acquireQueueItemLock(entry.id), false);

      const mockPublish = mock.fn(async () => ({ postLink: "https://t.me/c/1/1" }));
      const res = await processDueQueueItems({ bot: {}, config: { queuePath }, publishToChannel: mockPublish });
      assert.equal(res.published, 0);
      assert.equal(mockPublish.mock.callCount(), 0);

      releaseQueueItemLock(entry.id);
      const res2 = await processDueQueueItems({ bot: {}, config: { queuePath }, publishToChannel: mockPublish });
      assert.equal(res2.published, 1);
      assert.equal(mockPublish.mock.callCount(), 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("prevents duplicate publishing on concurrent article:pub double-clicks", async () => {
    const originalFetch = globalThis.fetch;
    let createPageCalls = 0;
    const validArticle =
      "# Double Click Test\n" +
      "<!-- image_prompt: Glowing sphere -->\n\n" +
      "Подробный абзац текста для проверки защиты от двойного клика при публикации статьи в Telegram. ".repeat(4) +
      "\n\n#Test";

    globalThis.fetch = mock.fn(async (url) => {
      if (String(url).includes("/createPage")) {
        createPageCalls++;
        await new Promise((r) => setTimeout(r, 40));
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: { url: "https://telegra.ph/Double-Click-Test", path: "Double-Click-Test", title: "Double Click Test" }
          })
        };
      }
      if (String(url).includes("generativelanguage")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: JSON.stringify({ should_reply: true, reply_text: validArticle, reason: "ok" }) }] } }]
          })
        };
      }
      return { ok: false, status: 500, statusText: "no cover", text: async () => "no cover" };
    });

    const callbacks = [];
    const fakeBot = {
      callbackQuery: (re, fn) => callbacks.push({ re, fn }),
      api: {
        sendMessage: mock.fn(async () => ({ message_id: 99, chat: { id: -100123, username: "chan" } })),
        sendPhoto: mock.fn(async () => ({ message_id: 99, chat: { id: -100123, username: "chan" } }))
      }
    };
    const cfg = {
      ownerUserIds: [1],
      channelChatId: "-100123",
      channelUsername: "chan",
      llmProvider: "gemini",
      geminiApiKey: "k",
      geminiModel: "gemini-3.5-flash-lite",
      geminiPostModel: "gemini-helium",
      geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
      imageProvider: "pollinations",
      llmTimeoutMs: 5000,
      articlePreview: true
    };
    const st = { telegraph_access_token: "tok" };
    registerPublishingCallbacks(fakeBot, { config: cfg, state: st });

    let draftId = "";
    const previewCtx = {
      chat: { id: 1 },
      from: { id: 1 },
      reply: async () => ({ message_id: 10 }),
      api: {
        editMessageText: async (_chatId, _msgId, _text, extra) => {
          const btn = (extra?.reply_markup?.inline_keyboard?.flat() || []).find((b) => /^article:pub:/.test(b.callback_data || ""));
          if (btn) draftId = btn.callback_data.split(":")[2];
        }
      }
    };

    try {
      await handleArticleCommand(previewCtx, fakeBot, cfg, { text: "/article Черновик для двойного клика" }, st);
      assert.ok(draftId, "Expected preview draftId");

      const articleHandler = callbacks.find((c) => c.re.test(`article:pub:${draftId}`)).fn;
      const makeCbCtx = () => ({
        from: { id: 1 },
        match: [`article:pub:${draftId}`, "pub", draftId],
        answerCallbackQuery: mock.fn(async () => {}),
        editMessageText: mock.fn(async () => {}),
        reply: mock.fn(async () => {})
      });
      const cb1 = makeCbCtx();
      const cb2 = makeCbCtx();

      await Promise.all([articleHandler(cb1), articleHandler(cb2)]);
      assert.equal(createPageCalls, 1, "Telegraph createPage must be called only once");
      assert.equal(fakeBot.api.sendMessage.mock.callCount(), 1, "Channel announcement must be sent only once");
    } finally {
      globalThis.fetch = originalFetch;
    }

    // Verify trimReply edge cases and isolated rich/standard rendering
    assert.ok(trimReply({ maxReplyChars: 0 }, "Short text").length > 0);
    const trimmedCode = trimReply({ maxReplyChars: 30 }, "Intro text ```js\nconst a = 1234567890;\n```");
    assert.equal((trimmedCode.match(/```/g) || []).length % 2, 0);

    const richHtml = markdownToHtml("# Title\n\nParagraph", true);
    const stdHtml = markdownToHtml("# Title\n\nParagraph", false);
    assert.ok(richHtml.includes("<h1>"));
    assert.ok(stdHtml.includes("<b>Title</b>"));

    // Verify onboarding with empty channelUsername has no hardcoded dump_dump
    const guestText = getGuestWelcomeText("");
    assert.ok(!guestText.includes("dump_dump"));
    const guestKb = buildGuestMainKeyboard("");
    assert.equal(guestKb.inline_keyboard[0].length, 1);

    // Verify regular user photo caption reaches maybeReply
    const handlers = [];
    const msgBot = {
      on: (event, fn) => handlers.push({ event, fn })
    };
    const maybeReply = mock.fn(async () => {});
    registerMessageHandlers(msgBot, {
      config: { ownerUserIds: [1], allowedChatIds: [-100555], allowAllChats: false },
      state: {},
      posts: {},
      maybeReply,
      maybeReplyToPost: async () => {}
    });
    const fallbackHandler = handlers[handlers.length - 1].fn;
    await fallbackHandler({
      chat: { id: -100555, type: "supergroup" },
      message: { chat: { id: -100555 }, from: { id: 42 }, caption: "@bot почему не работает?" }
    });
    assert.equal(maybeReply.mock.callCount(), 1);
  });
});
