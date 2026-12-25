const { parseDecisionJson } = require("./parseDecision");
const { logger } = require("../core/logger");

async function createGeminiDecision(config, payload) {
  const activeModel = payload.modelOverride || config.geminiModel;
  const url = `${config.geminiBaseUrl}/models/${encodeURIComponent(activeModel)}:generateContent`;

  if (!config.geminiApiKey) {
    throw new Error("Gemini API key is missing! Check GEMINI_API_KEY in .env");
  }

  const systemContent = [
    payload.systemPrompt.trim(),
    "",
    "═══",
    "Формат ответа — ТОЛЬКО валидный JSON:",
    '{"should_reply": boolean, "reply_text": "...", "reason": "...", "risk": "low|medium|high"}',
    "",
    payload.noSuffix
      ? (payload.forceReply ? "should_reply ДОЛЖЕН быть true, а поле reply_text ОБЯЗАТЕЛЬНО заполнено." : "")
      : (payload.forceReply
          ? 'should_reply ДОЛЖЕН быть true. Напиши живой короткий ответ в reply_text.'
          : 'Если отвечать не нужно — should_reply: false, reply_text: "".')
  ].filter(val => val !== undefined && val !== "").join("\n");

  const rawMediaList = Array.isArray(payload.inlineMedia)
    ? payload.inlineMedia
    : (payload.inlineMedia ? [payload.inlineMedia] : []);
  const mediaParts = rawMediaList
    .filter((m) => m && ((m.mimeType && m.data) || m.fileUri))
    .map((m) => (
      m.fileUri
        ? { fileData: { fileUri: m.fileUri, ...(m.mimeType ? { mimeType: m.mimeType } : {}) } }
        : { inlineData: { mimeType: m.mimeType, data: m.data } }
    ));
  const hasVideo = rawMediaList.some((m) => m && (String(m.mimeType || "").startsWith("video/") || Boolean(m.fileUri)));
  const effectiveTimeoutMs = hasVideo ? Math.max(config.llmTimeoutMs || 30000, 90000) : config.llmTimeoutMs;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), effectiveTimeoutMs);
  let response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.geminiApiKey
      },
        body: JSON.stringify((() => {
          const genConfig = {
            temperature: typeof payload.temperature === "number" ? payload.temperature : 0.4,
            maxOutputTokens: 8192,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                should_reply: { type: "BOOLEAN" },
                reply_text: { type: "STRING" },
                reason: { type: "STRING" },
                risk: { type: "STRING", enum: ["low", "medium", "high"] }
              },
              required: ["should_reply", "reply_text"]
            }
          };

          if (payload.thinkingLevel) {
            genConfig.thinkingConfig = { thinkingLevel: payload.thinkingLevel };
          }

          const parts = [
            { text: payload.userPrompt },
            ...mediaParts
          ];

          return {
            systemInstruction: { parts: [{ text: systemContent }] },
            contents: [{ parts }],
            generationConfig: genConfig
          };
        })()),
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") throw new Error(`Gemini timeout after ${effectiveTimeoutMs}ms`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const candidate = data.candidates?.[0];
  const responseParts = candidate?.content?.parts || [];
  const answerPart = responseParts.find((p) => !p.thought && typeof p.text === "string" && p.text.trim().length > 0);
  const rawText = typeof answerPart?.text === "string" ? answerPart.text : "";
  const content = rawText.trim() ? rawText : "{}";
  const usage = data.usageMetadata || {};

  const parsed = parseDecisionJson(content);
  if (!rawText.trim()) {
    const finishReason = candidate?.finishReason || "";
    const blockReason = data.promptFeedback?.blockReason || "";
    const diag = blockReason ? `blocked:${blockReason}` : (finishReason ? `empty:${finishReason}` : "empty_response");
    if (!parsed.reason) parsed.reason = diag;
    logger.warn(`[Gemini] Empty response (${activeModel}): ${diag}`);
  } else if (parsed.reason === "invalid_json") {
    logger.error("[Gemini] Bad JSON:", content.slice(0, 200));
  }

  return {
    result: parsed,
    usage: {
      promptTokens: usage.promptTokenCount || 0,
      completionTokens: usage.candidatesTokenCount || 0,
      thoughtsTokens: usage.thoughtsTokenCount || 0,
      totalTokens: usage.totalTokenCount || 0
    }
  };
}

