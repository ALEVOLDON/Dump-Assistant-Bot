process.env.NODE_ENV = "test";
const { describe, it, mock } = require("node:test");
const assert = require("node:assert/strict");
const {
  parsePcmSampleRate,
  pcmToWavBuffer,
  extractAudioTitle,
  synthesizeSpeechWithGemini
} = require("../src/services/tts");
const {
  handlePostCommand,
  handlePostAudioCommand,
  handleTtsPreviewCommand
} = require("../src/services/publishing");

describe("Gemini TTS Service & /postaudio /tts Commands", () => {
  it("parses PCM sample rate from mimeType with 24000 fallback", () => {
    assert.equal(parsePcmSampleRate("audio/L16;codec=pcm;rate=24000"), 24000);
    assert.equal(parsePcmSampleRate("audio/pcm;rate=16000"), 16000);
    assert.equal(parsePcmSampleRate("audio/pcm"), 24000);
  });

  it("wraps PCM into a valid RIFF/WAVE buffer", () => {
    const pcm = Buffer.alloc(4800, 0);
    const wav = pcmToWavBuffer(pcm, 24000);
    assert.equal(wav.subarray(0, 4).toString("ascii"), "RIFF");
    assert.equal(wav.subarray(8, 12).toString("ascii"), "WAVE");
    assert.equal(wav.readUInt32LE(24), 24000);
    assert.equal(wav.readUInt32LE(40), 4800);
    assert.equal(wav.length, 44 + 4800);
  });

  it("extracts clean audio track title from markdown", () => {
    assert.equal(extractAudioTitle("# 🚀 Большое обновление бота\n\nТекст"), "Большое обновление бота");
    assert.equal(extractAudioTitle("**Новость дня**\nПодробности"), "Новость дня");
    assert.equal(extractAudioTitle(""), "Аудиоверсия поста");
  });

  it("synthesizes speech via Gemini TTS API with x-goog-api-key header", async () => {
    const originalFetch = globalThis.fetch;
    // 1 second of silence at 24kHz 16-bit mono = 48000 bytes
    const fakePcmBase64 = Buffer.alloc(48000, 0).toString("base64");
    let capturedHeaders = null;
    let capturedBody = null;

    globalThis.fetch = mock.fn(async (_url, options) => {
      capturedHeaders = options.headers;
      capturedBody = JSON.parse(options.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: "audio/L16;codec=pcm;rate=24000",
                      data: fakePcmBase64
                    }
                  }
                ]
              }
            }
          ]
        })
      };
    });

    try {
      const res = await synthesizeSpeechWithGemini({
        text: "Тестовая озвучка поста.",
        config: {
          geminiApiKey: "secret-key",
          geminiTtsModel: "gemini-2.5-flash-preview-tts",
          geminiTtsVoice: "Orus"
        }
      });

      assert.equal(capturedHeaders["x-goog-api-key"], "secret-key");
      assert.deepEqual(capturedBody.generationConfig.responseModalities, ["AUDIO"]);
      assert.equal(capturedBody.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, "Orus");
      assert.ok(Buffer.isBuffer(res.buffer));
      assert.ok(res.buffer.length > 100);
      assert.equal(res.durationSec, 1);
      assert.equal(res.voice, "Orus");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("does not intercept /postaudio in handlePostCommand", async () => {
    const handled = await handlePostCommand({}, {}, {}, { text: "/postaudio Привет" });
    assert.equal(handled, false);
  });

  it("handles /postaudioraw by publishing post and attaching silent audio reply", async () => {
    const originalFetch = globalThis.fetch;
    const fakePcmBase64 = Buffer.alloc(48000, 0).toString("base64");

    globalThis.fetch = mock.fn(async (url) => {
      if (String(url).includes("gemini-2.5-flash-preview-tts")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: fakePcmBase64 } }] } }]
          })
        };
      }
      // LLM audio script generation
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ should_reply: true, reply_text: "Короткий разговорный скрипт для озвучки." }) }] } }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 }
        })
      };
    });

    const sentAudioCalls = [];
    const edited = [];
    const ctx = {
      chat: { id: 1 },
      reply: async () => ({ message_id: 10 }),
      api: {
        editMessageText: async (_chatId, _msgId, text) => {
          edited.push(text);
        }
      }
    };
    const bot = {
      api: {
        sendMessage: async () => ({ message_id: 777, chat: { id: -100123, username: "dump_dump" } }),
        sendAudio: async (chatId, file, opts) => {
          sentAudioCalls.push({ chatId, file, opts });
          return { message_id: 778 };
        }
      }
    };
    const config = {
      llmProvider: "gemini",
      geminiApiKey: "test-key",
      geminiModel: "gemini-flash-lite-latest",
      geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
      geminiTtsModel: "gemini-2.5-flash-preview-tts",
      geminiTtsVoice: "Orus",
      llmTimeoutMs: 5000,
      channelChatId: "-100123",
      channelUsername: "dump_dump"
    };

    try {
      const handled = await handlePostAudioCommand(
        ctx,
        bot,
        config,
        { text: "/postaudioraw # 🚀 Тестовый пост\n\nОсновной текст поста." },
        { usage: { requests: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 } }
      );
      assert.equal(handled, true);
      assert.equal(sentAudioCalls.length, 1);
      assert.equal(sentAudioCalls[0].chatId, "-100123");
      assert.equal(sentAudioCalls[0].opts.reply_parameters.message_id, 777);
      assert.equal(sentAudioCalls[0].opts.disable_notification, true);
      assert.equal(sentAudioCalls[0].opts.title, "Тестовый пост");
      assert.equal(sentAudioCalls[0].opts.performer, "@dump_dump");
      assert.ok(edited.at(-1).includes("Аудиоверсия"));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("handles /tts preview command with voice override in DM", async () => {
    const originalFetch = globalThis.fetch;
    const fakePcmBase64 = Buffer.alloc(48000, 0).toString("base64");

    globalThis.fetch = mock.fn(async (url) => {
      if (String(url).includes("gemini-2.5-flash-preview-tts")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: fakePcmBase64 } }] } }]
          })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ should_reply: true, reply_text: "Привет, проверяем голос." }) }] } }],
          usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5, totalTokenCount: 10 }
        })
      };
    });

    const audioReplies = [];
    const ctx = {
      chat: { id: 1 },
      reply: async () => ({ message_id: 20 }),
      replyWithAudio: async (file, opts) => {
        audioReplies.push({ file, opts });
      },
      api: {
        deleteMessage: async () => {}
      }
    };
    const config = {
      llmProvider: "gemini",
      geminiApiKey: "test-key",
      geminiModel: "gemini-flash-lite-latest",
      geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
      geminiTtsModel: "gemini-2.5-flash-preview-tts",
      geminiTtsVoice: "Orus",
      llmTimeoutMs: 5000,
      channelUsername: "dump_dump"
    };

    try {
      const handled = await handleTtsPreviewCommand(
        ctx,
        {},
        config,
        { text: "/tts [voice:Charon] Тестовый текст для проверки." },
        null
      );
      assert.equal(handled, true);
      assert.equal(audioReplies.length, 1);
      assert.ok(audioReplies[0].opts.caption.includes("Charon"));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("skips auto-commenting on bot's own audio version posts", async () => {
    const { createAutoCommentHandler } = require("../src/services/autoComment");
    let called = false;
    const { maybeReplyToPost } = createAutoCommentHandler({
      config: {},
      state: { autoReplyEnabled: true },
      rememberMessage: () => { called = true; },
      trimReply: (_c, t) => t,
      isRecoverableLlmError: () => false,
      storeUsage: () => {}
    });

    await maybeReplyToPost({
      message: {
        message_id: 999,
        audio: { file_id: "abc" },
        caption: "🎧 Аудиоверсия поста"
      }
    });
    assert.equal(called, false);
  });
});
