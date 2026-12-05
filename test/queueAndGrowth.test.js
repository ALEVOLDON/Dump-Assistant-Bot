process.env.NODE_ENV = "test";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { describe, it, mock } = require("node:test");
const assert = require("node:assert/strict");

const {
  computeNextSlot,
  enqueuePost,
  readQueue,
  removeQueuedPost,
  clearQueue,
  processDueQueueItems
} = require("../src/services/queue");
const {
  appendChannelSignature,
  buildHabrExportMarkdown,
  getPostModelOverride,
  generatePostFromLinkContent
} = require("../src/services/publishing");

describe("Queue Service & Growth Features", () => {
  it("computes next non-conflicting scheduled slot in target timezone", () => {
    // 2026-12-05 08:00 UTC = 11:00 Europe/Moscow
    const now = new Date("2026-12-05T08:00:00.000Z");
    const slots = ["10:30", "15:00", "19:30"];

    const first = computeNextSlot(slots, "Europe/Moscow", [], now);
    // 15:00 MSK = 12:00 UTC
    assert.equal(first.toISOString(), "2026-12-05T12:00:00.000Z");

    const second = computeNextSlot(slots, "Europe/Moscow", [{ scheduledAt: first.toISOString() }], now);
    // 19:30 MSK = 16:30 UTC
    assert.equal(second.toISOString(), "2026-12-05T16:30:00.000Z");

    const third = computeNextSlot(
      slots,
      "Europe/Moscow",
      [{ scheduledAt: first.toISOString() }, { scheduledAt: second.toISOString() }],
      now
    );
    // Next day 10:30 MSK = 07:30 UTC
    assert.equal(third.toISOString(), "2026-12-06T07:30:00.000Z");
  });

  it("enqueues, lists, publishes due items, and cleans up queue", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dump-queue-test-"));
    const queuePath = path.join(tmpDir, "queue.json");
    const cfg = {
      dataDir: tmpDir,
      queuePath,
      queueSlots: ["10:30", "15:00", "19:30"],
      queueTimezone: "Europe/Moscow"
    };

    try {
      const pastIso = new Date(Date.now() - 60_000).toISOString();
      const entry = enqueuePost(cfg, {
        postText: "# ⚡ Test queued post",
        sourceUrl: "https://example.com/item",
        customMedia: { ogImage: "https://example.com/img.png" },
        ownerChatId: 42,
        scheduledAt: pastIso
      });

      assert.equal(readQueue(queuePath).length, 1);

      const mockPublish = mock.fn(async () => ({ postLink: "https://t.me/dump_dump/999" }));
      const mockBot = {
        api: {
          sendMessage: mock.fn(async () => ({}))
        }
      };

      const res = await processDueQueueItems({
        bot: mockBot,
        config: cfg,
        publishToChannel: mockPublish
      });

      assert.equal(res.published, 1);
      assert.equal(res.failed, 0);
      assert.equal(mockPublish.mock.callCount(), 1);
      assert.equal(mockBot.api.sendMessage.mock.callCount(), 1);
      assert.equal(readQueue(queuePath).length, 0);

      // Enqueue and manually remove / clear
      const e2 = enqueuePost(cfg, { postText: "Second", scheduledAt: new Date(Date.now() + 3600_000).toISOString() });
      assert.ok(removeQueuedPost(queuePath, e2.id));
      enqueuePost(cfg, { postText: "Third", scheduledAt: new Date(Date.now() + 7200_000).toISOString() });
      assert.equal(clearQueue(queuePath), 1);
      assert.equal(readQueue(queuePath).length, 0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("appends channel signature without duplicating", () => {
    const cfg = { appendChannelSignature: true, channelUsername: "dump_dump" };
    const signed = appendChannelSignature("Hello post", cfg);
    assert.equal(signed, "Hello post\n\n📢 @dump_dump");

    // Idempotent
    assert.equal(appendChannelSignature(signed, cfg), signed);

    // Disabled
    assert.equal(appendChannelSignature("Hello post", { appendChannelSignature: false, channelUsername: "dump_dump" }), "Hello post");
  });

  it("builds clean Habr/VC.ru Markdown export with native channel CTA", () => {
    const raw = [
      "# 🚀 Test Guide",
      "",
      "* 🔹 First item",
      "* 🔹 Second item",
      "",
      "<blockquote expandable>Deep details</blockquote>",
      "",
      "#AI #DevTools"
    ].join("\n");

    const exported = buildHabrExportMarkdown(raw, {
      title: "Test Guide",
      channelUsername: "dump_dump",
      articleUrl: "https://telegra.ph/Test-Guide-12-05"
    });

    assert.ok(exported.includes("- First item"));
    assert.ok(exported.includes("> Deep details"));
    assert.ok(!exported.includes("<blockquote"));
    assert.ok(!exported.includes("#AI #DevTools"));
    assert.ok(exported.includes("[@dump_dump](https://t.me/dump_dump)"));
    assert.ok(exported.includes("https://telegra.ph/Test-Guide-12-05"));
  });

  it("uses GEMINI_POST_MODEL override when generating link posts", async () => {
    const originalFetch = globalThis.fetch;
    let requestedUrl = "";

    globalThis.fetch = mock.fn(async (url) => {
      requestedUrl = String(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      should_reply: true,
                      reply_text: "# ⚡ Post with stronger model",
                      reason: "ok"
                    })
                  }
                ]
              }
            }
          ]
        })
      };
    });

    const mockConfig = {
      llmProvider: "gemini",
      geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
      geminiModel: "gemini-flash-lite-latest",
      geminiPostModel: "gemini-2.5-flash",
      geminiApiKey: "fake-key",
      llmTimeoutMs: 5000
    };

    try {
      assert.equal(getPostModelOverride(mockConfig), "gemini-2.5-flash");
      const text = await generatePostFromLinkContent(mockConfig, "https://example.com", "Some content");
      assert.equal(text, "# ⚡ Post with stronger model");
      assert.ok(requestedUrl.includes("/models/gemini-2.5-flash:generateContent"), `Expected gemini-2.5-flash in URL, got: ${requestedUrl}`);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
