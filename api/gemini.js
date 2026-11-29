// Vercel Serverless Function: Gemini with bounded retries and fast fallback.
// Primary: Gemini 3.8 Flash. Fallback: Gemini 3.5 Flash-Lite (text + image).
const PRIMARY_MODEL = "gemini-3.8-flash";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function requestOnce(model, body, apiKey, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(body),
        signal: controller.signal
      }
    );
    const raw = await response.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
    return { response, data, timedOut: false, networkError: false };
  } catch (err) {
    if (err?.name === "AbortError") {
      return { response: null, data: {}, timedOut: true, networkError: false };
    }
    return { response: null, data: {}, timedOut: false, networkError: true };
  } finally {
    clearTimeout(timer);
  }
}

async function callModel(model, body, apiKey, timeoutMs, attempts = 2) {
  let last = { response: null, data: {}, timedOut: false, networkError: false };
  for (let attempt = 0; attempt < attempts; attempt++) {
    last = await requestOnce(model, body, apiKey, timeoutMs);
    if (last.timedOut || last.networkError) break;
    if (last.response?.ok || !RETRYABLE_STATUSES.has(last.response?.status) || attempt === attempts - 1) break;
    // Short bounded backoff: keep enough time for the fallback model.
    await sleep(350 + attempt * 350);
  }
  return last;
}

function extractAnswer(data) {
  return data?.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("\n")
    .trim() || "";
}

function responseStatus(result) {
  return result?.response?.status || (result?.timedOut ? 504 : 502);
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

  if (JSON.stringify(body).length > 8 * 1024 * 1024) {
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
        Number(originalConfig.maxOutputTokens) || (hasImage ? 160 : 192),
        hasImage ? 192 : 256
      ),
      thinkingConfig: {
        ...(originalConfig.thinkingConfig || {}),
        thinkingLevel: "LOW"
      }
    }
  };

  try {
    // Batas waktu per-model, bukan satu timer global. Jika utama timeout,
    // fungsi langsung mencoba model cadangan alih-alih menghabiskan 55 detik.
    const primary = await callModel(PRIMARY_MODEL, baseBody, apiKey, 12000, 2);
    const primaryText = primary.response?.ok ? extractAnswer(primary.data) : "";

    if (primaryText) {
      return res.status(200).json({
        text: primaryText,
        model: PRIMARY_MODEL,
        fallbackUsed: false
      });
    }

    const primaryStatus = responseStatus(primary);
    const primaryBlock = primary.data?.promptFeedback?.blockReason;

    // Jangan pindah model untuk API key salah, payload tidak valid, atau prompt diblokir.
    if (primaryBlock) {
      return res.status(400).json({
        error: "PROMPT_BLOCKED",
        message: `Permintaan diblokir oleh filter keamanan Gemini (${primaryBlock}).`,
        model: PRIMARY_MODEL
      });
    }
    if (!primary.timedOut && !primary.networkError &&
        primary.response && !RETRYABLE_STATUSES.has(primaryStatus) &&
        primary.response.ok === false) {
      return res.status(primaryStatus).json({
        error: `GEMINI_${primaryStatus}`,
        message: primary.data?.error?.message || "Permintaan ke Gemini gagal.",
        model: PRIMARY_MODEL,
        fallbackUsed: false
      });
    }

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

    const fallback = await callModel(FALLBACK_MODEL, fallbackBody, apiKey, 15000, 2);
    const fallbackText = fallback.response?.ok ? extractAnswer(fallback.data) : "";

    if (fallbackText) {
      return res.status(200).json({
        text: fallbackText,
        model: FALLBACK_MODEL,
        primaryModel: PRIMARY_MODEL,
        fallbackUsed: true
      });
    }

    const fallbackStatus = responseStatus(fallback);
    const fallbackMessage = fallback.data?.error?.message ||
      (fallback.timedOut ? "Model cadangan juga melewati batas waktu." :
      fallback.networkError ? "Koneksi ke model cadangan gagal." :
      "Model utama dan cadangan belum dapat memberikan jawaban.");

    return res.status(fallbackStatus >= 400 && fallbackStatus <= 599 ? fallbackStatus : 502).json({
      error: fallback.timedOut ? "GEMINI_FALLBACK_TIMEOUT" : `GEMINI_FALLBACK_${fallbackStatus}`,
      message: `Model utama tidak tersedia dan model cadangan gagal: ${fallbackMessage}`,
      model: FALLBACK_MODEL,
      primaryModel: PRIMARY_MODEL,
      fallbackUsed: true
    });
  } catch (err) {
    return res.status(502).json({
      error: "GEMINI_CONNECTION_FAILED",
      message: "Tidak dapat menghubungi layanan Gemini."
    });
  }
};
