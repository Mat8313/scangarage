// Carte de « découverte » après un scan.
import { el, blobUrl, fmtEur, fmtInt, vibrate } from "../ui.js";
import { RARITY_LABEL, RARITY_VIBE, BODY_LABEL } from "../rarity.js";
import { rejectionReason } from "../carData.js";
import { findByKey } from "../db.js";

export function carStats(d) {
  return el(
    "div.stats",
    {},
    el("div.stat", {}, el("b", {}, d.power_hp ? `${fmtInt(d.power_hp)} ch` : "—"), el("span", {}, "Puissance")),
    el("div.stat", {}, el("b", {}, d.top_speed_kmh ? `${fmtInt(d.top_speed_kmh)} km/h` : "—"), el("span", {}, "Vitesse max")),
    el("div.stat", {}, el("b", {}, fmtEur(d.estimated_price_eur)), el("span", {}, "Valeur estimée")),
    el("div.stat", {}, el("b", {}, d.year_range || "—"), el("span", {}, "Années")),
  );
}

export function carHeader(d) {
  return [
    el("span.rarity-tag", {}, RARITY_LABEL[d.rarity]),
    el("div.car-make", {}, d.make),
    el("div.car-model", {}, d.model),
    el(
      "div.car-sub",
      {},
      el("span.swatch", { style: { background: d.color_hex } }),
      [d.color_name, BODY_LABEL[d.body_type], d.generation && `Gén. ${d.generation}`].filter(Boolean).join(", "),
    ),
  ];
}

/** Affiche le résultat. Résout "add" ou "retry". */
export async function showResult({ result, photo, remaining }) {
  const reason = rejectionReason(result);
  const overlay = el("div.reveal");
  document.body.append(overlay);

  return new Promise(async (resolve) => {
    const close = (v) => {
      overlay.remove();
      resolve(v);
    };

    if (reason) {
      vibrate([200]);
      overlay.append(
        el(
          "div.card.rarity-common",
          { style: { "--rc": "var(--danger)" } },
          el(
            "div.reject",
            {},
            el("div.big", {}, reason.title),
            el("p", {}, reason.text),
            el("button.btn.block", { onclick: () => close("retry") }, "Rescanner"),
          ),
        ),
      );
      return;
    }

    const existing = await findByKey(result.make, result.model);
    overlay.classList.add(`rarity-${result.rarity}`);
    vibrate(RARITY_VIBE[result.rarity]);

    const addLabel = existing ? `Ajouter au garage (déjà ×${existing.count})` : "Ajouter au garage";
    overlay.append(
      el("div.rays"),
      el(
        "div.card",
        {},
        el("img.photo", { src: blobUrl(photo), alt: `Photo de la ${result.make} ${result.model}` }),
        el(
          "div.body",
          {},
          ...carHeader(result),
          carStats(result),
          result.fun_fact && el("p.funfact", {}, result.fun_fact),
          remaining != null && el("p.muted", { style: { fontSize: "13px", margin: "0 0 12px" } }, `Scans restants aujourd'hui : ${remaining}`),
          el(
            "div.actions",
            {},
            el("button.btn.block", { onclick: () => close("add") }, addLabel),
            el("button.btn.ghost.block", { onclick: () => close("retry") }, "Ne pas garder"),
          ),
        ),
      ),
    );
  });
}
