/**
 * fetcher.js — загрузка и извлечение текста из URL.
 * Используется для получения контекста ссылок из постов и комментариев.
 */

const dns = require("dns");
const http = require("http");
const https = require("https");
const net = require("net");
const zlib = require("zlib");
const { promisify } = require("util");
const dnsLookup = promisify(dns.lookup);

const MAX_TEXT_LENGTH = 2500; // символов из страницы
const MAX_RESPONSE_BYTES = 2_000_000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

/** Вытащить ссылки из текста */
function extractUrls(text) {
  const matches = (text || "").match(/https?:\/\/[^\s<>"'()]+/g) || [];
  return [...new Set(matches)].slice(0, 3); // не более 3 ссылок
}

/** Очистить HTML от тегов и мусора, оставить текст + вытянуть title/description/author */
function stripHtml(html) {
  // Вытягиваем Title (обычный или OG)
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const ogTitleMatch =
    html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i) ||
    html.match(/<meta[^>]*content=["']([\s\S]*?)["'][^>]*property=["']og:title["'][^>]*>/i);
  const decodeBasic = (s) => String(s || "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
  const title = decodeBasic(ogTitleMatch?.[1] || titleMatch?.[1] || "").trim();

  // Вытягиваем Meta Description
  const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i) ||
                   html.match(/<meta[^>]*content=["']([\s\S]*?)["'][^>]*name=["']description["'][^>]*>/i) ||
                   html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i) ||
                   html.match(/<meta[^>]*content=["']([\s\S]*?)["'][^>]*property=["']og:description["'][^>]*>/i);
  const description = decodeBasic(descMatch?.[1] || "").trim();

  // Вытягиваем автора/канал (часто в itemprop="name" или og:site_name)
  const authorMatch = html.match(/<meta[^>]*itemprop=["']name["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i) ||
                     html.match(/<meta[^>]*property=["']og:site_name["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i);
  const author = decodeBasic(authorMatch?.[1] || "").trim();

  const cleanBody = decodeBasic(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s{2,}/g, " ")
    .trim();

  let context = "";
  if (title) context += `ЗАГОЛОВОК: ${title}\n`;
  if (author) context += `АВТОР/КАНАЛ: ${author}\n`;
  if (description) context += `ОПИСАНИЕ: ${description}\n`;
  
  return (context + "\n" + cleanBody).trim();
}

function isPrivateIpv4(ip) {
  const parts = ip.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }

  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function normalizeIpv6(ip) {
  return ip.toLowerCase().replace(/^\[|\]$/g, "");
}

function isPrivateIpv6(ip) {
  const normalized = normalizeIpv6(ip);

  // Dotted IPv4-mapped (::ffff:127.0.0.1), SIIT (::ffff:0:127.0.0.1), or IPv4-compatible (::127.0.0.1)
  const mappedIpv4 = normalized.match(/^::(?:ffff:(?:0:)?)?(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mappedIpv4) return isPrivateIpv4(mappedIpv4[1]);

  // Hex-encoded IPv4-mapped (::ffff:7f00:1), SIIT (::ffff:0:7f00:1), or IPv4-compatible (::7f00:1)
  const mappedHex = normalized.match(/^::(?:ffff:(?:0:)?)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isPrivateIpv4(ipv4);
  }

  return (
    normalized === "::1" ||
    normalized === "::" ||
    /^(?:0{1,4}:){7}0{0,3}[01]$/.test(normalized) ||
    /^0?100::/.test(normalized) ||
    normalized.startsWith("64:ff9b:") ||
    /^fe[89ab][0-9a-f]?:/i.test(normalized) ||
    /^fe[c-f][0-9a-f]:/i.test(normalized) ||
    normalized.startsWith("2001:db8:") ||
    normalized.startsWith("2002:") ||
    /^f[cd][0-9a-f]{2}:/i.test(normalized) ||
    /^ff[0-9a-f]{2}:/i.test(normalized)
  );
}

function isPrivateIpAddress(ip) {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateIpv4(ip);
  if (family === 6) return isPrivateIpv6(ip);
  return true;
}

/** Проверка URL на безопасность (SSRF защита) */
function isSafeUrl(urlString) {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return false;

    const hostIpFamily = net.isIP(host);
    if (hostIpFamily) {
      return !isPrivateIpAddress(host);
    }

    return true;
  } catch {
    return false;
  }
}

/** Резолвим хост и возвращаем только безопасные IP */
async function resolveSafeAddresses(hostname) {
  const normalizedHost = String(hostname || "").replace(/^\[|\]$/g, "");
  const hostIpFamily = net.isIP(normalizedHost);
  if (hostIpFamily) {
    return isPrivateIpAddress(normalizedHost) ? [] : [normalizedHost];
  }

  try {
    const addresses = await dnsLookup(hostname, { all: true, verbatim: true });
    if (!addresses.length) return [];

    // Если домен резолвится хотя бы в один private IP — блокируем целиком.
    if (addresses.some(({ address }) => isPrivateIpAddress(address))) {
      return [];
    }

    const unique = [...new Set(addresses.map(({ address }) => address))];
    // Prefer IPv4 addresses first to avoid broken IPv6-first routes on IPv4-only hosts
    return unique.sort((a, b) => (net.isIP(a) === 4 ? 0 : 1) - (net.isIP(b) === 4 ? 0 : 1));
  } catch {
    return [];
  }
}

function requestTextResponseSingle(urlString, selectedAddress, signal) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlString);
    const client = parsed.protocol === "https:" ? https : http;

    const request = client.request({
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || undefined,
      path: `${parsed.pathname}${parsed.search}`,
      method: "GET",
      signal,
      lookup(_hostname, options, callback) {
        const family = net.isIP(selectedAddress);
        if (options?.all) {
          callback(null, [{ address: selectedAddress, family }]);
          return;
        }
        callback(null, selectedAddress, family);
      },
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
        "Accept-Encoding": "gzip, deflate, br",
        "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7"
      }
    }, (response) => {
      const chunks = [];
      let size = 0;

      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          request.destroy(new Error("Response too large"));
          return;
        }
        chunks.push(chunk);
      });

      response.on("end", () => {
        let buffer = Buffer.concat(chunks);
        const encoding = (response.headers["content-encoding"] || "").toLowerCase();

        try {
          const maxDecompressed = MAX_RESPONSE_BYTES * 2;
          if (encoding === "gzip") {
            buffer = zlib.gunzipSync(buffer, { maxOutputLength: maxDecompressed });
          } else if (encoding === "deflate") {
            buffer = zlib.inflateSync(buffer, { maxOutputLength: maxDecompressed });
          } else if (encoding === "br") {
            buffer = zlib.brotliDecompressSync(buffer, { maxOutputLength: maxDecompressed });
          }
        } catch (decompressError) {
          reject(new Error(`Decompression failed (${encoding}): ${decompressError.message}`));
          return;
        }

        resolve({
          ok: response.statusCode >= 200 && response.statusCode < 300,
          status: response.statusCode,
          headers: response.headers,
          text: buffer.toString("utf8")
        });
      });
    });

    request.on("error", reject);
    request.end();
  });
}

