const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  extractUrls,
  isSafeUrl,
  stripHtml,
  extractOgImage,
  extractYoutubeDescriptionFromHtml,
  fetchUrlMetadata,
  parseFxTwitterResponse,
  parseVxTwitterResponse
} = require("../src/services/fetcher");

describe("extractUrls", () => {
  it("extracts unique http(s) links", () => {
    const text = "Смотри https://example.com/a и http://test.org/page";
    assert.deepEqual(extractUrls(text), [
      "https://example.com/a",
      "http://test.org/page"
    ]);
  });

  it("limits to three urls", () => {
    const text = [
      "https://a.com/1",
      "https://b.com/2",
      "https://c.com/3",
      "https://d.com/4"
    ].join(" ");
    assert.equal(extractUrls(text).length, 3);
  });
});

describe("isSafeUrl", () => {
  it("blocks localhost and private networks", () => {
    assert.equal(isSafeUrl("http://localhost/admin"), false);
    assert.equal(isSafeUrl("http://127.0.0.1/"), false);
    assert.equal(isSafeUrl("http://192.168.1.1/"), false);
    assert.equal(isSafeUrl("file:///etc/passwd"), false);
  });

  it("allows public https urls", () => {
    assert.equal(isSafeUrl("https://example.com/article"), true);
  });
});

describe("stripHtml", () => {
  it("extracts title and description metadata", () => {
    const html = `
      <html>
        <head>
          <title>Test Page</title>
          <meta name="description" content="Short summary" />
        </head>
        <body><p>Hello world</p></body>
      </html>
    `;
    const text = stripHtml(html);
    assert.match(text, /ЗАГОЛОВОК: Test Page/);
    assert.match(text, /ОПИСАНИЕ: Short summary/);
    assert.match(text, /Hello world/);
  });
});

describe("extractOgImage", () => {
  it("extracts og:image", () => {
    const html = `<html><head><meta property="og:image" content="https://example.com/cover.jpg" /></head></html>`;
    assert.equal(extractOgImage(html), "https://example.com/cover.jpg");
  });

  it("extracts twitter:image as fallback", () => {
    const html = `<html><head><meta name="twitter:image" content="https://example.com/tw-cover.png" /></head></html>`;
    assert.equal(extractOgImage(html), "https://example.com/tw-cover.png");
  });

  it("decodes HTML entities in og:image content", () => {
    const html = `<html><head><meta property="og:image" content="https://example.com/cover?a=1&amp;b=2" /></head></html>`;
    assert.equal(extractOgImage(html), "https://example.com/cover?a=1&b=2");
  });

  it("returns null if no image meta tags", () => {
    const html = `<html><head><title>No Image</title></head></html>`;
    assert.equal(extractOgImage(html), null);
  });

  it("extracts og:image with single quotes and name attribute", () => {
    const html = `<html><head><meta name='og:image' content='https://example.com/cover2.jpg' /></head></html>`;
    assert.equal(extractOgImage(html), "https://example.com/cover2.jpg");
  });

  it("extracts og:image when content attribute comes before property attribute", () => {
    const html = `<html><head><meta content="https://example.com/cover3.jpg" property="og:image" /></head></html>`;
    assert.equal(extractOgImage(html), "https://example.com/cover3.jpg");
  });

  it("extracts twitter:image:src", () => {
    const html = `<html><head><meta name="twitter:image:src" content="https://example.com/cover4.jpg" /></head></html>`;
    assert.equal(extractOgImage(html), "https://example.com/cover4.jpg");
  });

  it("extracts og:image with spaces around equals and unquoted attributes", () => {
    const html = `<html><head><meta property = og:image content = https://example.com/cover5.jpg ></head></html>`;
    assert.equal(extractOgImage(html), "https://example.com/cover5.jpg");
  });

  it("extracts og:image when meta tag has multiple extra attributes", () => {
    const html = `<html><head><meta class="meta-tag" property="og:image" data-test="123" content="https://example.com/cover6.jpg" /></head></html>`;
    assert.equal(extractOgImage(html), "https://example.com/cover6.jpg");
  });

  it("extracts twitter:image:url and value attribute", () => {
    const html = `<html><head><meta name="twitter:image:url" value="https://example.com/cover7.jpg" /></head></html>`;
    assert.equal(extractOgImage(html), "https://example.com/cover7.jpg");
  });

  it("extracts image from JSON-LD schema", () => {
    const html = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","image":"https://example.com/jsonld-cover.jpg"}</script></head></html>`;
    assert.equal(extractOgImage(html), "https://example.com/jsonld-cover.jpg");
  });
});

