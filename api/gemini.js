// Vercel Serverless Function: keeps GEMINI_API_KEY on the server.
// Primary: Gemini 3.8 Flash. Automatic fallback: Gemini 3.5 Flash-Lite
// only when the primary model is temporarily overloaded/rate-limited.
const PRIMARY_MODEL = "gemini-3.8-flash";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const jitter = () => Math.floor(Math.random() * 250);

async function callModel(model, body, apiKey, signal, attempts) {
  let lastResponse = null;
  let lastData = {};
  let lastRaw = "";

  for (let attempt = 0; attempt < attempts; attempt++) {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(body),
        signal
      }
    );

    const raw = await response.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}

    lastResponse = response;
    lastData = data;
    lastRaw = raw;

    if (response.ok || !RETRYABLE_STATUSES.has(response.status) || attempt === attempts - 1) {
      break;
    }

    // Exponential backoff with jitter for temporary 429/5xx errors.
    await sleep(700 * (2 ** attempt) + jitter());
  }

  return { response: lastResponse, data: lastData, raw: lastRaw };
}

function extractAnswer(data) {
  return data?.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("\n")
    .trim() || "";
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED", message: "Gunakan POST." });
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(503).json({
      error: "AI_NOT_CONFIGURED",
      message: "Admin belum memasang GEMINI_API_KEY di Vercel."
    });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (_) { body = null; }
  }
  if (!body || typeof body !== "object" || !Array.isArray(body.contents)) {
    return res.status(400).json({ error: "INVALID_REQUEST", message: "Format permintaan AI tidak valid." });
  }

  const serialized = JSON.stringify(body);
  if (serialized.length > 8 * 1024 * 1024) {
    return res.status(413).json({ error: "REQUEST_TOO_LARGE", message: "Ukuran permintaan terlalu besar." });
  }

  const hasImage = body.contents.some(item =>
    Array.isArray(item?.parts) && item.parts.some(part => part?.inlineData?.data)
  );
  const originalConfig = body.generationConfig || {};
  const baseBody = {
    ...body,
    generationConfig: {
      ...originalConfig,
      maxOutputTokens: Math.min(
        Number(originalConfig.maxOutputTokens) || (hasImage ? 192 : 256),
        hasImage ? 256 : 384
      ),
      // Gemini 3.8 Flash supports LOW/MEDIUM/HIGH. Flash-Lite fallback
      // supports MINIMAL/LOW/MEDIUM/HIGH and is set lower for speed.
      thinkingConfig: {
        ...(originalConfig.thinkingConfig || {}),
        thinkingLevel: "LOW"
      }
    }
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);

  try {
    // Try the primary model twice before switching models. Fallback is only
    // used for transient capacity/rate errors, never for invalid keys/requests.
    const primary = await callModel(PRIMARY_MODEL, baseBody, apiKey, controller.signal, 2);

    if (primary.response?.ok) {
      const text = extractAnswer(primary.data);
      if (text) return res.status(200).json({ text, model: PRIMARY_MODEL, fallbackUsed: false });
      const blockReason = primary.data?.promptFeedback?.blockReason;
      return res.status(502).json({
        error: blockReason ? "PROMPT_BLOCKED" : "EMPTY_RESPONSE",
        message: blockReason
          ? `Permintaan diblokir oleh filter keamanan Gemini (${blockReason}).`
          : "Gemini 3.8 Flash tidak mengembalikan teks jawaban.",
        model: PRIMARY_MODEL
      });
    }

    const primaryStatus = primary.response?.status || 502;
    if (!RETRYABLE_STATUSES.has(primaryStatus)) {
      const message = primary.data?.error?.message || "Permintaan ke Gemini gagal.";
      return res.status(primaryStatus >= 400 && primaryStatus <= 599 ? primaryStatus : 502).json({
        error: `GEMINI_${primaryStatus}`,
        message,
        model: PRIMARY_MODEL,
        fallbackUsed: false
      });
    }

    // Primary is temporarily unavailable: switch automatically to stable,
    // multimodal Gemini 3.5 Flash-Lite for both text and photo questions.
    const fallbackBody = {
      ...baseBody,
      generationConfig: {
        ...baseBody.generationConfig,
        thinkingConfig: {
          ...(baseBody.generationConfig.thinkingConfig || {}),
          thinkingLevel: "MINIMAL"
        }
      }
    };
    const fallback = await callModel(FALLBACK_MODEL, fallbackBody, apiKey, controller.signal, 2);

    if (fallback.response?.ok) {
      const text = extractAnswer(fallback.data);
      if (text) {
        return res.status(200).json({
          text,
          model: FALLBACK_MODEL,
          fallbackUsed: true,
          primaryModel: PRIMARY_MODEL
        });
      }
      const blockReason = fallback.data?.promptFeedback?.blockReason;
      return res.status(502).json({
        error: blockReason ? "PROMPT_BLOCKED" : "EMPTY_RESPONSE",
        message: blockReason
          ? `Permintaan diblokir oleh filter keamanan Gemini (${blockReason}).`
          : "Model cadangan Gemini tidak mengembalikan teks jawaban.",
        model: FALLBACK_MODEL,
        fallbackUsed: true
      });
    }

    const fallbackStatus = fallback.response?.status || 502;
    const fallbackMessage = fallback.data?.error?.message || "Model utama dan model cadangan sedang tidak tersedia.";
    return res.status(fallbackStatus >= 400 && fallbackStatus <= 599 ? fallbackStatus : 502).json({
      error: `GEMINI_FALLBACK_${fallbackStatus}`,
      message: `Gemini 3.8 Flash sedang sibuk dan model cadangan juga gagal: ${fallbackMessage}`,
      model: FALLBACK_MODEL,
      primaryModel: PRIMARY_MODEL,
      fallbackUsed: true
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      return res.status(504).json({
        error: "GEMINI_TIMEOUT",
        message: "Waktu pemrosesan AI habis. Coba lagi dengan foto lebih kecil atau ulangi beberapa saat lagi."
      });
    }
    return res.status(502).json({
      error: "GEMINI_CONNECTION_FAILED",
      message: "Tidak dapat menghubungi layanan Gemini."
    });
  } finally {
    clearTimeout(timeout);
  }
};