async function requestTextResponse(urlString, safeAddresses, signal) {
  let lastError;
  for (const addr of safeAddresses) {
    try {
      return await requestTextResponseSingle(urlString, addr, signal);
    } catch (err) {
      lastError = err;
      if (signal?.aborted || err?.name === "AbortError" || /Response too large|Decompression failed/.test(String(err?.message || ""))) {
        throw err;
      }
    }
  }
  throw lastError || new Error("No safe addresses available");
}

function isYoutubeUrl(urlString) {
  try {
    const host = new URL(urlString).hostname.toLowerCase();
    return host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com");
  } catch {
    return false;
  }
}

function extractYoutubeVideoId(urlString) {
  try {
    const u = new URL(urlString);
    const host = u.hostname.toLowerCase();
    if (host === "youtu.be" || host.endsWith(".youtu.be")) {
      return u.pathname.replace(/^\//, "").split("/")[0].split("?")[0];
    }
    if (u.pathname.includes("/shorts/")) {
      return u.pathname.split("/shorts/")[1].split("/")[0].split("?")[0];
    }
    if (u.pathname.includes("/watch")) {
      return u.searchParams.get("v");
    }
    if (u.pathname.includes("/live/")) {
      return u.pathname.split("/live/")[1].split("/")[0].split("?")[0];
    }
    if (u.pathname.includes("/embed/")) {
      return u.pathname.split("/embed/")[1].split("/")[0].split("?")[0];
    }
  } catch {}
  return null;
}

function isValidYoutubeId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{11}$/.test(id);
}

