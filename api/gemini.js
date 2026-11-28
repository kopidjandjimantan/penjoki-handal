// Vercel Serverless Function: keeps GEMINI_API_KEY on the server.
// Configure GEMINI_API_KEY in Vercel Project Settings > Environment Variables.
const ALLOWED_MODELS = ["gemini-3.8-flash", "gemini-2.5-flash"];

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

  let lastStatus = 502;
  let lastMessage = "Layanan AI sedang tidak tersedia.";
  for (const model of ALLOWED_MODELS) {
    try {
      // Gunakan tingkat penalaran rendah untuk pertanyaan singkat agar waktu tunggu lebih cepat.
      const modelBody = { ...body };
      const originalConfig = body.generationConfig || {};
      modelBody.generationConfig = {
        ...originalConfig,
        ...(model === "gemini-3.8-flash"
          ? { thinkingConfig: { ...(originalConfig.thinkingConfig || {}), thinkingLevel: "LOW" } }
          : { thinkingConfig: { ...(originalConfig.thinkingConfig || {}), thinkingBudget: 0 } })
      };
      const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(modelBody)
      });
      const raw = await upstream.text();
      let data = {};
      try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}

      if (upstream.ok) {
        const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("\n").trim();
        if (text) return res.status(200).json({ text });
        return res.status(502).json({ error: "EMPTY_RESPONSE", message: "Model AI tidak mengembalikan jawaban." });
      }

      lastStatus = upstream.status;
      lastMessage = data?.error?.message || "Permintaan ke Gemini gagal.";
      if (upstream.status === 404) continue;
      if ([400, 401, 403, 429].includes(upstream.status)) {
        return res.status(upstream.status).json({ error: `GEMINI_${upstream.status}`, message: lastMessage });
      }
    } catch (err) {
      lastStatus = 502;
      lastMessage = "Tidak dapat menghubungi layanan Gemini.";
    }
  }

  return res.status(lastStatus >= 400 && lastStatus <= 599 ? lastStatus : 502)
    .json({ error: "GEMINI_REQUEST_FAILED", message: lastMessage });
};
