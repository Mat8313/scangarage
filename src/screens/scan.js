// Écran Scan : viseur sur le flux caméra en direct (pas d'import de galerie).
import { el, toast, vibrate } from "../ui.js";
import { startCamera, stopCamera, captureFrame, cameraErrorMessage, getPosition } from "../camera.js";
import { recognize } from "../api.js";
import { addScan } from "../db.js";
import { isDemo } from "../settings.js";
import { demoPhoto, DEMO_CARS } from "../demo.js";
import { showResult } from "./result.js";
import { RARITY_LABEL } from "../rarity.js";

export function mount(root) {
  const demo = isDemo();
  const video = el("video", { autoplay: true, muted: true, playsinline: true });
  const status = el("div.status");
  const flash = el("div.flash");
  const shutter = el("button.shutter", { "aria-label": "Scanner la voiture" }, "SCAN");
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
    el("div.finder", {}, el("i"), el("i"), el("i"), el("i"), el("div.sweep"), el("div.hint", {}, "Cadre la voiture entière")),
    flash,
    el("div.shutter-zone", {}, shutter, status),
  );
  root.append(screen);

  let stream = null;
  let alive = true;
  let noCamera = false;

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
    status.textContent = "Analyse en cours…";

    try {
      const gpsPromise = getPosition();
      const photo = noCamera ? await demoPhoto(DEMO_CARS[0]) : await captureFrame(video);
      const res = await recognize(photo);
      const photoToKeep = res.photo || photo;
      const gps = await gpsPromise;
      if (!alive) return;
      screen.classList.remove("busy");
      status.textContent = "";
      const choice = await showResult({ ...res, photo: photoToKeep });
      if (choice === "add") {
        const { car, isNew } = await addScan(res.result, photoToKeep, gps);
        vibrate(isNew ? [30, 40, 30] : 30);
        toast(isNew ? `${car.data.make} ${car.data.model} ajoutée au garage (${RARITY_LABEL[car.data.rarity]})` : `Déjà au garage : ×${car.count}`);
      }
    } catch (e) {
      vibrate([150]);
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