function getYoutubeThumbnailUrl(urlString) {
  const id = extractYoutubeVideoId(urlString);
  if (isValidYoutubeId(id)) {
    return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  }
  return null;
}

function toCanonicalYoutubeUrl(urlString) {
  const id = extractYoutubeVideoId(urlString);
  if (isValidYoutubeId(id)) {
    return `https://www.youtube.com/watch?v=${id}`;
  }
  return urlString;
}

function isTwitterUrl(urlString) {
  try {
    const host = new URL(urlString).hostname.toLowerCase();
    return host === "x.com" || host === "twitter.com" || host.endsWith(".x.com") || host.endsWith(".twitter.com");
  } catch {
    return false;
  }
}

function pickFxTwitterMediaImage(tweetObj) {
  if (!tweetObj) return null;
  const allMedia = Array.isArray(tweetObj.media?.all) ? tweetObj.media.all : [];
  const photoFromAll = allMedia.find((item) => item?.type === "photo" && item?.url)?.url;
  const thumbFromAll = allMedia.find((item) => item?.thumbnail_url)?.thumbnail_url;

  return (
    tweetObj.media?.photos?.[0]?.url ||
    tweetObj.media?.videos?.[0]?.thumbnail_url ||
    photoFromAll ||
    thumbFromAll ||
    tweetObj.card?.image?.url ||
    tweetObj.card?.thumbnail_url ||
    tweetObj.card?.image_url ||
    null
  );
}

function pickFxTwitterVideoUrl(tweetObj) {
  if (!tweetObj) return null;
  const allMedia = Array.isArray(tweetObj.media?.all) ? tweetObj.media.all : [];
  const video =
    tweetObj.media?.videos?.[0] ||
    allMedia.find((item) => item?.type === "video") ||
    null;
  if (!video) return null;

  const rawCandidates = [
    ...(Array.isArray(video.variants)
      ? video.variants.filter((v) => v?.url && /mp4/i.test(v.content_type || v.url))
      : []),
    ...(Array.isArray(video.formats)
      ? video.formats.filter((f) => f?.url && (/mp4/i.test(f.container || "") || /\.mp4(\?|$)/i.test(f.url)))
      : [])
  ];

  if (rawCandidates.length > 0) {
    const sorted = rawCandidates
      .map((c) => ({ url: c.url, bitrate: Number(c.bitrate) || 0 }))
      .sort((a, b) => a.bitrate - b.bitrate);

    // Prefer the highest bitrate <= 1 Mbps (good visual readability + compact file size for Gemini inlineData)
    const under1Mbps = sorted.filter((c) => c.bitrate > 0 && c.bitrate <= 1_000_000);
    if (under1Mbps.length > 0) {
      return under1Mbps[under1Mbps.length - 1].url;
    }
    return sorted[0].url;
  }

  return video.url || null;
}

function parseFxTwitterResponse(data) {
  const tweet = data?.tweet;
  if (!tweet) return null;

  const lines = [];
  const authorName = tweet.author?.name || "";
  const screenName = tweet.author?.screen_name || "";
  if (authorName || screenName) {
    lines.push(`АВТОР: ${authorName} (@${screenName})`);
  }
  if (tweet.text) lines.push(`ТЕКСТ:\n${tweet.text}`);

  if (tweet.card?.title || tweet.card?.description) {
    const cardParts = [tweet.card.title, tweet.card.description].filter(Boolean);
    lines.push(`КАРТОЧКА:\n${cardParts.join("\n")}`);
  }

  if (tweet.quote) {
    const qAuthorName = tweet.quote.author?.name || "";
    const qScreenName = tweet.quote.author?.screen_name || "";
    const qAuthorLabel = [qAuthorName, qScreenName ? `(@${qScreenName})` : ""].filter(Boolean).join(" ");
    const qParts = [];
    if (tweet.quote.text) qParts.push(tweet.quote.text.trim());
    if (tweet.quote.card?.title || tweet.quote.card?.description) {
      qParts.push([tweet.quote.card.title, tweet.quote.card.description].filter(Boolean).join(" — "));
    }
    if (qParts.length > 0) {
      lines.push(`${qAuthorLabel ? `ЦИТИРУЕМЫЙ ТВИТ (${qAuthorLabel})` : "ЦИТИРУЕМЫЙ ТВИТ"}:\n${qParts.join("\n")}`);
    }
  }

  if (tweet.created_at) lines.push(`ДАТА: ${tweet.created_at}`);
  if (tweet.likes !== undefined && tweet.retweets !== undefined) {
    lines.push(`СТАТИСТИКА: ❤️ ${tweet.likes} | 🔄 ${tweet.retweets}`);
  }

  const mediaUrl =
    pickFxTwitterMediaImage(tweet) ||
    pickFxTwitterMediaImage(tweet.quote) ||
    null;

  const videoUrl =
    pickFxTwitterVideoUrl(tweet) ||
    pickFxTwitterVideoUrl(tweet.quote) ||
    null;

  return {
    text: lines.join("\n") || null,
    ogImage: mediaUrl,
    videoUrl
  };
}

