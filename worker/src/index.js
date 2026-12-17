/**
 * ScanGarage — proxy Cloudflare Worker vers l'API Gemini.
 *
 * - Détient la clé Gemini (secret GEMINI_API_KEY) : le front ne la voit jamais.
 * - Vérifie un code d'accès partagé (header X-Access-Code) contre le secret ACCESS_CODE
 *   (plusieurs codes possibles, séparés par des virgules).
 * - Limite : DAILY_LIMIT scans / jour / code (compteur dans KV).
 * - Anti-bruteforce : 20 codes faux / heure / IP.
 * - Valide et nettoie la réponse du modèle avant de la renvoyer.
 */

const MAX_IMAGE_BYTES = 1_500_000; // base64 décodé, ~1024px WebP/JPEG tient largement
const ALLOWED_MIME = new Set(["image/webp", "image/jpeg", "image/png"]);
const BODY_TYPES = ["hatchback", "sedan", "wagon", "suv", "coupe", "convertible", "pickup", "van", "supercar"];
const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"];
const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

const SCHEMA = {
  type: "object",
  properties: {
    is_real_car: { type: "boolean" },
    looks_like_screen_or_print: { type: "boolean" },
    make: { type: "string" },
    model: { type: "string" },
    generation: { type: "string" },
    year_range: { type: "string" },
    body_type: { type: "string", enum: BODY_TYPES },
    color_name: { type: "string" },
    color_hex: { type: "string" },
    rarity: { type: "string", enum: RARITIES },
    estimated_price_eur: { type: "integer" },
    power_hp: { type: "integer" },
    top_speed_kmh: { type: "integer" },
    fun_fact: { type: "string" },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
  required: [
    "is_real_car", "looks_like_screen_or_print", "make", "model", "generation", "year_range",
    "body_type", "color_name", "color_hex", "rarity", "estimated_price_eur", "power_hp",
    "top_speed_kmh", "fun_fact", "confidence",
  ],
};

const PROMPT = `Tu es l'expert automobile de l'application ScanGarage.
Analyse la photo et identifie la voiture principale (la plus grande / la plus centrée).

Règles strictes :
- N'essaie JAMAIS de lire, transcrire ou mentionner une plaque d'immatriculation, ni aucun texte permettant d'identifier une personne. Ignore-les complètement.
- is_real_car = false si l'image ne montre pas une vraie voiture (jouet, maquette, dessin, moto, camion lourd, rien).
- looks_like_screen_or_print = true si la photo semble prise sur un écran (pixels, moiré, reflets d'écran, bords de moniteur/téléphone) ou sur une impression/affiche/magazine.
- make / model / generation : noms officiels (ex: "Peugeot", "208", "II (P21)").
- year_range : ex "2019-2023".
- color_hex : couleur de carrosserie dominante au format #RRGGBB.
- rarity, du point de vue d'un passant en France : common (voiture courante), uncommon, rare, epic (sportive/luxe rare), legendary (hypercar, collection, exemplaire très rare).
- estimated_price_eur : prix neuf approximatif (ou cote actuelle si ancienne), en euros, entier.
- power_hp et top_speed_kmh : version la plus probable, entiers.
- fun_fact : une anecdote courte et vraie, en français, 1 à 2 phrases.
- confidence : ta certitude entre 0 et 1 sur make+model.
Si ce n'est pas une voiture, remplis les champs texte avec "" et les nombres avec 0.`;

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const url = new URL(request.url);
    if (url.pathname === "/health") return json({ ok: true }, 200, cors);
    if (url.pathname !== "/scan" || request.method !== "POST") return json({ error: "not_found" }, 404, cors);
    if (!cors["Access-Control-Allow-Origin"]) return json({ error: "origin_refusee" }, 403, cors);

    // --- Auth ---
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const hour = new Date().toISOString().slice(0, 13);
    const failKey = `fail:${ip}:${hour}`;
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
    const day = new Date().toISOString().slice(0, 10);
    const quotaKey = `quota:${await sha256(code)}:${day}`;
    const used = Number((await env.SCANS.get(quotaKey)) || 0);
    if (used >= limit) {
      return json({ error: "quota", message: `Limite de ${limit} scans atteinte pour aujourd'hui.`, remaining: 0 }, 429, cors);
    }

    // --- Validation entrée ---
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "requete_invalide", message: "Corps JSON invalide." }, 400, cors);
    }
    const mime = String(body?.mime_type || "");
    const data = String(body?.image || "");
    if (!ALLOWED_MIME.has(mime) || !/^[A-Za-z0-9+/=]+$/.test(data)) {
      return json({ error: "image_invalide", message: "Image manquante ou format non supporté." }, 422, cors);
    }
    if ((data.length * 3) / 4 > MAX_IMAGE_BYTES) {
      return json({ error: "image_trop_grande", message: "Image trop lourde." }, 413, cors);
    }

    // --- Appel Gemini (avec repli sur modèle de secours) ---
    const models = String(env.GEMINI_MODELS || "gemini-3.8-flash,gemini-3.6-flash").split(",").map((m) => m.trim()).filter(Boolean);
    let raw = null;
    let lastErr = "";
    for (const model of models) {
      try {
        raw = await callGemini(env.GEMINI_API_KEY, model, mime, data);
        break;
      } catch (e) {
        lastErr = e.message;
        console.log(`Gemini ${model} échec: ${e.message}`);
      }
    }
    if (!raw) {
      return json({ error: "ia_indisponible", message: "L'IA ne répond pas, réessaie dans un instant." }, 502, cors, lastErr);
    }

    // Le scan est compté dès que l'IA a répondu (même si la voiture est rejetée).
    await env.SCANS.put(quotaKey, String(used + 1), { expirationTtl: 60 * 60 * 26 });

    const result = sanitize(raw);
    if (!result) return json({ error: "reponse_illisible", message: "Réponse de l'IA illisible, réessaie." }, 502, cors);
    return json({ result, remaining: limit - used - 1 }, 200, cors);
  },
};

