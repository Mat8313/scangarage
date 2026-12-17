/**
 * ScanGarage — proxy Cloudflare Worker vers l'API Gemini.
 *
 * Routes :
 *  POST /scan   { images: [{ mime_type, image(base64) }] }  1 à 3 photos d'une même voiture
 *  POST /specs  { make, model, generation?, trim? }           fiche d'une voiture nommée (correction manuelle)
 *  GET  /health
 *
 * - Détient la clé Gemini (secret GEMINI_API_KEY) : le front ne la voit jamais.
 * - Vérifie un code d'accès partagé (header X-Access-Code) contre le secret ACCESS_CODE
 *   (plusieurs codes possibles, séparés par des virgules).
 * - Limite : DAILY_LIMIT requêtes / jour / code (compteur dans KV). Anti-bruteforce : 20 codes faux / heure / IP.
 * - Valide et nettoie la réponse du modèle avant de la renvoyer.
 */
import { SCAN_SCHEMA, SPECS_SCHEMA, SCAN_PROMPT, specsPrompt, cleanScan, cleanSpecs, cleanName } from "../../shared/carSchema.js";

const MAX_IMAGE_BYTES = 1_500_000;
const MAX_IMAGES = 3;
const MAX_BODY_BYTES = 7_000_000;
const ALLOWED_MIME = new Set(["image/webp", "image/jpeg", "image/png"]);
const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const url = new URL(request.url);
    if (url.pathname === "/health") return json({ ok: true }, 200, cors);
    const route = url.pathname === "/scan" ? "scan" : url.pathname === "/specs" ? "specs" : null;
    if (!route || request.method !== "POST") return json({ error: "not_found" }, 404, cors);
    if (!cors["Access-Control-Allow-Origin"]) return json({ error: "origin_refusee" }, 403, cors);

    // --- Auth ---
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const failKey = `fail:${ip}:${new Date().toISOString().slice(0, 13)}`;
    const fails = Number((await env.SCANS.get(failKey)) || 0);
    if (fails >= 20) return json({ error: "trop_de_tentatives", message: "Trop de codes faux. Réessaie dans une heure." }, 429, cors);

    const code = (request.headers.get("X-Access-Code") || "").trim();
    const validCodes = String(env.ACCESS_CODE || "").split(",").map((c) => c.trim()).filter(Boolean);
    if (!code || !validCodes.some((c) => safeEqual(c, code))) {
      await env.SCANS.put(failKey, String(fails + 1), { expirationTtl: 3700 });
      return json({ error: "code_invalide", message: "Code d'accès invalide." }, 401, cors);
    }

    // --- Quota ---
    const limit = Number(env.DAILY_LIMIT || 30);
    const quotaKey = `quota:${await sha256(code)}:${new Date().toISOString().slice(0, 10)}`;
    const used = Number((await env.SCANS.get(quotaKey)) || 0);
    if (used >= limit) {
      return json({ error: "quota", message: `Limite de ${limit} analyses atteinte pour aujourd'hui.`, remaining: 0 }, 429, cors);
    }

    // --- Validation entrée ---
    if (Number(request.headers.get("Content-Length") || 0) > MAX_BODY_BYTES) {
      return json({ error: "trop_lourd", message: "Photos trop lourdes." }, 413, cors);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "requete_invalide", message: "Corps JSON invalide." }, 400, cors);
    }

    let input;
    if (route === "scan") {
      // Compatibilité : ancien format à une image { mime_type, image }
      const imgs = Array.isArray(body?.images) ? body.images : [body];
      if (!imgs.length || imgs.length > MAX_IMAGES) {
        return json({ error: "image_invalide", message: `Envoie entre 1 et ${MAX_IMAGES} photos.` }, 422, cors);
      }
      for (const im of imgs) {
        const mime = String(im?.mime_type || "");
        const data = String(im?.image || "");
        if (!ALLOWED_MIME.has(mime) || !data || !/^[A-Za-z0-9+/=]+$/.test(data)) {
          return json({ error: "image_invalide", message: "Image manquante ou format non supporté." }, 422, cors);
        }
        if ((data.length * 3) / 4 > MAX_IMAGE_BYTES) return json({ error: "image_trop_grande", message: "Image trop lourde." }, 413, cors);
      }
      input = {
        parts: [{ type: "text", text: SCAN_PROMPT }, ...imgs.map((im) => ({ type: "image", data: im.image, mime_type: im.mime_type }))],
        schema: SCAN_SCHEMA,
      };
    } else {
      const car = { make: cleanName(body?.make, 40), model: cleanName(body?.model), generation: cleanName(body?.generation), trim: cleanName(body?.trim) };
      if (!car.make || !car.model) return json({ error: "nom_invalide", message: "Indique au moins la marque et le modèle." }, 422, cors);
      input = { parts: [{ type: "text", text: specsPrompt(car) }], schema: SPECS_SCHEMA };
    }

    // --- Appel Gemini (avec repli sur modèle de secours) ---
    const models = String(env.GEMINI_MODELS || "gemini-3.8-flash,gemini-3.6-flash").split(",").map((m) => m.trim()).filter(Boolean);
    const thinking = String(env.THINKING_LEVEL || "high");
    let raw = null;
    let lastErr = "";
    for (const model of models) {
      try {
        raw = await callGemini(env.GEMINI_API_KEY, model, thinking, input);
        break;
      } catch (e) {
        lastErr = e.message;
        console.log(`Gemini ${model} échec: ${e.message}`);
      }
    }
    if (!raw) return json({ error: "ia_indisponible", message: "L'IA ne répond pas, réessaie dans un instant." }, 502, cors, lastErr);

    // Compté dès que l'IA a répondu (même si la voiture est rejetée).
    await env.SCANS.put(quotaKey, String(used + 1), { expirationTtl: 60 * 60 * 26 });

    const result = route === "scan" ? cleanScan(raw) : cleanSpecs(raw);
    if (!result) return json({ error: "reponse_illisible", message: "Réponse de l'IA illisible, réessaie." }, 502, cors);
    return json({ result, remaining: limit - used - 1 }, 200, cors);
  },
};

