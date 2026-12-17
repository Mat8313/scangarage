export const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"];

export const RARITY_LABEL = {
  common: "Commune",
  uncommon: "Peu commune",
  rare: "Rare",
  epic: "Épique",
  legendary: "Légendaire",
};

export const RARITY_COLOR = {
  common: "#c9d1dc",
  uncommon: "#3ddc84",
  rare: "#3aa0ff",
  epic: "#b45cff",
  legendary: "#ffb347",
};

/** Vibration de « découverte » : plus la voiture est rare, plus c'est long. */
export const RARITY_VIBE = {
  common: [40],
  uncommon: [40, 60, 40],
  rare: [60, 60, 60, 60, 90],
  epic: [80, 50, 80, 50, 160],
  legendary: [100, 60, 100, 60, 100, 60, 320],
};

export const BODY_LABEL = {
  hatchback: "Citadine / compacte",
  sedan: "Berline",
  wagon: "Break",
  suv: "SUV",
  coupe: "Coupé",
  convertible: "Cabriolet",
  pickup: "Pick-up",
  van: "Monospace / van",
  supercar: "Supercar",
};

export const rarityRank = (r) => RARITIES.indexOf(r);
