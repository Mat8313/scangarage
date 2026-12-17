// Envoi au Worker Cloudflare (qui seul détient la clé Gemini).
import { getSettings, isDemo } from "./settings.js";
import { blobToBase64 } from "./camera.js";
import { cleanCar, cleanSpecs } from "./carData.js";
import { demoScan, demoSpecs } from "./demo.js";

async function post(path, payload) {
  const { workerUrl, accessCode } = getSettings();
  if (!accessCode) throw new Error("Ajoute ton code d'accès dans l'onglet Profil.");

  const ctrl = new AbortController();
  // L'IA réfléchit longtemps (niveau « high ») : on lui laisse jusqu'à 90 s.
  const timer = setTimeout(() => ctrl.abort(), 90000);
  let res;
  try {
    res = await fetch(`${workerUrl.replace(/\/+$/, "")}${path}`, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "X-Access-Code": accessCode },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    throw new Error(e.name === "AbortError" ? "L'analyse prend trop de temps. Réessaie." : "Pas de connexion au serveur. Vérifie ton réseau.");
  } finally {
    clearTimeout(timer);
  }

  let body = {};
  try {
    body = await res.json();
  } catch { /* corps vide */ }
  if (!res.ok) {
    if (res.status === 401) throw new Error("Code d'accès invalide. Corrige-le dans l'onglet Profil.");
    throw new Error(body.message || `Erreur serveur (${res.status}).`);
  }
  return body;
}

/** Identifie la voiture à partir de 1 à 3 photos (Blob) d'une même voiture. En démo sans caméra, les photos valent null. */
export async function recognize(photos) {
  if (isDemo()) return demoScan(photos.length);
  const images = await Promise.all(photos.filter(Boolean).map(async (p) => ({ mime_type: p.type, image: await blobToBase64(p) })));
  const body = await post("/scan", { images });
  return { result: cleanCar(body.result), remaining: body.remaining ?? null };
}

/** Fiche technique d'une voiture choisie ou corrigée à la main. */
export async function fetchSpecs(car) {
  if (isDemo()) return demoSpecs(car);
  const body = await post("/specs", car);
  return { result: cleanSpecs(body.result), remaining: body.remaining ?? null };
}