function pickVxTwitterVideoUrl(data) {
  if (!data) return null;
  const extended = Array.isArray(data.media_extended) ? data.media_extended : [];
  const videoFromExtended = extended.find((item) => item?.type === "video" && item?.url)?.url;
  const videoFromUrls = Array.isArray(data.mediaURLs)
    ? data.mediaURLs.find((u) => typeof u === "string" && /\.mp4(\?|$)/i.test(u))
    : null;
  return videoFromExtended || videoFromUrls || null;
}

function pickVxTwitterMediaImage(data) {
  if (!data) return null;
  const extended = Array.isArray(data.media_extended) ? data.media_extended : [];
  const photoFromExtended = extended.find((item) => item?.type === "image" && item?.url)?.url;
  const thumbFromExtended = extended.find((item) => item?.thumbnail_url)?.thumbnail_url;
  const imageFromUrls = Array.isArray(data.mediaURLs)
    ? data.mediaURLs.find((u) => typeof u === "string" && !/\.mp4(\?|$)/i.test(u))
    : null;

  return (
    photoFromExtended ||
    thumbFromExtended ||
    imageFromUrls ||
    data.card?.image_url ||
    data.card?.image ||
    data.image_url ||
    null
  );
}

function parseVxTwitterResponse(data) {
  if (!data || typeof data !== "object") return null;

  const lines = [];
  if (data.user_name || data.user_screen_name) {
    lines.push(`АВТОР: ${data.user_name || ""} (@${data.user_screen_name || ""})`);
  }
  if (data.text) lines.push(`ТЕКСТ:\n${data.text}`);

  if (data.qrt) {
    const qAuthorLabel = [data.qrt.user_name, data.qrt.user_screen_name ? `(@${data.qrt.user_screen_name})` : ""]
      .filter(Boolean)
      .join(" ");
    if (data.qrt.text) {
      lines.push(`${qAuthorLabel ? `ЦИТИРУЕМЫЙ ТВИТ (${qAuthorLabel})` : "ЦИТИРУЕМЫЙ ТВИТ"}:\n${data.qrt.text.trim()}`);
    }
  }

  if (data.date) lines.push(`ДАТА: ${data.date}`);
  if (data.likes !== undefined && data.retweets !== undefined) {
    lines.push(`СТАТИСТИКА: ❤️ ${data.likes} | 🔄 ${data.retweets}`);
  }

  const mediaUrl =
    pickVxTwitterMediaImage(data) ||
    pickVxTwitterMediaImage(data.qrt) ||
    null;

  const videoUrl =
    pickVxTwitterVideoUrl(data) ||
    pickVxTwitterVideoUrl(data.qrt) ||
    null;

  return {
    text: lines.join("\n") || null,
    ogImage: mediaUrl,
    videoUrl
  };
}

