// Garage : grille filtrable, stats globales, fiche détaillée.
import { el, blobUrl, fmtEur, fmtInt, toast } from "../ui.js";
import { listCars, deleteCar, addScan } from "../db.js";
import { RARITIES, RARITY_LABEL, BODY_LABEL, rarityRank } from "../rarity.js";
import { DEMO_CARS, demoPhoto } from "../demo.js";
import { carHeader, carDetails, confidenceBar, shortStats } from "./carView.js";

const filters = { make: "", rarity: "", body: "" };

export async function loadDemoGarage() {
  for (const d of DEMO_CARS) await addScan({ ...d }, await demoPhoto(d), null);
}

export function mount(root) {
  const page = el("section.page");
  root.append(page);
  let alive = true;

  async function render() {
    const cars = await listCars();
    if (!alive) return;
    page.replaceChildren(el("h1.page-title", {}, "Mon garage"));

    if (!cars.length) {
      page.append(
        el(
          "div.empty",
          {},
          el("p", {}, "Ton garage est vide. Scanne ta première voiture dans la rue pour l'ajouter ici."),
          el("a.btn", { href: "#scan" }, "Scanner une voiture"),
          el(
            "button.btn.ghost",
            {
              onclick: async () => {
                await loadDemoGarage();
                toast("3 voitures démo ajoutées");
                render();
              },
            },
            "Charger les 3 voitures démo",
          ),
        ),
      );
      return;
    }

    // Stats globales
    const value = cars.reduce((s, c) => s + c.data.estimated_price_eur * c.count, 0);
    const scans = cars.reduce((s, c) => s + c.count, 0);
    const rarest = [...cars].sort(
      (a, b) => rarityRank(b.data.rarity) - rarityRank(a.data.rarity) || b.data.estimated_price_eur - a.data.estimated_price_eur,
    )[0];
    page.append(
      el(
        "div.garage-head",
        {},
        el("div.stat", {}, el("b", {}, `${cars.length}/∞`), el("span", {}, "modèles scannés")),
        el("div.stat", {}, el("b", {}, fmtInt(scans)), el("span", {}, "scans au total")),
        el("div.stat", {}, el("b", {}, fmtEur(value)), el("span", {}, "valeur du garage")),
        el(
          "div.stat.wide",
          { class: `stat wide rarity-${rarest.data.rarity}` },
          el("span", {}, "La plus rare"),
          el("b", { style: { color: "var(--rc)" } }, `${rarest.data.make} ${rarest.data.model}`),
        ),
      ),
    );

    // Filtres
    const makes = [...new Set(cars.map((c) => c.data.make))].sort((a, b) => a.localeCompare(b, "fr"));
    const select = (label, key, options) => {
      const s = el(
        "select",
        { "aria-label": label, onchange: (e) => ((filters[key] = e.target.value), render()) },
        el("option", { value: "" }, label),
        options.map(([v, t]) => el("option", { value: v }, t)),
      );
      s.value = filters[key];
      return s;
    };
    page.append(
      el(
        "div.filters",
        {},
        select("Toutes les marques", "make", makes.map((m) => [m, m])),
        select("Toutes raretés", "rarity", RARITIES.map((r) => [r, RARITY_LABEL[r]])),
        select("Tous les types", "body", Object.entries(BODY_LABEL)),
      ),
    );

    const shown = cars.filter(
      (c) =>
        (!filters.make || c.data.make === filters.make) &&
        (!filters.rarity || c.data.rarity === filters.rarity) &&
        (!filters.body || c.data.body_type === filters.body),
    );
    if (!shown.length) {
      page.append(el("p.muted", {}, "Aucune voiture ne correspond à ces filtres."));
      return;
    }
    page.append(
      el(
        "div.grid",
        {},
        shown.map((c) =>
          el(
            "button.tile",
            { class: `tile rarity-${c.data.rarity}`, onclick: () => openSheet(c) },
            el("img", { src: blobUrl(c.photo), alt: "", loading: "lazy" }),
            el("span.bar"),
            c.count > 1 && el("span.count", {}, `×${c.count}`),
            el("div.meta", {}, el("div.m1", {}, c.data.make), el("div.m2", {}, c.data.model), el("div.m1", {}, shortStats(c.data))),
          ),
        ),
      ),
    );
  }

  function openSheet(c) {
    const d = c.data;
    const sheet = el("div.sheet", { onclick: (e) => e.target === sheet && sheet.remove() });
    const seen = new Date(c.firstSeen).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
    sheet.append(
      el(
        "div.panel",
        { class: `panel rarity-${d.rarity}` },
        el("img.photo", { src: blobUrl(c.photo), alt: `Photo de la ${d.make} ${d.model}`, style: { width: "100%", aspectRatio: "16/10", objectFit: "cover" } }),
        el(
          "div.body",
          {},
          ...carHeader(d),
          confidenceBar(d),
          ...carDetails(d),
          el(
            "p.muted",
            { style: { fontSize: "14px" } },
            `Scannée ${c.count} fois. Première fois le ${seen}.`,
            c.gps && " ",
            c.gps && el("a", { href: `https://www.openstreetmap.org/?mlat=${c.gps.lat}&mlon=${c.gps.lon}#map=15/${c.gps.lat}/${c.gps.lon}`, target: "_blank", rel: "noopener" }, "Voir le lieu"),
          ),
          el(
            "div.row-actions",
            {},
            el("button.btn.ghost", { onclick: () => sheet.remove() }, "Fermer"),
            el(
              "button.btn.danger",
              {
                onclick: async () => {
                  if (!confirm(`Retirer la ${d.make} ${d.model} du garage ? C'est définitif.`)) return;
                  await deleteCar(c.id);
                  sheet.remove();
                  toast("Voiture retirée");
                  render();
                },
              },
              "Supprimer",
            ),
          ),
        ),
      ),
    );
    document.body.append(sheet);
  }

  render();
  return () => {
    alive = false;
    document.querySelectorAll(".sheet").forEach((s) => s.remove());
  };
}
