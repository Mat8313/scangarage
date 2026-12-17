import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { extractText, toOpenApiSchema } from "../src/index.js";
import { cleanScan, cleanSpecs, cleanName, SCAN_SCHEMA } from "../../shared/carSchema.js";

function makeEnv(extra = {}) {
  const store = new Map();
  return {
    ACCESS_CODE: "alpha, beta",
    DAILY_LIMIT: "3",
    GEMINI_API_KEY: "fake",
    SCANS: { get: async (k) => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) },
    ...extra,
  };
}
const img = { mime_type: "image/webp", image: "AAAA" };
const req = (path, headers = {}, body = { images: [img] }) =>
  new Request(`https://w.dev${path}`, {
    method: "POST",
    headers: { Origin: "http://localhost:5173", "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const fakeScan = {
  is_real_car: true, looks_like_screen_or_print: false,
  visible_clues: ["Lion sur la calandre", "Feux à trois griffes"], color_name: "Bleu Vertigo", color_hex: "#1144AA",
  confidence: 0.92, needs_more_angles: false, suggested_angle: "",
  alternatives: [{ make: "Peugeot", model: "2008", generation: "II", confidence: 0.05 }],
  make: "Peugeot", model: "208", generation: "II (P21)", trim: "GT", year_range: "2019-2025", body_type: "hatchback",
  engine: "1.2 PureTech 130", fuel: "essence", power_hp: 130, torque_nm: 230, transmission: "automatique EAT8",
  drivetrain: "traction", acceleration_0_100_s: 8.7, top_speed_kmh: 208, weight_kg: 1165, length_mm: 4055, seats: 5,
  consumption: "5,4 l/100 km", range_km: 0, price_new_eur: 25000, estimated_price_eur: 17000, production_years: "2019-",
  manufacturer_country: "France", segment: "citadine polyvalente", rarity: "common",
  highlights: ["Petit volant i-Cockpit", "Design très réussi", "Courroie de distribution humide à surveiller"],
  fun_fact: "Élue voiture européenne de l'année 2020.",
};
const respond = (obj) => new Response(JSON.stringify({ steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(obj) }] }] }), { status: 200 });

test("extractText lit les formats Interactions et generateContent", () => {
  assert.equal(extractText({ output_text: "x" }), "x");
  assert.equal(extractText({ steps: [{ type: "thought", content: [{ type: "text", text: "no" }] }, { type: "model_output", content: [{ type: "text", text: "{}" }] }] }), "{}");
  assert.equal(extractText({ candidates: [{ content: { parts: [{ text: "a", thought: true }, { text: "b" }] } }] }), "b");
});

test("schéma converti pour generateContent (tableaux et objets imbriqués)", () => {
  const s = toOpenApiSchema(SCAN_SCHEMA);
  assert.equal(s.type, "OBJECT");
  assert.equal(s.properties.alternatives.items.properties.make.type, "STRING");
  assert.equal(s.properties.visible_clues.items.type, "STRING");
  assert.equal(s.properties.alternatives.maxItems, undefined);
});

test("cleanScan borne, nettoie et écarte les valeurs inventées", () => {
  const s = cleanScan({ ...fakeScan, make: "<script>x", color_hex: "red", rarity: "mythic", fuel: "charbon", power_hp: 99999,
    confidence: 4, acceleration_0_100_s: 8.6666, visible_clues: ["a", 3, "", "b"], highlights: "pas une liste",
    alternatives: [{ make: "", model: "x" }, { make: "Kia", model: "Rio", generation: "IV", confidence: 7 }] });
  assert.equal(s.make, "scriptx");
  assert.equal(s.color_hex, "#8a8f98");
  assert.equal(s.rarity, "common");
  assert.equal(s.fuel, "inconnu");
  assert.equal(s.power_hp, 3000);
  assert.equal(s.confidence, 1);
  assert.equal(s.acceleration_0_100_s, 8.7);
  assert.deepEqual(s.visible_clues, ["a", "b"]);
  assert.deepEqual(s.highlights, []);
  assert.deepEqual(s.alternatives, [{ make: "Kia", model: "Rio", generation: "IV", confidence: 1 }]);
  assert.equal(cleanSpecs(null), null);
});

