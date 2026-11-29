process.env.NODE_ENV = "test";
const { describe, it, mock } = require("node:test");
const assert = require("node:assert/strict");
const { parseDecisionJson } = require("../src/llm/parseDecision");
const { isSafeUrl } = require("../src/services/fetcher");
const { formatAuditMessage } = require("../src/handlers/onboarding");
const { buildArticleAnnouncement, handlePostCommand } = require("../src/services/publishing");
const { getOrCreateTelegraphToken } = require("../src/services/telegraph");

describe("Regression tests for bug fixes", () => {
  it("parseDecisionJson returns invalid_json for non-object JSON values", () => {
    for (const input of ["null", "123", '"hello"', "[1, 2, 3]"]) {
      const res = parseDecisionJson(input);
      assert.equal(res.should_reply, false);
      assert.equal(res.reason, "invalid_json");
    }
  });

  it("isSafeUrl blocks hex-encoded IPv4-mapped IPv6 loopback and private addresses", () => {
    assert.equal(isSafeUrl("http://[::ffff:7f00:1]/admin"), false);
    assert.equal(isSafeUrl("http://[::ffff:a00:1]/internal"), false);
    assert.equal(isSafeUrl("http://[::ffff:c0a8:101]/"), false);
  });

  it("formatAuditMessage escapes HTML entities and preserves underscores safely", () => {
    const msg = formatAuditMessage(
      { id: 42, username: "test_user_name" },
      "Check <script>&alert(1)</script> *bold* _italic_",
      "Sent <hint>"
    );
    assert.ok(msg.includes("@test_user_name"));
    assert.ok(msg.includes("&lt;script&gt;&amp;alert(1)&lt;/script&gt;"));
    assert.ok(msg.includes("Sent &lt;hint&gt;"));
    assert.ok(msg.includes("<i>Чтобы ответить"));
  });

  it("buildArticleAnnouncement escapes HTML in title and renders markdown in teaser", () => {
    const { post } = buildArticleAnnouncement(
      {
        title: "C++ <vector> & Smart Pointers",
        teaser: "Изучаем **std::unique_ptr** и `A < B`.",
        hashtags: "#CPP #Tech"
      },
      "https://telegra.ph/Test-01-01"
    );
    assert.ok(post.includes("C++ &lt;vector&gt; &amp; Smart Pointers"));
    assert.ok(post.includes("<strong>std::unique_ptr</strong>"));
    assert.ok(post.includes("<code>A &lt; B</code>"));
  });

  it("getOrCreateTelegraphToken works when state is null", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mock.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        result: { access_token: "tok_null_state", auth_url: "https://edit.telegra.ph/auth" }
      })
    }));

    try {
      const token = await getOrCreateTelegraphToken({ channelUsername: "test_chan" }, null);
      assert.equal(token, "tok_null_state");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("handlePostCommand routes posts >3800 chars to article mode and publishes", async () => {
    const originalFetch = globalThis.fetch;
    const longDraft = "# Long Title\n\n" + "Абзац текста для длинной статьи. ".repeat(140);
    assert.ok(longDraft.length > 3800);

    globalThis.fetch = mock.fn(async (url) => {
      if (String(url).includes("api.telegra.ph/createPage")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: {
              url: "https://telegra.ph/Long-Title-01-01",
              path: "Long-Title-01-01",
              title: "Long Title"
            }
          })
        };
      }
      // Fail image generation quickly so test stays fast & deterministic
      return {
        ok: false,
        status: 500,
        statusText: "Mocked failure",
        text: async () => "Mocked failure"
      };
    });

    const replies = [];
    const edited = [];
    const sentMessages = [];

    const ctx = {
      chat: { id: 100 },
      reply: async (text) => {
        replies.push(text);
        return { message_id: replies.length };
      },
      api: {
        editMessageText: async (_chatId, _msgId, text) => {
          edited.push(text);
        }
      }
    };

    const bot = {
      api: {
        sendMessage: async (_chatId, text) => {
          sentMessages.push(text);
          return { message_id: 55, chat: { id: -10012345, username: "testchan" } };
        }
      }
    };

    const config = {
      channelChatId: "-10012345",
      channelUsername: "testchan",
      imageProvider: "pollinations"
    };

    const state = { telegraph_access_token: "existing_token" };
    const msg = { text: `/postraw ${longDraft}` };

    try {
      const handled = await handlePostCommand(ctx, bot, config, msg, state);
      assert.equal(handled, true);
      assert.ok(replies.some((r) => r.includes("Автоматически публикую его как статью")));
      assert.equal(sentMessages.length, 1);
      assert.ok(sentMessages[0].includes("https://telegra.ph/Long-Title-01-01"));
      assert.ok(edited.some((e) => e.includes("Статья успешно опубликована")));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
