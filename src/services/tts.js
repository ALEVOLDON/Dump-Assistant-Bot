const { spawn } = require("child_process");
const { createAssistantDecision } = require("../llm/llm");
const { scheduleStateWrite } = require("../core/state");
const { storeUsage } = require("./reply");
const { logger } = require("../core/logger");

const AUDIO_SCRIPT_SYSTEM_PROMPT = `Ты — опытный автор и ведущий технологического Telegram-канала.
Твоя задача — переписать текстовый пост в короткий, живой разговорный скрипт для озвучки голосом (формат мини-подкаста на 30–60 секунд).

Правила:
- Пиши исключительно живым, естественным русским разговорным языком — так, как будто ты сам спокойно и с интересом рассказываешь эту новость другу.
- Никакой Markdown-разметки, звёздочек, решёток, эмодзи, ссылок (URL), хештегов и блоков кода.
- Не зачитывай имена файлов, команды терминала и технические идентификаторы по буквам — объясняй их суть простыми словами.
- Английские бренды и термины, которые легко произнести, оставляй понятными или мягко адаптируй (например, "Гитхаб", "Телеграм", "Джемини", "эс-эс-ар-эф защита").
- Используй короткие фразы, естественные паузы (точки, тире, запятые) — избегай длинных канцелярских предложений.
- Не начинай с шаблонных приветствий вроде «Всем привет, дорогие подписчики!». Сразу переходи к сути.
- Длина скрипта: 350–750 символов (примерно 30–55 секунд речи).
- Возвращай ТОЛЬКО готовый текст для озвучки в поле reply_text, без ремарок в скобках и без своих комментариев.`;

const DEFAULT_TTS_STYLE_INSTRUCTION = "";

function parseWavDurationSec(wavBuffer) {
  if (!Buffer.isBuffer(wavBuffer) || wavBuffer.length < 44) return undefined;
  try {
    if (wavBuffer.subarray(0, 4).toString("ascii") !== "RIFF" || wavBuffer.subarray(8, 12).toString("ascii") !== "WAVE") {
      return undefined;
    }
    const byteRate = wavBuffer.readUInt32LE(28);
    let offset = 12;
    while (offset + 8 <= wavBuffer.length) {
      const chunkId = wavBuffer.subarray(offset, offset + 4).toString("ascii");
      const chunkSize = wavBuffer.readUInt32LE(offset + 4);
      if (chunkId === "data" && byteRate > 0) {
        return Math.max(1, Math.round(chunkSize / byteRate));
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  } catch {}
  return undefined;
}

/**
 * Извлекает частоту дискретизации из MIME-типа Gemini PCM (например, "audio/L16;codec=pcm;rate=24000").
 */
function parsePcmSampleRate(mimeType) {
  const match = String(mimeType || "").match(/rate=(\d+)/i);
  const rate = match ? Number(match[1]) : 24000;
  return Number.isFinite(rate) && rate >= 8000 ? rate : 24000;
}

/**
 * Оборачивает raw PCM (16-bit signed LE, mono) в стандартный WAV-буфер.
 */
function pcmToWavBuffer(pcmBuffer, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size (PCM)
  header.writeUInt16LE(1, 20);  // AudioFormat (1 = PCM)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]);
}

/**
 * Кодирует raw PCM (s16le, mono) в MP3 через локальный ffmpeg.
 */
function encodePcmToMp3(pcmBuffer, sampleRate = 24000, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-hide_banner",
      "-loglevel", "error",
      "-f", "s16le",
      "-ar", String(sampleRate),
      "-ac", "1",
      "-i", "pipe:0",
      "-c:a", "libmp3lame",
      "-b:a", "96k",
      "-f", "mp3",
      "pipe:1"
    ]);

    const chunks = [];
    const errChunks = [];
    const timer = setTimeout(() => {
      ff.kill("SIGKILL");
      reject(new Error(`ffmpeg timeout after ${timeoutMs}ms`));
    }, timeoutMs);

    ff.stdout.on("data", (chunk) => chunks.push(chunk));
    ff.stderr.on("data", (chunk) => errChunks.push(chunk));
    ff.on("error", (err) => { clearTimeout(timer); reject(err); });
    ff.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        const stderrText = Buffer.concat(errChunks).toString("utf8").trim();
        reject(new Error(`ffmpeg exited with code ${code}: ${stderrText}`));
        return;
      }
      resolve(Buffer.concat(chunks));
    });

    ff.stdin.on("error", () => {});
    ff.stdin.end(pcmBuffer);
  });
}

