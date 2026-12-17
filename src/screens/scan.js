// Écran Scan : viseur sur le flux caméra en direct (pas d'import de galerie).
// Si l'IA hésite, on ajoute une 2e puis 3e photo de la même voiture et on relance l'analyse sur toutes.
import { el, toast, vibrate } from "../ui.js";
import { startCamera, stopCamera, captureFrame, cameraErrorMessage, getPosition } from "../camera.js";
import { recognize } from "../api.js";
import { addScan } from "../db.js";
import { isDemo } from "../settings.js";
import { showResult } from "./result.js";
import { RARITY_LABEL } from "../rarity.js";

const MAX_PHOTOS = 3;
const ANGLE_HINT = { avant: "l'avant", arriere: "l'arrière", profil: "le profil", logo: "le logo ou le nom à l'arrière" };

export function mount(root) {
  const demo = isDemo();
  const video = el("video", { autoplay: true, muted: true, playsinline: true });
  const status = el("div.status");
  const flash = el("div.flash");
  const hint = el("div.hint", {}, "Cadre la voiture entière");
  const shutter = el("button.shutter", { "aria-label": "Scanner la voiture" }, "SCAN");
  const stepChip = el("button.chip.step", { hidden: true, onclick: () => reset("Scan annulé") });
  const screen = el(
    "section.scan",
    {},
    video,
    el(
      "div.hud-top",
      {},
      el("div.brand", {}, "Scan", el("b", {}, "Garage")),
      demo ? el("span.chip.demo", {}, "Mode démo") : el("span.chip", {}, "● En ligne"),
    ),
    el("div.finder", {}, el("i"), el("i"), el("i"), el("i"), el("div.sweep"), hint),
    flash,
    el("div.shutter-zone", {}, stepChip, shutter, status),
  );
  root.append(screen);

  let stream = null;
  let alive = true;
  let noCamera = false;
  let photos = [];
  let gpsPromise = null;

  function reset(msg) {
    photos = [];
    gpsPromise = null;
    stepChip.hidden = true;
    hint.textContent = "Cadre la voiture entière";
    if (msg) toast(msg);
  }

  function askMore(angle) {
    const what = ANGLE_HINT[angle] || "un autre angle";
    hint.textContent = `Photo ${photos.length + 1}/${MAX_PHOTOS} : ${what}`;
    stepChip.textContent = `Photo ${photos.length + 1}/${MAX_PHOTOS}, ${what}. Annuler ✕`;
    stepChip.hidden = false;
    status.textContent = `Place-toi face à ${what}, puis appuie sur SCAN.`;
  }

  startCamera(video)
    .then((s) => {
      if (!alive) return stopCamera(s);
      stream = s;
    })
    .catch((err) => {
      noCamera = true;
      screen.classList.add("no-cam");
      video.replaceWith(
        el(
          "div.nocam",
          {},
          el("div.brand", {}, "Caméra indisponible"),
          el("p", {}, cameraErrorMessage(err)),
          demo && el("p.muted", {}, "En mode démo, tu peux quand même appuyer sur SCAN."),
        ),
      );
    });

  shutter.addEventListener("click", async () => {
    if (screen.classList.contains("busy")) return;
    if (noCamera && !demo) return toast("Il faut la caméra pour scanner.");
    vibrate(30);
    flash.classList.remove("go");
    void flash.offsetWidth;
    flash.classList.add("go");
    screen.classList.add("busy");
    shutter.disabled = true;
    status.textContent = photos.length ? "Nouvelle analyse avec toutes les photos…" : "Analyse en cours…";

    try {
      gpsPromise ||= getPosition();
      if (!noCamera) photos.push(await captureFrame(video, 1600));
      const count = noCamera ? photos.length + 1 : photos.length;
      if (noCamera) photos.push(null); // mode démo sans caméra : pas de vraie photo

      const res = await recognize(photos);
      const shown = (demo && res.demoPhoto) || photos[0];
      if (!alive) return;
      screen.classList.remove("busy");
      status.textContent = "";

      const choice = await showResult({ result: res.result, photo: shown, remaining: res.remaining, photoCount: count, maxPhotos: MAX_PHOTOS });
      if (choice.action === "more") {
        askMore(res.result.suggested_angle);
        return;
      }
      if (choice.action === "add") {
        const { car, isNew } = await addScan(choice.data, shown, await gpsPromise);
        vibrate(isNew ? [30, 40, 30] : 30);
        toast(isNew ? `${car.data.make} ${car.data.model} ajoutée au garage (${RARITY_LABEL[car.data.rarity]})` : `Déjà au garage : ×${car.count}`);
      }
      reset();
    } catch (e) {
      vibrate([150]);
      // La dernière photo n'a pas pu être analysée : on la retire pour pouvoir réessayer.
      photos.pop();
      status.textContent = e.message || "Échec de l'analyse.";
    } finally {
      screen.classList.remove("busy");
      shutter.disabled = false;
    }
  });

  return () => {
    alive = false;
    stopCamera(stream);
  };
}