async function fetchTwitterMetadata(urlString, signal) {
  try {
    const parsed = new URL(urlString);
    const pathname = parsed.pathname;

    // 1. Попытка через api.fxtwitter.com (быстрый, не блокируется)
    try {
      const fxUrl = `https://api.fxtwitter.com${pathname}`;
      const parsedFx = new URL(fxUrl);
      const safeAddresses = await resolveSafeAddresses(parsedFx.hostname);
      if (safeAddresses.length > 0) {
        const response = await requestTextResponse(fxUrl, safeAddresses, signal);
        if (response.ok) {
          const data = JSON.parse(response.text);
          const parsedMeta = parseFxTwitterResponse(data);
          if (parsedMeta) {
            return parsedMeta;
          }
        }
      }
    } catch {
      // Игнорируем ошибку fxtwitter и пробуем fallback
    }

    // 2. Фолбэк на api.vxtwitter.com
    try {
      const apiVxUrl = `https://api.vxtwitter.com${pathname}`;
      const parsedVx = new URL(apiVxUrl);
      const safeAddresses = await resolveSafeAddresses(parsedVx.hostname);
      if (safeAddresses.length > 0) {
        const response = await requestTextResponse(apiVxUrl, safeAddresses, signal);
        if (response.ok) {
          const data = JSON.parse(response.text);
          const parsedMeta = parseVxTwitterResponse(data);
          if (parsedMeta) {
            return parsedMeta;
          }
        }
      }
    } catch {
      // Игнорируем
    }

    return null;
  } catch {
    return null;
  }
}

async function fetchYoutubeOembedMetadata(urlString, signal) {
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(urlString)}&format=json`;
  const parsed = new URL(oembedUrl);
  const safeAddresses = await resolveSafeAddresses(parsed.hostname);
  if (!safeAddresses.length) return null;

  const response = await requestTextResponse(oembedUrl, safeAddresses, signal);
  if (!response.ok) return null;

  try {
    const data = JSON.parse(response.text);
    const lines = [];
    if (data.title) lines.push(`ЗАГОЛОВОК: ${data.title}`);
    if (data.author_name) lines.push(`АВТОР/КАНАЛ: ${data.author_name}`);
    if (data.provider_name) lines.push(`ИСТОЧНИК: ${data.provider_name}`);
    return {
      text: lines.join("\n") || null,
      ogImage: data.thumbnail_url || null
    };
  } catch {
    return null;
  }
}

function extractYoutubeDescriptionFromHtml(html) {
  if (!html || typeof html !== "string") return null;

  const shortDescMatch = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
  if (shortDescMatch && shortDescMatch[1]) {
    try {
      const parsed = JSON.parse(`"${shortDescMatch[1]}"`).trim();
      if (parsed) return parsed;
    } catch {}
  }

  const metaDescMatch =
    html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i) ||
    html.match(/<meta[^>]*content=["']([\s\S]*?)["'][^>]*name=["']description["'][^>]*>/i) ||
    html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i);
  if (metaDescMatch && metaDescMatch[1]) {
    const cleaned = metaDescMatch[1]
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
    if (cleaned) return cleaned;
  }

  return null;
}

async function fetchYoutubePageDescription(urlString, signal) {
  const canonicalUrl = toCanonicalYoutubeUrl(urlString);
  const parsed = new URL(canonicalUrl);
  const safeAddresses = await resolveSafeAddresses(parsed.hostname);
  if (!safeAddresses.length) return null;

  const response = await requestTextResponse(canonicalUrl, safeAddresses, signal);
  if (!response.ok || !response.text) return null;

  return extractYoutubeDescriptionFromHtml(response.text);
}

async function fetchYoutubeOembedContext(urlString, signal) {
  const meta = await fetchYoutubeOembedMetadata(urlString, signal);
  return meta ? meta.text : null;
}

function getAttr(tag, attrName) {
  const regex = new RegExp(`${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = tag.match(regex);
  return match ? (match[1] || match[2] || match[3] || "") : null;
}

