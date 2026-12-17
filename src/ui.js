// Petits utilitaires d'interface. Tout le texte passe par textContent (jamais innerHTML)
// car une partie vient de l'IA ou d'un fichier importé : ce sont des données non fiables.

/** el("div.cls", {attrs}, ...enfants) */
export function el(tag, attrs = {}, ...children) {
  const [name, ...classes] = tag.split(".");
  const node = document.createElement(name || "div");
  if (classes.length) node.className = classes.join(" ");
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") for (const [p, val] of Object.entries(v)) p.startsWith("--") ? node.style.setProperty(p, val) : (node.style[p] = val);
    else if (k in node && typeof v !== "string") node[k] = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), ms);
}

export function vibrate(pattern) {
  try {
    if ("vibrate" in navigator) navigator.vibrate(pattern);
  } catch { /* iOS : non supporté */ }
}

const nf = new Intl.NumberFormat("fr-FR");
export const fmtInt = (n) => nf.format(Math.round(n || 0));
export const fmtEur = (n) => {
  if (!n) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M€`;
  return `${nf.format(Math.round(n / 100) * 100)} €`;
};

/** URL d'objet pour un Blob, libérée quand on change d'écran. */
const urls = new Set();
export function blobUrl(blob) {
  if (!blob) return "";
  const u = URL.createObjectURL(blob);
  urls.add(u);
  return u;
}
export function revokeBlobUrls() {
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls.clear();
}
