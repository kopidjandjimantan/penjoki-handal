// Vercel Serverless Function: keeps GEMINI_API_KEY on the server.
// Configure GEMINI_API_KEY in Vercel Project Settings > Environment Variables.
const GEMINI_MODEL = "gemini-3.8-flash";

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED", message: "Gunakan POST." });
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(503).json({ error: "AI_NOT_CONFIGURED", message: "Admin belum memasang GEMINI_API_KEY di Vercel." });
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

  // Gunakan satu model stabil untuk semua permintaan teks maupun gambar.
  // Jangan diam-diam berpindah ke model lama karena hasil AI bisa berbeda.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);
  try {
    const modelBody = { ...body };
    const originalConfig = body.generationConfig || {};
    // Permintaan bergambar memakai mode berpikir paling ringan agar soal
    // pilihan ganda lebih cepat diproses; teks tetap memakai LOW.
    const hasImage = Array.isArray(body.contents) && body.contents.some(item =>
      Array.isArray(item?.parts) && item.parts.some(part => part?.inlineData?.data)
    );
    modelBody.generationConfig = {
      ...originalConfig,
      maxOutputTokens: Math.min(Number(originalConfig.maxOutputTokens) || (hasImage ? 192 : 256), hasImage ? 256 : 384),
      thinkingConfig: {
        ...(originalConfig.thinkingConfig || {}),
        thinkingLevel: "LOW"
      }
    };

    let upstream;
    // Google dapat mengembalikan 503 saat kapasitas model sedang padat.
    // Ulangi maksimal dua kali dengan jeda bertahap; jangan mengganti model.
    for (let attempt = 0; attempt < 3; attempt++) {
      upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(modelBody),
        signal: controller.signal
      });
      if (upstream.status !== 503 || attempt === 2) break;
      await new Promise(resolve => setTimeout(resolve, 900 * (2 ** attempt) + Math.floor(Math.random() * 300)));
    }
    const raw = await upstream.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}

    if (!upstream.ok) {
      const status = upstream.status;
      const message = data?.error?.message || "Permintaan ke Gemini gagal.";
      return res.status(status >= 400 && status <= 599 ? status : 502).json({
        error: `GEMINI_${status}`,
        message,
        model: GEMINI_MODEL
      });
    }

    const candidate = data?.candidates?.[0];
    const text = candidate?.content?.parts?.map(part => part.text || "").join("\n").trim();
    if (text) return res.status(200).json({ text, model: GEMINI_MODEL });

    const blockReason = data?.promptFeedback?.blockReason;
    return res.status(502).json({
      error: blockReason ? "PROMPT_BLOCKED" : "EMPTY_RESPONSE",
      message: blockReason
        ? `Permintaan diblokir oleh filter keamanan Gemini (${blockReason}).`
        : "Gemini 3.8 Flash tidak mengembalikan teks jawaban.",
      model: GEMINI_MODEL
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      return res.status(504).json({ error: "GEMINI_TIMEOUT", message: "Gemini membutuhkan waktu terlalu lama. Coba lagi." });
    }
    return res.status(502).json({ error: "GEMINI_CONNECTION_FAILED", message: "Tidak dapat menghubungi layanan Gemini." });
  } finally {
    clearTimeout(timeout);
  }
};