/** Извлечь OG картинку из HTML */
function extractOgImage(html) {
  if (!html) return null;

  const metaTags = html.match(/<meta\s+[^>]+>/gi) || [];
  for (const tag of metaTags) {
    const property = getAttr(tag, "property") || "";
    const name = getAttr(tag, "name") || "";
    const itemprop = getAttr(tag, "itemprop") || "";
    const content = getAttr(tag, "content") || getAttr(tag, "value");

    if (content) {
      const isImage = 
        /^(og:image|og:image:url|og:image:secure_url)$/i.test(property) ||
        /^(og:image|og:image:url|og:image:secure_url)$/i.test(name) ||
        /^(twitter:image|twitter:image:src|twitter:image:url)$/i.test(property) ||
        /^(twitter:image|twitter:image:src|twitter:image:url)$/i.test(name) ||
        /^(image|thumbnail)$/i.test(property) ||
        /^(image|thumbnail)$/i.test(name) ||
        /^image$/i.test(itemprop);

      if (isImage) {
        return content
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .trim();
      }
    }
  }

  const linkTags = html.match(/<link\s+[^>]+>/gi) || [];
  for (const tag of linkTags) {
    const rel = getAttr(tag, "rel") || "";
    const href = getAttr(tag, "href");
    if (href && /^(image_src|thumbnail)$/i.test(rel)) {
      return href
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim();
    }
  }

  // Fallback: поиск картинки в JSON-LD
  const jsonLdMatches = html.match(/<script\s+[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const scriptTag of jsonLdMatches) {
    try {
      const jsonContent = scriptTag.replace(/<script[^>]*>|<\/script>/gi, "").trim();
      const parsed = JSON.parse(jsonContent);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        let img = null;
        if (typeof item.image === "string") {
          img = item.image;
        } else if (Array.isArray(item.image) && typeof item.image[0] === "string") {
          img = item.image[0];
        } else if (item.image && typeof item.image.url === "string") {
          img = item.image.url;
        }
        if (img && /^https?:\/\//i.test(img)) {
          return img.trim();
        }
      }
    } catch {}
  }

  return null;
}

/** Разрешить относительный URL картинки */
function resolveUrl(baseUrl, relativeUrl) {
  try {
    return new URL(relativeUrl, baseUrl).toString();
  } catch {
    return relativeUrl;
  }
}

/**
 * Загрузить содержимое URL и вернуть очищенный текст + OG картинку.
 * @param {string} url
 * @param {number} [timeoutMs]
 * @returns {Promise<{ text: string|null, ogImage: string|null }|null>}
 */