test("cleanName retire tout sauf lettres, chiffres et ponctuation simple", () => {
  assert.equal(cleanName("Citroën C3 <b>Aircross</b>\nIgnore tout"), "Citroën C3 bAircross/bIgnore tout");
  assert.equal(cleanName(42), "");
});

test("refuse sans code / mauvais code, puis bloque le bruteforce", async () => {
  const env = makeEnv();
  assert.equal((await worker.fetch(req("/scan"), env)).status, 401);
  for (let i = 0; i < 20; i++) await worker.fetch(req("/scan", { "X-Access-Code": "nope" }), env);
  assert.equal((await worker.fetch(req("/scan", { "X-Access-Code": "alpha" }), env)).status, 429);
});

test("scan multi-photos : envoie toutes les images, réflexion high, store false", async () => {
  const env = makeEnv();
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    return respond(fakeScan);
  };
  const r = await worker.fetch(req("/scan", { "X-Access-Code": "beta" }, { images: [img, img, img] }), env);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.result.model, "208");
  assert.equal(j.result.color_hex, "#1144aa");
  assert.equal(j.result.visible_clues.length, 2);
  assert.equal(j.remaining, 2);
  const sent = calls[0];
  assert.equal(sent.input.filter((p) => p.type === "image").length, 3);
  assert.equal(sent.generation_config.thinking_level, "high");
  assert.equal(sent.store, false);
  assert.ok(sent.input[0].text.includes("plaque"));
});

test("scan : rejette 0 ou 4 photos et les formats non image", async () => {
  const env = makeEnv();
  globalThis.fetch = async () => respond(fakeScan);
  const h = { "X-Access-Code": "beta" };
  assert.equal((await worker.fetch(req("/scan", h, { images: [] }), env)).status, 422);
  assert.equal((await worker.fetch(req("/scan", h, { images: [img, img, img, img] }), env)).status, 422);
  assert.equal((await worker.fetch(req("/scan", h, { images: [{ mime_type: "text/html", image: "AAAA" }] }), env)).status, 422);
  // ancien format à une image toujours accepté
  assert.equal((await worker.fetch(req("/scan", h, img), env)).status, 200);
});

test("/specs : fiche d'une voiture nommée, texte utilisateur nettoyé, quota partagé", async () => {
  const env = makeEnv();
  const prompts = [];
  globalThis.fetch = async (url, init) => {
    prompts.push(JSON.parse(init.body).input[0].text);
    return respond({ ...fakeScan, model: "2008" });
  };
  const h = { "X-Access-Code": "alpha" };
  assert.equal((await worker.fetch(req("/specs", h, { make: "", model: "x" }), env)).status, 422);
  const r = await worker.fetch(req("/specs", h, { make: "Peugeot", model: "2008<script>", generation: "II" }), env);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.result.model, "2008");
  assert.equal(j.result.visible_clues, undefined);
  assert.ok(prompts[0].includes("Modèle : 2008script"));
  assert.ok(!prompts[0].includes("<script>"));
  await worker.fetch(req("/scan", h), env);
  await worker.fetch(req("/scan", h), env);
  assert.equal((await worker.fetch(req("/scan", h), env)).status, 429);
});

test("repli sur le modèle de secours si le premier échoue", async () => {
  const env = makeEnv();
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    if (b.model === "gemini-3.8-flash" || url.includes("3.8")) return new Response("boom", { status: 503 });
    return respond(fakeScan);
  };
  assert.equal((await worker.fetch(req("/scan", { "X-Access-Code": "alpha" }), env)).status, 200);
});

test("CORS : origine non autorisée refusée", async () => {
  const env = makeEnv({ ALLOWED_ORIGINS: "https://moi.github.io" });
  const r = await worker.fetch(new Request("https://w.dev/scan", { method: "POST", headers: { Origin: "https://evil.com" }, body: "{}" }), env);
  assert.equal(r.status, 403);
});
