import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { sanitize, extractText } from "../src/index.js";

// KV en mémoire pour simuler Cloudflare
function makeEnv(extra = {}) {
  const store = new Map();
  return {
    ACCESS_CODE: "alpha, beta",
    DAILY_LIMIT: "2",
    GEMINI_API_KEY: "fake",
    SCANS: { get: async (k) => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) },
    ...extra,
  };
}
const req = (headers = {}, body = { mime_type: "image/webp", image: "AAAA" }) =>
  new Request("https://w.dev/scan", {
    method: "POST",
    headers: { Origin: "http://localhost:5173", "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const fakeCar = { is_real_car: true, looks_like_screen_or_print: false, make: "Peugeot", model: "208", generation: "II", year_range: "2019-2024", body_type: "hatchback", color_name: "Bleu", color_hex: "#1144AA", rarity: "common", estimated_price_eur: 21000, power_hp: 100, top_speed_kmh: 188, fun_fact: "Élue voiture de l'année 2020.", confidence: 0.92 };

test("extractText lit les formats Interactions et generateContent", () => {
  assert.equal(extractText({ output_text: "x" }), "x");
  assert.equal(extractText({ steps: [{ type: "thought", content: [{ type: "text", text: "no" }] }, { type: "model_output", content: [{ type: "text", text: "{}" }] }] }), "{}");
  assert.equal(extractText({ candidates: [{ content: { parts: [{ text: "a", thought: true }, { text: "b" }] } }] }), "b");
});

test("sanitize borne et nettoie la sortie du modèle", () => {
  const s = sanitize({ ...fakeCar, make: "<script>x", color_hex: "red", rarity: "mythic", body_type: "tank", power_hp: 99999, confidence: 4 });
  assert.equal(s.make, "scriptx");
  assert.equal(s.color_hex, "#8a8f98");
  assert.equal(s.rarity, "common");
  assert.equal(s.body_type, "sedan");
  assert.equal(s.power_hp, 3000);
  assert.equal(s.confidence, 1);
  assert.equal(sanitize(null), null);
});

test("refuse sans code / mauvais code, puis bloque le bruteforce", async () => {
  const env = makeEnv();
  assert.equal((await worker.fetch(req(), env)).status, 401);
  assert.equal((await worker.fetch(req({ "X-Access-Code": "nope" }), env)).status, 401);
  for (let i = 0; i < 20; i++) await worker.fetch(req({ "X-Access-Code": "nope" }), env);
  assert.equal((await worker.fetch(req({ "X-Access-Code": "alpha" }), env)).status, 429);
});

test("valide l'image, appelle Gemini, applique le quota", async () => {
  const env = makeEnv();
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), key: init.headers["x-goog-api-key"] });
    return new Response(JSON.stringify({ steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(fakeCar) }] }] }), { status: 200 });
  };
  assert.equal((await worker.fetch(req({ "X-Access-Code": "beta" }, { mime_type: "text/html", image: "AAAA" }), env)).status, 422);
  const r1 = await worker.fetch(req({ "X-Access-Code": "beta" }), env);
  assert.equal(r1.status, 200);
  const j = await r1.json();
  assert.equal(j.result.make, "Peugeot");
  assert.equal(j.result.color_hex, "#1144aa");
  assert.equal(j.remaining, 1);
  assert.equal(calls[0].body.model, "gemini-3.8-flash");
  assert.equal(calls[0].body.store, false);
  assert.equal(calls[0].key, "fake");
  assert.equal((await worker.fetch(req({ "X-Access-Code": "beta" }), env)).status, 200);
  assert.equal((await worker.fetch(req({ "X-Access-Code": "beta" }), env)).status, 429);
  // quota séparé pour l'autre code
  assert.equal((await worker.fetch(req({ "X-Access-Code": "alpha" }), env)).status, 200);
});

test("repli sur le modèle de secours si le premier échoue", async () => {
  const env = makeEnv();
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    if (b.model === "gemini-3.8-flash" || url.includes("3.8")) return new Response("boom", { status: 503 });
    return new Response(JSON.stringify({ output_text: JSON.stringify(fakeCar) }), { status: 200 });
  };
  const r = await worker.fetch(req({ "X-Access-Code": "alpha" }), env);
  assert.equal(r.status, 200);
});

test("CORS : origine non autorisée refusée", async () => {
  const env = makeEnv({ ALLOWED_ORIGINS: "https://moi.github.io" });
  const r = await worker.fetch(new Request("https://w.dev/scan", { method: "POST", headers: { Origin: "https://evil.com" }, body: "{}" }), env);
  assert.equal(r.status, 403);
});
