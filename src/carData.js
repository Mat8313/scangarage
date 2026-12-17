// Règles côté application. Le schéma et le nettoyage viennent du fichier partagé avec le Worker.
export { BODY_TYPES, cleanScan as cleanCar, cleanSpecs } from "../shared/carSchema.js";

/** Seuil sous lequel on demande une photo de plus avant d'accepter. */
export const SURE = 0.8;

/** Pourquoi refuser un scan ? Renvoie null si c'est accepté. */
export function rejectionReason(r) {
  if (!r) return { title: "Analyse ratée", text: "La réponse est illisible. Réessaie." };
  if (r.looks_like_screen_or_print) {
    return { title: "Bien essayé", text: "Ça ressemble à un écran ou à une photo imprimée. Scanne une vraie voiture, dans la rue." };
  }
  if (!r.is_real_car || !r.make || !r.model) {
    return { title: "Aucune voiture", text: "Pas de voiture reconnue. Cadre-la bien en entier, de côté ou de 3/4." };
  }
  if (r.confidence < 0.5 && !r.alternatives?.length) {
    return { title: "Trop flou pour moi", text: `Je ne suis sûr qu'à ${Math.round(r.confidence * 100)} %. Rapproche-toi et rescanne.` };
  }
  return null;
}

/** Clé de doublon : même marque + même modèle, sans accents ni espaces. */
export function carKey(make, model) {
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${norm(make)}|${norm(model)}`;
}