function encodeWavToMp3(wavBuffer, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-hide_banner",
      "-loglevel", "error",
      "-i", "pipe:0",
      "-c:a", "libmp3lame",
      "-b:a", "96k",
      "-f", "mp3",
      "pipe:1"
    ]);

    const chunks = [];
    const errChunks = [];
    const timer = setTimeout(() => {
      ff.kill("SIGKILL");
      reject(new Error(`ffmpeg timeout after ${timeoutMs}ms`));
    }, timeoutMs);

    ff.stdout.on("data", (chunk) => chunks.push(chunk));
    ff.stderr.on("data", (chunk) => errChunks.push(chunk));
    ff.on("error", (err) => { clearTimeout(timer); reject(err); });
    ff.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        const stderrText = Buffer.concat(errChunks).toString("utf8").trim();
        reject(new Error(`ffmpeg exited with code ${code}: ${stderrText}`));
        return;
      }
      resolve(Buffer.concat(chunks));
    });

    ff.stdin.on("error", () => {});
    ff.stdin.end(wavBuffer);
  });
}

/**
 * Готовит живой разговорный скрипт для озвучки из текста поста.
 */
async function buildAudioScript(config, postText, state = null) {
  const response = await createAssistantDecision(config, {
    systemPrompt: AUDIO_SCRIPT_SYSTEM_PROMPT,
    userPrompt: `<post_to_narrate>\n${postText}\n</post_to_narrate>`,
    forceReply: true,
    noSuffix: true,
    modelOverride: config?.llmProvider === "gemini" ? config.geminiPostModel : undefined,
    thinkingLevel: config?.llmProvider === "gemini" ? config.geminiPostThinkingLevel : undefined
  });

  if (state && response.usage) {
    storeUsage(state, response.usage);
    if (config.statePath) {
      scheduleStateWrite(config.statePath, state);
    }
  }

  const script = (response.result?.reply_text || "").trim();
  if (!script) {
    throw new Error(`Модель не вернула текст для озвучки (reason: ${response.result?.reason || "unknown"})`);
  }
  return script;
}

/**
 * Генерирует аудио через Gemini 2.5 Flash TTS.
 * Возвращает MP3 (если доступен ffmpeg) или WAV (фолбэк).
 */