describe("parseFxTwitterResponse", () => {
  it("extracts quoted tweet text and video thumbnail instead of mp4 url", () => {
    const payload = {
      tweet: {
        author: { name: "Elon Musk", screen_name: "elonmusk" },
        text: "Yes",
        created_at: "Sat Nov 28 01:38:05 +0000 2026",
        likes: 66311,
        retweets: 7409,
        quote: {
          author: { name: "MeanHash", screen_name: "MeanHash" },
          text: "This is actually bonkers.\n\nAre we in the singularity? ",
          media: {
            all: [
              {
                type: "video",
                url: "https://video.twimg.com/amplify_video/123/vid.mp4?tag=29",
                thumbnail_url: "https://pbs.twimg.com/amplify_video_thumb/123/img/thumb.jpg"
              }
            ],
            videos: [
              {
                type: "video",
                url: "https://video.twimg.com/amplify_video/123/vid_1080p.mp4?tag=29",
                thumbnail_url: "https://pbs.twimg.com/amplify_video_thumb/123/img/thumb.jpg",
                variants: [
                  { url: "https://video.twimg.com/123/pl.m3u8", bitrate: 0, content_type: "application/x-mpegURL" },
                  { url: "https://video.twimg.com/123/270p.mp4", bitrate: 256000, content_type: "video/mp4" },
                  { url: "https://video.twimg.com/123/360p.mp4", bitrate: 832000, content_type: "video/mp4" },
                  { url: "https://video.twimg.com/123/1080p.mp4", bitrate: 10368000, content_type: "video/mp4" }
                ]
              }
            ]
          }
        }
      }
    };

    const result = parseFxTwitterResponse(payload);
    assert.ok(result);
    assert.match(result.text, /АВТОР: Elon Musk \(@elonmusk\)/);
    assert.match(result.text, /ТЕКСТ:\nYes/);
    assert.match(result.text, /ЦИТИРУЕМЫЙ ТВИТ \(MeanHash \(@MeanHash\)\):\nThis is actually bonkers\./);
    assert.equal(result.ogImage, "https://pbs.twimg.com/amplify_video_thumb/123/img/thumb.jpg");
    assert.equal(result.videoUrl, "https://video.twimg.com/123/360p.mp4");
  });

  it("extracts card title, description and image", () => {
    const payload = {
      tweet: {
        author: { name: "OpenAI", screen_name: "OpenAI" },
        text: "Introducing a new model",
        card: {
          title: "New Model Release",
          description: "Faster and more capable",
          image: { url: "https://example.com/card.png" }
        }
      }
    };

    const result = parseFxTwitterResponse(payload);
    assert.match(result.text, /КАРТОЧКА:\nNew Model Release\nFaster and more capable/);
    assert.equal(result.ogImage, "https://example.com/card.png");
  });
});

