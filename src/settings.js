// Réglages locaux (pseudo, code d'accès, URL du Worker, mode démo).
const KEY = "scangarage.settings";
const DEFAULTS = {
  pseudo: "",
  accessCode: "",
  workerUrl: import.meta.env.VITE_WORKER_URL || "",
  demo: false,
};

export function getSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

/** Le mode démo est actif si on l'a coché, ou si rien n'est configuré pour le vrai scan. */
export function isDemo() {
  const s = getSettings();
  return s.demo || !s.workerUrl;
}
