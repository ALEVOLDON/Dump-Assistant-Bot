const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  extractUrls,
  isSafeUrl,
  stripHtml,
  extractOgImage,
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
                url: "https://video.twimg.com/amplify_video/123/vid.mp4?tag=29",
                thumbnail_url: "https://pbs.twimg.com/amplify_video_thumb/123/img/thumb.jpg"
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
  });
});