describe("parseVxTwitterResponse", () => {
  it("extracts qrt text and video thumbnail without picking mp4", () => {
    const payload = {
      user_name: "Elon Musk",
      user_screen_name: "elonmusk",
      text: "Yes",
      likes: 100,
      retweets: 10,
      qrt: {
        user_name: "MeanHash",
        user_screen_name: "MeanHash",
        text: "Quoted context here",
        mediaURLs: ["https://video.twimg.com/vid.mp4"],
        media_extended: [
          {
            type: "video",
            url: "https://video.twimg.com/vid.mp4",
            thumbnail_url: "https://pbs.twimg.com/thumb.jpg"
          }
        ]
      }
    };

    const result = parseVxTwitterResponse(payload);
    assert.ok(result);
    assert.match(result.text, /ЦИТИРУЕМЫЙ ТВИТ \(MeanHash \(@MeanHash\)\):\nQuoted context here/);
    assert.equal(result.ogImage, "https://pbs.twimg.com/thumb.jpg");
    assert.equal(result.videoUrl, "https://video.twimg.com/vid.mp4");
  });
});

describe("createGeminiDecision inlineMedia", () => {
  it("attaches inlineData parts when inlineMedia is provided", async () => {
    const { createGeminiDecision } = require("../src/llm/providers");
    const originalFetch = global.fetch;
    let capturedBody = null;

    global.fetch = async (_url, options) => {
      capturedBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ should_reply: true, reply_text: "# Test", reason: "ok" }) }] } }],
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, totalTokens: 120 }
        })
      };
    };

    try {
      const res = await createGeminiDecision(
        {
          geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
          geminiModel: "gemini-flash-lite-latest",
          geminiApiKey: "test-key",
          llmTimeoutMs: 5000
        },
        {
          systemPrompt: "System",
          userPrompt: "User",
          forceReply: true,
          noSuffix: true,
          inlineMedia: { mimeType: "video/mp4", data: "AAAA" }
        }
      );

      assert.equal(res.result.reply_text, "# Test");
      assert.equal(capturedBody.contents[0].parts.length, 2);
      assert.deepEqual(capturedBody.contents[0].parts[1], {
        inlineData: { mimeType: "video/mp4", data: "AAAA" }
      });
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("attaches fileData part for YouTube fileUri and enforces forceReply with noSuffix", async () => {
    const { createGeminiDecision } = require("../src/llm/providers");
    const originalFetch = global.fetch;
    let capturedBody = null;

    global.fetch = async (_url, options) => {
      capturedBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ should_reply: true, reply_text: "# YT Post", reason: "ok" }) }] } }],
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, totalTokens: 120 }
        })
      };
    };

    try {
      const res = await createGeminiDecision(
        {
          geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
          geminiModel: "gemini-flash-lite-latest",
          geminiApiKey: "test-key",
          llmTimeoutMs: 5000
        },
        {
          systemPrompt: "System",
          userPrompt: "User",
          forceReply: true,
          noSuffix: true,
          inlineMedia: { fileUri: "https://www.youtube.com/watch?v=gElkX5ng69E", mimeType: "video/*" }
        }
      );

      assert.equal(res.result.reply_text, "# YT Post");
      assert.match(capturedBody.systemInstruction.parts[0].text, /should_reply ДОЛЖЕН быть true/);
      assert.equal(capturedBody.contents[0].parts[0].text, "User");
      assert.deepEqual(capturedBody.contents[0].parts[1], {
        fileData: { fileUri: "https://www.youtube.com/watch?v=gElkX5ng69E", mimeType: "video/*" }
      });
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe("extractYoutubeDescriptionFromHtml", () => {
  it("extracts shortDescription from YouTube watch page JSON", () => {
    const html = `<script>var ytInitialPlayerResponse = {"videoDetails":{"shortDescription":"Line 1\\nLine 2 \\"quoted\\""}};</script>`;
    assert.equal(extractYoutubeDescriptionFromHtml(html), 'Line 1\nLine 2 "quoted"');
  });

  it("falls back to meta description when shortDescription is absent", () => {
    const html = `<html><head><meta name="description" content="Fallback &amp; summary" /></head></html>`;
    assert.equal(extractYoutubeDescriptionFromHtml(html), "Fallback & summary");
  });
});
