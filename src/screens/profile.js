// Profil : pseudo, code d'accès, adresse du serveur, mode démo, sauvegarde.
import { el, toast } from "../ui.js";
import { getSettings, saveSettings } from "../settings.js";
import { exportGarage, importGarage, clearGarage } from "../db.js";

export function mount(root) {
  const s = getSettings();
  const field = (id, label, input, help) =>
    el("div.field", {}, el("label", { for: id }, label), input, help && el("div.help", {}, help));

  const pseudo = el("input", { id: "pseudo", type: "text", maxlength: "24", autocomplete: "nickname", placeholder: "Ton pseudo" });
  pseudo.value = s.pseudo;
  const code = el("input", { id: "code", type: "password", maxlength: "64", autocomplete: "off", placeholder: "Code donné par l'admin" });
  code.value = s.accessCode;
  const worker = el("input", { id: "worker", type: "url", placeholder: "https://scangarage-proxy….workers.dev", autocomplete: "off" });
  worker.value = s.workerUrl;
  const demo = el("input", { id: "demo", type: "checkbox", role: "switch" });
  demo.checked = s.demo;

  const save = () => {
    const url = worker.value.trim();
    if (url && !/^https:\/\/[^\s]+$/.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) {
      return toast("L'adresse du serveur doit commencer par https://");
    }
    saveSettings({ pseudo: pseudo.value.trim(), accessCode: code.value.trim(), workerUrl: url, demo: demo.checked });
    toast("Profil enregistré");
  };
  [pseudo, code, worker].forEach((i) => i.addEventListener("change", save));
  demo.addEventListener("change", save);

  const fileInput = el("input", { type: "file", accept: "application/json,.json", hidden: true });
  fileInput.addEventListener("change", async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    try {
      if (f.size > 200_000_000) throw new Error("Fichier trop gros.");
      const { added, merged } = await importGarage(JSON.parse(await f.text()));
      toast(`Import terminé : ${added} ajoutée(s), ${merged} fusionnée(s)`);
    } catch (e) {
      toast(e instanceof SyntaxError ? "Ce fichier n'est pas un JSON valide." : e.message);
    }
    fileInput.value = "";
  });

  const page = el(
    "section.page",
    {},
    el("h1.page-title", {}, "Profil"),
    field("pseudo", "Pseudo", pseudo),
    field("code", "Code d'accès", code, "Il te permet d'utiliser la reconnaissance. Il reste sur ce téléphone."),
    el(
      "label.toggle",
      { for: "demo" },
      el("span", {}, el("b", {}, "Mode démo"), el("br"), el("span.muted", { style: { fontSize: "13px" } }, s.workerUrl ? "Scans factices, sans réseau, pour tester." : "Toujours actif tant qu'aucun serveur n'est configuré.")),
      demo,
    ),
    el(
      "details",
      { style: { marginBottom: "16px" } },
      el("summary", { style: { minHeight: "44px", fontWeight: 700 } }, "Réglage avancé : adresse du serveur"),
      field("worker", "Adresse du Worker", worker, "Déjà remplie si l'admin l'a configurée. Sans adresse, l'app reste en mode démo."),
    ),
    el(
      "div.section",
      {},
      el("h2", {}, "Sauvegarde"),
      el("p.muted", { style: { margin: 0 } }, "Ton garage n'existe que sur ce téléphone. Exporte-le de temps en temps."),
      el(
        "button.btn.cyan.block",
        {
          onclick: async () => {
            const data = await exportGarage(getSettings().pseudo);
            const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
            const a = el("a", { href: URL.createObjectURL(blob), download: `scangarage-${new Date().toISOString().slice(0, 10)}.json` });
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
            toast(`${data.cars.length} voiture(s) exportée(s)`);
          },
        },
        "Exporter mon garage",
      ),
      el("button.btn.ghost.block", { onclick: () => fileInput.click() }, "Importer une sauvegarde"),
      fileInput,
      el(
        "button.btn.danger.block",
        {
          onclick: async () => {
            if (!confirm("Vider tout le garage de ce téléphone ? C'est définitif (pense à exporter avant).")) return;
            await clearGarage();
            toast("Garage vidé");
          },
        },
        "Vider le garage",
      ),
    ),
    el("p.muted", { style: { fontSize: "12px", marginTop: "24px" } }, `ScanGarage v${__APP_VERSION__}. Les photos et positions restent sur ton téléphone ; seule la photo du scan est envoyée pour l'analyse, et aucune plaque n'est lue.`),
  );
  root.append(page);
  return () => {};
}
