// Validation côté appareil des fiches voiture (réponse du Worker ou fichier importé).
import { RARITIES } from "./rarity.js";

export const BODY_TYPES = ["hatchback", "sedan", "wagon", "suv", "coupe", "convertible", "pickup", "van", "supercar"];

export function cleanCar(r) {
  if (!r || typeof r !== "object") return null;
  const str = (v, max = 80) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "");
  const int = (v, min, max) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : 0;
  };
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
    color_hex: /^#[0-9a-fA-F]{6}$/.test(r.color_hex) ? r.color_hex.toLowerCase() : "#8a8f98",
    rarity: RARITIES.includes(r.rarity) ? r.rarity : "common",
    estimated_price_eur: int(r.estimated_price_eur, 0, 100_000_000),
    power_hp: int(r.power_hp, 0, 3000),
    top_speed_kmh: int(r.top_speed_kmh, 0, 600),
    fun_fact: str(r.fun_fact, 400),
    confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0,
  };
}

/** Pourquoi refuser un scan ? Renvoie null si c'est accepté. */
export function rejectionReason(r) {
  if (!r) return { title: "Analyse ratée", text: "La réponse est illisible. Réessaie." };
  if (r.looks_like_screen_or_print) {
    return { title: "Bien essayé", text: "Ça ressemble à un écran ou à une photo imprimée. Scanne une vraie voiture, dans la rue." };
  }
  if (!r.is_real_car || !r.make || !r.model) {
    return { title: "Aucune voiture", text: "Pas de voiture reconnue. Cadre-la bien en entier, de côté ou de 3/4." };
  }
  if (r.confidence < 0.5) {
    return { title: "Trop flou pour moi", text: `Je ne suis sûr qu'à ${Math.round(r.confidence * 100)} %. Rapproche-toi et rescanne.` };
  }
  return null;
}

/** Clé de doublon : même marque + même modèle, sans accents ni espaces. */
export function carKey(make, model) {
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${norm(make)}|${norm(model)}`;
}