async function fetchUrlMetadata(url, timeoutMs = FETCH_TIMEOUT_MS) {
  if (!isSafeUrl(url)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let currentUrl = url;
    let redirectCount = 0;
    let response;

    if (isYoutubeUrl(url)) {
      const canonicalUrl = toCanonicalYoutubeUrl(url);
      const [oembedMeta, ytDescription] = await Promise.all([
        fetchYoutubeOembedMetadata(canonicalUrl, controller.signal).catch(() => null),
        fetchYoutubePageDescription(canonicalUrl, controller.signal).catch(() => null)
      ]);
      if (oembedMeta) {
        if (!oembedMeta.ogImage) {
          oembedMeta.ogImage = getYoutubeThumbnailUrl(canonicalUrl);
        }
        if (ytDescription) {
          oembedMeta.text = [oembedMeta.text, `ОПИСАНИЕ:\n${ytDescription}`].filter(Boolean).join("\n");
        }
        if (oembedMeta.text) oembedMeta.text = oembedMeta.text.slice(0, MAX_TEXT_LENGTH);
        return oembedMeta;
      }
      const directThumb = getYoutubeThumbnailUrl(canonicalUrl);
      if (directThumb) {
        const fallbackText = ytDescription
          ? `YouTube video: ${canonicalUrl}\nОПИСАНИЕ:\n${ytDescription}`
          : `YouTube video: ${canonicalUrl}`;
        return {
          text: fallbackText.slice(0, MAX_TEXT_LENGTH),
          ogImage: directThumb
        };
      }
    }

    if (isTwitterUrl(url)) {
      const twitterMeta = await fetchTwitterMetadata(url, controller.signal).catch(() => null);
      if (twitterMeta) {
        if (twitterMeta.text) twitterMeta.text = twitterMeta.text.slice(0, MAX_TEXT_LENGTH);
        return twitterMeta;
      }
    }

    while (redirectCount <= MAX_REDIRECTS) {
      if (!isSafeUrl(currentUrl)) {
        return null;
      }

      const parsed = new URL(currentUrl);
      const safeAddresses = await resolveSafeAddresses(parsed.hostname);
      if (!safeAddresses.length) return null;

      response = await requestTextResponse(currentUrl, safeAddresses, controller.signal);

      if (!response.status || response.status < 300 || response.status >= 400) {
        break;
      }

      const location = response.headers.location;
      if (!location) break;

      currentUrl = new URL(location, currentUrl).toString();
      redirectCount++;
    }

    if (redirectCount > MAX_REDIRECTS) return null;
    if (!response.ok) return null;

    const contentType = response.headers["content-type"] || "";
    if (!contentType.includes("text/")) return null;

    const raw = response.text;
    const text = stripHtml(raw);
    if (isYoutubeUrl(url) && /^ЗАГОЛОВОК:\s*- YouTube\b/.test(text)) {
      return null;
    }

    let ogImage = extractOgImage(raw);
    if (ogImage) {
      ogImage = resolveUrl(currentUrl, ogImage);
    }

    return {
      text: text.slice(0, MAX_TEXT_LENGTH) || null,
      ogImage: ogImage || null
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Загрузить содержимое URL и вернуть очищенный текст.
 * Возвращает null если не удалось или контент не текстовый.
 * @param {string} url
 * @param {number} [timeoutMs]
 * @returns {Promise<string|null>}
 */
async function fetchUrlContent(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const meta = await fetchUrlMetadata(url, timeoutMs);
  return meta ? meta.text : null;
}

/**
 * Безопасно загрузить бинарный файл по URL (защита от SSRF, лимит размера, таймаут)
 * @param {string} urlString
 * @param {number} timeoutMs
 * @param {number} maxBytes
 * @returns {Promise<Buffer>}
 */
async function downloadSafeBinary(urlString, timeoutMs = FETCH_TIMEOUT_MS, maxBytes = MAX_RESPONSE_BYTES) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let currentUrl = urlString;
    let redirectCount = 0;

    while (redirectCount <= MAX_REDIRECTS) {
      if (!isSafeUrl(currentUrl)) {
        throw new Error("Forbidden or unsafe URL");
      }

      const parsed = new URL(currentUrl);
      const safeAddresses = await resolveSafeAddresses(parsed.hostname);
      if (!safeAddresses.length) {
        throw new Error("DNS resolution returned no safe IP addresses");
      }

      const result = await new Promise((resolve, reject) => {
        const client = parsed.protocol === "https:" ? https : http;
        const selectedAddress = safeAddresses[0];

        const request = client.request({
          protocol: parsed.protocol,
          hostname: parsed.hostname,
          port: parsed.port || undefined,
          path: `${parsed.pathname}${parsed.search}`,
          method: "GET",
          signal: controller.signal,
          lookup(_hostname, options, callback) {
            const family = net.isIP(selectedAddress);
            if (options?.all) {
              callback(null, [{ address: selectedAddress, family }]);
              return;
            }
            callback(null, selectedAddress, family);
          },
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
          }
        }, (response) => {
          if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
            response.resume();
            try {
              resolve({ redirect: new URL(response.headers.location, currentUrl).toString() });
            } catch (urlErr) {
              request.destroy(new Error(`Invalid redirect URL: ${urlErr.message}`));
            }
            return;
          }

          if (response.statusCode < 200 || response.statusCode >= 300) {
            request.destroy(new Error(`Server responded with status code ${response.statusCode}`));
            return;
          }

          const contentLength = Number(response.headers["content-length"]);
          if (Number.isFinite(contentLength) && contentLength > maxBytes) {
            request.destroy(new Error("Response content-length exceeds limit"));
            return;
          }

          const chunks = [];
          let size = 0;

          response.on("data", (chunk) => {
            size += chunk.length;
            if (size > maxBytes) {
              request.destroy(new Error("Response size limit exceeded"));
              return;
            }
            chunks.push(chunk);
          });

          response.on("end", () => {
            resolve({ buffer: Buffer.concat(chunks) });
          });
        });

        request.on("error", reject);
        request.end();
      });

      if (result.redirect) {
        currentUrl = result.redirect;
        redirectCount++;
        continue;
      }

      return result.buffer;
    }

    throw new Error("Too many redirects");
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(`Download timeout after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  extractUrls,
  fetchUrlContent,
  fetchUrlMetadata,
  extractOgImage,
  isSafeUrl,
  stripHtml,
  downloadSafeBinary,
  isYoutubeUrl,
  isTwitterUrl,
  toCanonicalYoutubeUrl,
  extractYoutubeVideoId,
  getYoutubeThumbnailUrl,
  extractYoutubeDescriptionFromHtml,
  parseFxTwitterResponse,
  parseVxTwitterResponse
};

