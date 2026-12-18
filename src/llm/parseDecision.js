function unescapeOutsideCode(str) {
  if (!str || typeof str !== "string") return str;
  // Preserve literal \n and \t inside fenced or inline code blocks
  const parts = str.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\\t/g, "\t");
    })
    .join("");
}

function parseDecisionJson(content) {
  if (typeof content !== "string") {
    return { should_reply: false, reason: "invalid_json", reply_text: "", risk: "low" };
  }

  let cleaned = content.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  }

  try {
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { should_reply: false, reason: "invalid_json", reply_text: "", risk: "low" };
    }
    if (typeof parsed.reply_text === "string") {
      parsed.reply_text = unescapeOutsideCode(parsed.reply_text);
    }
    if (typeof parsed.reason === "string") {
      parsed.reason = unescapeOutsideCode(parsed.reason);
    }
    return parsed;
  } catch {
    return { should_reply: false, reason: "invalid_json", reply_text: "", risk: "low" };
  }
}

module.exports = { parseDecisionJson };
