// Envoi de la photo au Worker Cloudflare (qui seul détient la clé Gemini).
import { getSettings, isDemo } from "./settings.js";
import { blobToBase64 } from "./camera.js";
import { cleanCar } from "./carData.js";
import { demoScan } from "./demo.js";

export async function recognize(photo) {
  if (isDemo()) return demoScan();

  const { workerUrl, accessCode } = getSettings();
  if (!accessCode) throw new Error("Ajoute ton code d'accès dans l'onglet Profil.");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 35000);
  let res;
  try {
    res = await fetch(`${workerUrl.replace(/\/+$/, "")}/scan`, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "X-Access-Code": accessCode },
      body: JSON.stringify({ mime_type: photo.type, image: await blobToBase64(photo) }),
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
  return { result: cleanCar(body.result), remaining: body.remaining ?? null, photo };
}