async function synthesizeSpeechWithGemini({ text, config, voice, styleInstruction, timeoutMs = 60000 }) {
  const apiKey = config?.geminiApiKey || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY не задан — генерация аудио через Gemini TTS недоступна.");
  }

  const model = config?.geminiTtsModel || "gemini-3.8-flash-tts";
  const voiceName = voice || config?.geminiTtsVoice || "Orus";
  const baseUrl = (config?.geminiBaseUrl || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");
  const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
  const style = (styleInstruction !== undefined ? styleInstruction : DEFAULT_TTS_STYLE_INSTRUCTION).trim();
  const prompt = style ? `${style}\n\n${text}` : text;

  logger.info(`[TTS] Synthesizing speech via Gemini (${model}, voice: ${voiceName}, ${text.length} chars)...`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }]
          }
        ],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName
              }
            }
          }
        }
      })
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`Gemini TTS API error ${response.status}: ${errText.slice(0, 300)}`);
    }

    const data = await response.json();
    const audioPart = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!audioPart) {
      throw new Error("Gemini TTS API did not return audio inlineData.");
    }

    const rawMime = audioPart.inlineData.mimeType || "audio/L16;codec=pcm;rate=24000";
    const rawBuffer = Buffer.from(audioPart.inlineData.data, "base64");
    if (rawBuffer.length < 1000) {
      throw new Error("Generated audio buffer is too small or invalid.");
    }

    // Если Gemini уже вернул MP3/OGG напрямую
    if (rawMime.includes("mpeg") || rawMime.includes("mp3")) {
      return {
        buffer: rawBuffer,
        mimeType: "audio/mpeg",
        fileName: "post-audio.mp3",
        durationSec: undefined,
        voice: voiceName
      };
    }

    // Gemini 3.8 Flash TTS returns a ready RIFF/WAVE container (audio/wav), not raw s16le PCM.
    const isWav =
      rawMime.toLowerCase().includes("wav") ||
      (rawBuffer.length >= 12 &&
        rawBuffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        rawBuffer.subarray(8, 12).toString("ascii") === "WAVE");

    if (isWav) {
      const wavDurationSec = parseWavDurationSec(rawBuffer);
      try {
        const mp3Buffer = await encodeWavToMp3(rawBuffer);
        logger.info(`[TTS] Encoded WAV -> MP3 (${(mp3Buffer.length / 1024).toFixed(1)} KB${wavDurationSec ? `, ~${wavDurationSec}s` : ""})`);
        return {
          buffer: mp3Buffer,
          mimeType: "audio/mpeg",
          fileName: "post-audio.mp3",
          durationSec: wavDurationSec,
          voice: voiceName
        };
      } catch (ffErr) {
        logger.warn(`[TTS] ffmpeg WAV->MP3 encoding unavailable (${ffErr.message}). Falling back to raw WAV.`);
        return {
          buffer: rawBuffer,
          mimeType: "audio/wav",
          fileName: "post-audio.wav",
          durationSec: wavDurationSec,
          voice: voiceName
        };
      }
    }

    const sampleRate = parsePcmSampleRate(rawMime);
    const durationSec = Math.max(1, Math.round(rawBuffer.length / (sampleRate * 2)));

    try {
      const mp3Buffer = await encodePcmToMp3(rawBuffer, sampleRate);
      logger.info(`[TTS] Encoded MP3 (${(mp3Buffer.length / 1024).toFixed(1)} KB, ~${durationSec}s)`);
      return {
        buffer: mp3Buffer,
        mimeType: "audio/mpeg",
        fileName: "post-audio.mp3",
        durationSec,
        voice: voiceName
      };
    } catch (ffErr) {
      logger.warn(`[TTS] ffmpeg MP3 encoding unavailable (${ffErr.message}). Falling back to WAV.`);
      const wavBuffer = pcmToWavBuffer(rawBuffer, sampleRate);
      return {
        buffer: wavBuffer,
        mimeType: "audio/wav",
        fileName: "post-audio.wav",
        durationSec,
        voice: voiceName
      };
    }
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`Gemini TTS timeout after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Извлекает чистый заголовок для названия трека в аудио-плеере Telegram.
 */
function extractAudioTitle(markdown) {
  const firstLine = String(markdown || "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean) || "Аудиоверсия поста";
  const cleaned = firstLine
    .replace(/^#+\s*/, "")
    .replace(/[*`_~]/g, "")
    .replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\s*/u, "")
    .trim();
  return (cleaned || "Аудиоверсия поста").slice(0, 80);
}

/**
 * Полный пайплайн: адаптация текста поста в устный скрипт + озвучка Gemini TTS.
 */
async function generatePostAudio({ postText, config, state = null, voice = null, skipScriptRewrite = false }) {
  const script = skipScriptRewrite
    ? String(postText || "").trim()
    : await buildAudioScript(config, postText, state);

  const audio = await synthesizeSpeechWithGemini({
    text: script,
    config,
    voice
  });

  return {
    ...audio,
    script,
    title: extractAudioTitle(postText)
  };
}

module.exports = {
  AUDIO_SCRIPT_SYSTEM_PROMPT,
  DEFAULT_TTS_STYLE_INSTRUCTION,
  parsePcmSampleRate,
  pcmToWavBuffer,
  encodePcmToMp3,
  buildAudioScript,
  synthesizeSpeechWithGemini,
  extractAudioTitle,
  generatePostAudio
};