async function createOpenAiDecision(config, payload) {
  if (!config.openAiApiKey) {
    throw new Error("OpenAI API key is missing! Check OPENAI_API_KEY in .env");
  }
  const activeModel = payload.modelOverride || config.openAiModel;
  const url = `${config.openAiBaseUrl}/chat/completions`;

  const systemContent = [
    payload.systemPrompt.trim(),
    "",
    "═══",
    "Формат ответа — ТОЛЬКО валидный JSON:",
    '{"should_reply": boolean, "reply_text": "...", "reason": "...", "risk": "low|medium|high"}',
    "",
    payload.noSuffix
      ? (payload.forceReply ? "should_reply ДОЛЖЕН быть true, а поле reply_text ОБЯЗАТЕЛЬНО заполнено." : "")
      : (payload.forceReply
          ? 'should_reply ДОЛЖЕН быть true. Напиши живой короткий ответ в reply_text.'
          : 'Если отвечать не нужно — should_reply: false, reply_text: "".')
  ].filter(val => val !== undefined && val !== "").join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.llmTimeoutMs);
  let response;

  const sendOpenAiRequest = (includeResponseFormat) => {
    const bodyObj = {
      model: activeModel,
      temperature: typeof payload.temperature === "number" ? payload.temperature : 0.4,
      messages: [
        { role: "system", content: systemContent },
        { role: "user", content: payload.userPrompt }
      ]
    };
    if (includeResponseFormat) {
      bodyObj.response_format = { type: "json_object" };
    }
    return fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.openAiApiKey}`
      },
      body: JSON.stringify(bodyObj),
      signal: controller.signal
    });
  };

  try {
    response = await sendOpenAiRequest(true);
    if (!response.ok && response.status === 400) {
      const firstErrText = await response.text();
      if (/response_format|json_object/i.test(firstErrText)) {
        logger.warn(`[OpenAI] Model "${activeModel}" rejected response_format=json_object; retrying without it.`);
        response = await sendOpenAiRequest(false);
      } else {
        throw new Error(`OpenAI API error 400: ${firstErrText}`);
      }
    }
  } catch (error) {
    if (error.name === "AbortError") throw new Error(`OpenAI timeout after ${config.llmTimeoutMs}ms`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content || "{}";
  const usage = data.usage || {};

  const parsed = parseDecisionJson(content);
  if (parsed.reason === "invalid_json") {
    logger.error("[OpenAI] Bad JSON:", content.slice(0, 200));
  }

  return {
    result: parsed,
    usage: {
      promptTokens: usage.prompt_tokens || 0,
      completionTokens: usage.completion_tokens || 0,
      totalTokens: usage.total_tokens || 0
    }
  };
}

async function createOllamaDecision(config, payload) {
  const url = `${config.ollamaBaseUrl}/api/chat`;

  const systemContent = [
    payload.systemPrompt.trim(),
    "",
    "═══",
    "Формат ответа — ТОЛЬКО валидный JSON, без пояснений вне JSON:",
    '{"should_reply": boolean, "reply_text": "...", "reason": "...", "risk": "low|medium|high"}',
    "",
    payload.noSuffix
      ? (payload.forceReply ? "should_reply ДОЛЖЕН быть true, а поле reply_text ОБЯЗАТЕЛЬНО заполнено." : "")
      : (payload.forceReply
          ? 'should_reply ДОЛЖЕН быть true. Напиши живой короткий ответ в reply_text.'
          : 'Если отвечать не нужно — should_reply: false, reply_text: "".')
  ].filter(val => val !== undefined && val !== "").join("\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.llmTimeoutMs);
  let response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: payload.modelOverride || config.ollamaModel,
        messages: [
          { role: "system", content: systemContent },
          { role: "user", content: payload.userPrompt }
        ],
        stream: false,
        format: "json",
        options: {
          temperature: typeof payload.temperature === "number" ? payload.temperature : 0.4,
          num_ctx: config.ollamaNumCtx,
          num_predict: payload.noSuffix
            ? Math.max(Number(config.ollamaNumPredict) || 200, 2048)
            : config.ollamaNumPredict
        }
      }),
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") throw new Error(`Ollama timeout after ${config.llmTimeoutMs}ms`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Ollama API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const content = data.message?.content || "{}";

  const parsed = parseDecisionJson(content);
  if (parsed.reason === "invalid_json") {
    logger.error("[Ollama] Bad JSON:", content.slice(0, 200));
  }

  return {
    result: parsed,
    usage: {
      promptTokens: data.prompt_eval_count || 0,
      completionTokens: data.eval_count || 0,
      totalTokens: (data.prompt_eval_count || 0) + (data.eval_count || 0)
    }
  };
}

module.exports = {
  createGeminiDecision,
  createOpenAiDecision,
  createOllamaDecision
};
