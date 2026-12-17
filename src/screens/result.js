// Carte de « découverte » après un scan : identification, certitude, fiche complète, correction.
import { el, blobUrl, toast, vibrate } from "../ui.js";
import { RARITY_VIBE } from "../rarity.js";
import { rejectionReason, SURE } from "../carData.js";
import { findByKey } from "../db.js";
import { fetchSpecs } from "../api.js";
import { carHeader, carDetails, confidenceBar } from "./carView.js";

const ANGLE_LABEL = { avant: "l'avant", arriere: "l'arrière", profil: "le profil", logo: "le logo ou le nom à l'arrière" };

/**
 * Affiche le résultat. Résout :
 *  { action: "add", data }   ajouter au garage (data éventuellement corrigée)
 *  { action: "more" }        prendre une photo de plus et relancer l'analyse
 *  { action: "retry" }       abandonner
 */
export function showResult({ result, photo, remaining, photoCount = 1, maxPhotos = 3 }) {
  const overlay = el("div.reveal");
  document.body.append(overlay);

  return new Promise((resolve) => {
    const close = (v) => {
      overlay.remove();
      resolve(v);
    };

    const reason = rejectionReason(result);
    if (reason) {
      vibrate([200]);
      overlay.append(
        el(
          "div.card",
          { style: { "--rc": "var(--danger)" } },
          el(
            "div.reject",
            {},
            el("div.big", {}, reason.title),
            el("p", {}, reason.text),
            el("button.btn.block", { onclick: () => close({ action: "retry" }) }, "Rescanner"),
          ),
        ),
      );
      return;
    }

    let data = { ...result };
    const card = el("div.card");
    overlay.append(el("div.rays"), card);
    vibrate(RARITY_VIBE[data.rarity]);

    async function render() {
      overlay.className = `reveal rarity-${data.rarity}`;
      const existing = await findByKey(data.make, data.model);
      const unsure = !data.corrected && (data.confidence < SURE || data.needs_more_angles);
      const canAddPhoto = unsure && photoCount < maxPhotos;
      const angle = ANGLE_LABEL[data.suggested_angle] || "un autre angle";

      card.replaceChildren(
        el("img.photo", { src: blobUrl(photo), alt: `Photo de la ${data.make} ${data.model}` }),
        el(
          "div.body",
          {},
          ...carHeader(data),
          confidenceBar(data),
          canAddPhoto &&
            el(
              "div.callout",
              {},
              el("p", {}, `Je ne suis pas encore sûr. Une photo de ${angle} me permettrait de vérifier.`),
              el("button.btn.cyan.block", { onclick: () => close({ action: "more" }) }, `Photographier ${angle}`),
            ),
          unsure && alternativesBlock(),
          ...carDetails(data),
          !unsure && alternativesBlock(),
          remaining != null && el("p.muted", { style: { fontSize: "13px", margin: "0 0 12px" } }, `Analyses restantes aujourd'hui : ${remaining}`),
          el(
            "div.actions",
            {},
            el("button.btn.block", { onclick: () => close({ action: "add", data }) }, existing ? `Ajouter au garage (déjà ×${existing.count})` : "Ajouter au garage"),
            el("button.btn.ghost.block", { onclick: () => close({ action: "retry" }) }, "Ne pas garder"),
          ),
        ),
      );
    }

    /** « Ce n'est pas ça ? » : alternatives proposées par l'IA + correction à la main. */
    function alternativesBlock() {
      const alts = (data.alternatives || []).filter((a) => !(a.make === data.make && a.model === data.model && a.generation === data.generation));
      const form = el("form.fix", { hidden: true }, [
        fixField("make", "Marque", data.make),
        fixField("model", "Modèle", data.model),
        fixField("generation", "Génération (facultatif)", ""),
        fixField("trim", "Version (facultatif)", ""),
        el("button.btn.cyan.block", { type: "submit" }, "Charger la bonne fiche"),
      ]);
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const f = new FormData(form);
        const car = Object.fromEntries(["make", "model", "generation", "trim"].map((k) => [k, String(f.get(k) || "").trim()]));
        if (!car.make || !car.model) return toast("Indique au moins la marque et le modèle.");
        correct(car);
      });
      return el(
        "section.spec-group.alts",
        {},
        el("h3", {}, "Ce n'est pas ça ?"),
        el(
          "div.alt-list",
          {},
          alts.map((a) =>
            el(
              "button.alt",
              { type: "button", onclick: () => correct({ make: a.make, model: a.model, generation: a.generation }) },
              el("b", {}, `${a.make} ${a.model}`),
              el("span", {}, [a.generation, a.confidence ? `${Math.round(a.confidence * 100)} %` : ""].filter(Boolean).join(", ")),
            ),
          ),
          el("button.alt", { type: "button", onclick: () => (form.hidden = !form.hidden) }, el("b", {}, "Corriger à la main"), el("span", {}, "marque, modèle…")),
        ),
        form,
      );
    }

    async function correct(car) {
      card.querySelectorAll("button").forEach((b) => (b.disabled = true));
      toast("Chargement de la fiche…", 8000);
      try {
        const { result: specs, remaining: rem } = await fetchSpecs(car);
        if (rem != null) remaining = rem;
        // On garde ce qui vient de la photo (couleur, indices) et on remplace l'identification et la fiche.
        data = {
          ...data,
          ...specs,
          confidence: 1,
          corrected: true,
          needs_more_angles: false,
          alternatives: [],
          visible_clues: [],
        };
        toast(`Fiche de la ${data.make} ${data.model} chargée`);
        vibrate(30);
      } catch (e) {
        toast(e.message);
      }
      render();
    }

    render();
  });
}

function fixField(name, label, value) {
  const input = el("input", { name, type: "text", maxlength: "60", autocomplete: "off", "aria-label": label, placeholder: label });
  input.value = value;
  return el("div.field", {}, el("label", {}, label, input));
}
