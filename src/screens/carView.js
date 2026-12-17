// Affichage d'une fiche voiture complète (carte de scan et fiche du garage).
import { el, fmtEur, fmtInt } from "../ui.js";
import { RARITY_LABEL, BODY_LABEL } from "../rarity.js";

const FUEL = {
  essence: "Essence", diesel: "Diesel", hybride: "Hybride", hybride_rechargeable: "Hybride rechargeable",
  electrique: "Électrique", gpl: "GPL", ethanol: "Éthanol (E85)", inconnu: "",
};
const DRIVE = { traction: "Traction (avant)", propulsion: "Propulsion (arrière)", integrale: "Intégrale (4 roues)", inconnu: "" };

const unit = (n, u, dec = 0) => (n ? `${n.toLocaleString("fr-FR", { maximumFractionDigits: dec })} ${u}` : "");

export function carHeader(d) {
  const sub = [d.generation && `Génération ${d.generation}`, d.trim, d.year_range].filter(Boolean).join(", ");
  return [
    el("span.rarity-tag", {}, RARITY_LABEL[d.rarity]),
    el("div.car-make", {}, d.make),
    el("div.car-model", {}, d.model),
    sub && el("div.car-sub", {}, sub),
    el(
      "div.car-sub",
      {},
      el("span.swatch", { style: { background: d.color_hex } }),
      [d.color_name, BODY_LABEL[d.body_type]].filter(Boolean).join(", "),
    ),
  ];
}

export function confidenceBar(d) {
  const pct = Math.round((d.confidence || 0) * 100);
  const level = d.corrected ? "ok" : pct >= 80 ? "ok" : pct >= 50 ? "mid" : "low";
  return el(
    "div.confidence",
    { class: `confidence ${level}` },
    el("div.conf-label", {}, el("span", {}, d.corrected ? "Identification confirmée par toi" : "Certitude de l'identification"), el("b", {}, d.corrected ? "✓" : `${pct} %`)),
    el("div.conf-track", {}, el("i", { style: { width: `${d.corrected ? 100 : pct}%` } })),
  );
}

function specGroup(title, rows) {
  const shown = rows.filter(([, v, always]) => v || always);
  if (!shown.length) return null;
  return el(
    "section.spec-group",
    {},
    el("h3", {}, title),
    el("dl", {}, shown.map(([k, v]) => [el("dt", {}, k), el("dd", { class: v ? "" : "unknown" }, v || "—")])),
  );
}

/** Fiche technique complète. Une valeur inconnue s'affiche « — » : l'IA a pour consigne de ne rien inventer. */
export function carDetails(d) {
  const electric = d.fuel === "electrique" || d.fuel === "hybride_rechargeable";
  return [
    d.visible_clues?.length &&
      el("section.spec-group", {}, el("h3", {}, "Indices repérés sur la photo"), el("ul.clues", {}, d.visible_clues.map((c) => el("li", {}, c)))),
    specGroup("Moteur", [
      ["Motorisation", d.engine, true],
      ["Énergie", FUEL[d.fuel], true],
      ["Puissance", unit(d.power_hp, "ch"), true],
      ["Couple", unit(d.torque_nm, "Nm"), true],
      ["Boîte", d.transmission, true],
      ["Transmission", DRIVE[d.drivetrain], true],
    ]),
    specGroup("Performances", [
      ["0 à 100 km/h", unit(d.acceleration_0_100_s, "s", 1), true],
      ["Vitesse max", unit(d.top_speed_kmh, "km/h"), true],
      ["Consommation", d.consumption, true],
      ["Autonomie électrique", unit(d.range_km, "km"), electric],
    ]),
    specGroup("Gabarit", [
      ["Longueur", d.length_mm ? `${(d.length_mm / 1000).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} m` : "", true],
      ["Poids", unit(d.weight_kg, "kg"), true],
      ["Places", d.seats ? String(d.seats) : "", true],
      ["Catégorie", d.segment, true],
    ]),
    specGroup("Marché", [
      ["Prix neuf", d.price_new_eur ? fmtEur(d.price_new_eur) : "", true],
      ["Cote actuelle", d.estimated_price_eur ? fmtEur(d.estimated_price_eur) : "", true],
      ["Production", d.production_years, true],
      ["Pays de la marque", d.manufacturer_country, true],
    ]),
    d.highlights?.length && el("section.spec-group", {}, el("h3", {}, "À savoir"), el("ul.clues", {}, d.highlights.map((h) => el("li", {}, h)))),
    d.fun_fact && el("p.funfact", {}, d.fun_fact),
    el("p.disclaimer", {}, "Fiche établie par l'IA pour la version la plus probable. Les valeurs « — » sont inconnues plutôt qu'inventées."),
  ];
}

/** Stats courtes pour les tuiles du garage. */
export function shortStats(d) {
  return [d.power_hp && `${fmtInt(d.power_hp)} ch`, d.estimated_price_eur && fmtEur(d.estimated_price_eur)].filter(Boolean).join(", ");
}
