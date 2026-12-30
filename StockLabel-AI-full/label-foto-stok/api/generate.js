// Vercel Serverless Function: API key disimpan sebagai Environment Variable di server.
export const config = { api: { bodyParser: false } };

import { IncomingForm } from "formidable";
import fs from "node:fs/promises";

const categories = "Abstract, Animals/Wildlife, Arts, Backgrounds/Textures, Beauty/Fashion, Buildings/Landmarks, Business/Finance, Celebrities, Education, Food and drink, Healthcare/Medical, Holidays, Industrial, Interiors, Miscellaneous, Nature, Objects, Parks/Outdoor, People, Religion, Science, Signs/Symbols, Sports/Recreation, Technology, Transportation, Vintage";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Metode tidak diizinkan." });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: "Server belum dikonfigurasi oleh pengelola. Silakan hubungi administrator." });
  try {
    const form = new IncomingForm({ maxFileSize: 12 * 1024 * 1024, keepExtensions: true });
    const [fields, files] = await new Promise((resolve, reject) => form.parse(req, (err, fields, files) => err ? reject(err) : resolve([fields, files])));
    const f = Array.isArray(files.photo) ? files.photo[0] : files.photo;
    if (!f) return res.status(400).json({ error: "Foto belum diterima." });
    const buf = await fs.readFile(f.filepath);
    const mime = f.mimetype || "image/jpeg";
    const val = x => Array.isArray(x) ? (x[0] || "") : (x || "");
    const editorial = val(fields.editorial) === "true";
    const location = val(fields.location), date = val(fields.date), info = val(fields.info);
    if (editorial && (!location || !date)) return res.status(400).json({ error: "Lokasi dan tanggal foto editorial wajib diisi." });
    const prompt = `You write Shutterstock metadata for the attached photo. English only.
Be accurate to what is visible. No keyword spam, no repeated word stems, no artist names.
${editorial ? `This is EDITORIAL. Description MUST start exactly " ${location} - ${date}: " then a factual caption.` : "This is COMMERCIAL: do not include brand names, trademarks or names of real people."}
Title: natural sentence, 8-12 words, main subject first.
Description: one or two natural sentences, max 200 characters, different wording from title.
Keywords: 30-45 lowercase, ordered by importance: subject, action, setting, colors, mood, concepts.
Categories: 1 or 2 from this list exactly: ${categories}.
Notes: in Indonesian, 1-3 short sentences on visible rejection risks and improvement tips. Do not guarantee sales.
Extra contributor info: ${JSON.stringify(info)}
Reply ONLY JSON: {"title":"","description":"","keywords":[],"categories":[],"notes":""}`;
    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: mime, data: buf.toString("base64") } }, { text: prompt }] }], generationConfig: { responseMimeType: "application/json" } })
    });
    const payload = await response.json();
    if (!response.ok) return res.status(502).json({ error: "Layanan AI sedang bermasalah. Coba lagi nanti." });
    const raw = payload.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
    const result = JSON.parse(raw.replace(/```json|```/g, "").trim());
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: "Gagal memproses foto. Coba unggah gambar lain." });
  }
}