/** Appel via l'Interactions API (API par défaut), puis repli sur generateContent (legacy). */
async function callGemini(key, model, mime, data) {
  const headers = { "Content-Type": "application/json", "x-goog-api-key": key };
  const thinking = model.includes("3.8") ? "low" : "minimal";

  let res = await fetch(`${API_BASE}/interactions`, {
    method: "POST",
    headers: { ...headers, "Api-Revision": "2026-05-20" },
    body: JSON.stringify({
      model,
      store: false,
      input: [
        { type: "text", text: PROMPT },
        { type: "image", data, mime_type: mime },
      ],
      response_format: { type: "text", mime_type: "application/json", schema: SCHEMA },
      generation_config: { thinking_level: thinking },
    }),
  });
  if (res.ok) {
    const text = extractText(await res.json());
    if (text) return parseJson(text);
  } else if (res.status === 401 || res.status === 403) {
    throw new Error(`auth ${res.status}`);
  }

  // Repli : generateContent
  res = await fetch(`${API_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data } }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: toOpenApiSchema(SCHEMA), temperature: 0.2 },
    }),
  });
  if (!res.ok) throw new Error(`http ${res.status} ${(await res.text()).slice(0, 200)}`);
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
  const parts = r.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) return parts.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
  return "";
}

function parseJson(text) {
  const cleaned = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  return JSON.parse(cleaned);
}

function toOpenApiSchema(s) {
  // generateContent (responseSchema) attend des types en MAJUSCULES et pas de minimum/maximum.
  const out = { type: s.type.toUpperCase() };
  if (s.enum) out.enum = s.enum;
  if (s.properties) {
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toOpenApiSchema(v)]));
  }
  if (s.required) out.required = s.required;
  return out;
}

/** La sortie du modèle est une donnée non fiable : on la valide et la borne. */
export function sanitize(r) {
  if (!r || typeof r !== "object") return null;
  const str = (v, max = 80) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "");
  const int = (v, min, max) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : 0;
  };
  const hex = /^#[0-9a-fA-F]{6}$/.test(r.color_hex) ? r.color_hex.toLowerCase() : "#8a8f98";
  const conf = Number(r.confidence);
  return {
    is_real_car: r.is_real_car === true,
    looks_like_screen_or_print: r.looks_like_screen_or_print === true,
    make: str(r.make, 40),
    model: str(r.model, 60),
    generation: str(r.generation, 60),
    year_range: str(r.year_range, 20),
    body_type: BODY_TYPES.includes(r.body_type) ? r.body_type : "sedan",
    color_name: str(r.color_name, 40),
    color_hex: hex,
    rarity: RARITIES.includes(r.rarity) ? r.rarity : "common",
    estimated_price_eur: int(r.estimated_price_eur, 0, 100_000_000),
    power_hp: int(r.power_hp, 0, 3000),
    top_speed_kmh: int(r.top_speed_kmh, 0, 600),
    fun_fact: str(r.fun_fact, 400),
    confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0,
  };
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
