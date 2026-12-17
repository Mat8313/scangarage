import "@fontsource-variable/big-shoulders-display";
import "@fontsource-variable/archivo";
import "./styles.css";
import { revokeBlobUrls } from "./ui.js";

// Chaque écran est chargé à la demande (three.js n'est téléchargé que pour le showroom).
const SCREENS = {
  scan: () => import("./screens/scan.js"),
  garage: () => import("./screens/garage.js"),
  showroom: () => import("./screens/showroom.js"),
  profil: () => import("./screens/profile.js"),
};

const root = document.getElementById("screen");
let unmount = null;
let navId = 0;

async function route() {
  const [name, arg] = (location.hash.slice(1) || "scan").split("/");
  const tab = SCREENS[name] ? name : "scan";
  const id = ++navId;

  document.querySelectorAll("#tabbar a").forEach((a) => a.classList.toggle("active", a.dataset.tab === tab));
  if (unmount) {
    unmount();
    unmount = null;
  }
  root.replaceChildren();
  revokeBlobUrls();

  const mod = await SCREENS[tab]();
  if (id !== navId) return; // l'utilisateur a déjà changé d'onglet
  unmount = mod.mount(root, arg) || null;
}

window.addEventListener("hashchange", route);
route();

// Empêche le zoom double-tap / pinch de la page sur iOS (le showroom gère son propre pinch).
document.addEventListener("gesturestart", (e) => e.preventDefault());