/** Interactions API (API par défaut de Gemini), puis repli sur generateContent (legacy). */
async function callGemini(key, model, thinking, { parts, schema }) {
  const headers = { "Content-Type": "application/json", "x-goog-api-key": key };
  let res = await fetch(`${API_BASE}/interactions`, {
    method: "POST",
    headers: { ...headers, "Api-Revision": "2026-05-20" },
    body: JSON.stringify({
      model,
      store: false,
      input: parts,
      response_format: { type: "text", mime_type: "application/json", schema },
      generation_config: { thinking_level: thinking },
    }),
  });
  if (res.ok) {
    const text = extractText(await res.json());
    if (text) return parseJson(text);
  } else if (res.status === 401 || res.status === 403) {
    throw new Error(`auth ${res.status}`);
  } else {
    console.log(`interactions ${model} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  res = await fetch(`${API_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      contents: [{ parts: parts.map((p) => (p.type === "text" ? { text: p.text } : { inline_data: { mime_type: p.mime_type, data: p.data } })) }],
      generationConfig: { responseMimeType: "application/json", responseSchema: toOpenApiSchema(schema) },
    }),
  });
  if (!res.ok) throw new Error(`http ${res.status} ${(await res.text()).slice(0, 300)}`);
  const text = extractText(await res.json());
  if (!text) throw new Error("réponse vide");
  return parseJson(text);
}

/** Récupère le texte généré quel que soit le format de réponse. */
export function extractText(r) {
  if (!r || typeof r !== "object") return "";
  if (typeof r.output_text === "string") return r.output_text;
  const fromContent = (content) =>
    (Array.isArray(content) ? content : []).filter((c) => c && typeof c.text === "string" && c.type !== "thought").map((c) => c.text).join("");
  if (Array.isArray(r.steps)) {
    const t = r.steps.filter((s) => s?.type === "model_output").map((s) => fromContent(s.content)).join("");
    if (t) return t;
  }
  if (Array.isArray(r.outputs)) {
    const t = fromContent(r.outputs);
    if (t) return t;
  }
  const p = r.candidates?.[0]?.content?.parts;
  if (Array.isArray(p)) return p.filter((x) => !x.thought && typeof x.text === "string").map((x) => x.text).join("");
  return "";
}

function parseJson(text) {
  return JSON.parse(text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim());
}

/** generateContent (responseSchema) : types en MAJUSCULES, sans minimum/maximum/maxItems. */
export function toOpenApiSchema(s) {
  const out = { type: s.type.toUpperCase() };
  if (s.enum) out.enum = s.enum;
  if (s.items) out.items = toOpenApiSchema(s.items);
  if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toOpenApiSchema(v)]));
  if (s.required) out.required = s.required;
  return out;
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean);
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const ok = allowed.length === 0 || allowed.includes(origin) || isLocal;
  const h = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Access-Code",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (ok) h["Access-Control-Allow-Origin"] = origin || "*";
  return h;
}

function json(obj, status, cors, logDetail) {
  if (logDetail) console.log(logDetail);
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" },
  });
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}
