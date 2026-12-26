// api/ai.js — Vercel Serverless Function
// Proxy seguro para OpenRouter/Gemini. La OR_KEY NUNCA llega al frontend.

const OR_KEY = process.env.OR_KEY || process.env.OPENROUTER_KEY || "";

function parseBody(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

module.exports = async function handler(req, res) {
  // CORS — solo para tu dominio en producción; en dev acepta cualquier origen
  const origin = req.headers.origin || "";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") { res.status(200).end(); return; }
  if (req.method !== "POST")    { res.status(405).json({ error: "Method not allowed" }); return; }
  if (!OR_KEY)                  { res.status(500).json({ error: "OR_KEY no configurada en el servidor." }); return; }

  // Leer body
  let bodyRaw = "";
  await new Promise(resolve => { req.on("data", c => { bodyRaw += c; }); req.on("end", resolve); });
  const body = parseBody(bodyRaw);
  if (!body || !body.messages) {
    res.status(400).json({ error: "Body inválido: se requiere { messages, max_tokens?, temperature?, model? }" });
    return;
  }

  const {
    messages,
    max_tokens  = 1200,
    temperature = 0.3,
    model       = "google/gemini-2.0-flash-001",
  } = body;

  try {
    const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type":  "application/json",
        "Authorization": `Bearer ${OR_KEY}`,
        "HTTP-Referer":  "https://finanzasapp.vercel.app",
        "X-Title":       "FinanzasApp",
      },
      body: JSON.stringify({ model, messages, max_tokens, temperature }),
    });

    const data = await upstream.json();

    if (!upstream.ok) {
      res.status(upstream.status).json({ error: data?.error?.message || "Error de OpenRouter" });
      return;
    }

    res.status(200).json(data);
  } catch (err) {
    console.error("[api/ai] Error:", err);
    res.status(500).json({ error: err.message });
  }
};
