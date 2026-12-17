// Mode démo : 3 voitures factices, sans réseau.
import { canvasToImage } from "./camera.js";

const base = { is_real_car: true, looks_like_screen_or_print: false, needs_more_angles: false, suggested_angle: "", alternatives: [] };

export const DEMO_CARS = [
  {
    ...base,
    make: "Renault", model: "Clio", generation: "V", trim: "TCe 90", year_range: "2019-2025", body_type: "hatchback",
    color_name: "Rouge Flamme", color_hex: "#c8102e", rarity: "common", confidence: 0.94,
    visible_clues: ["Losange Renault sur la calandre", "Feux avant en C", "Ligne de caisse plongeante", "Poignées arrière cachées dans le montant"],
    engine: "1.0 TCe 3 cylindres turbo", fuel: "essence", power_hp: 91, torque_nm: 160, transmission: "manuelle 5", drivetrain: "traction",
    acceleration_0_100_s: 12.2, top_speed_kmh: 178, weight_kg: 0, length_mm: 4050, seats: 5, consumption: "5,4 l/100 km", range_km: 0,
    price_new_eur: 19000, estimated_price_eur: 12500, production_years: "2019-", manufacturer_country: "France", segment: "citadine polyvalente",
    highlights: ["Intérieur bien plus soigné que la Clio IV", "Existe en hybride E-Tech", "Coffre parmi les plus grands de sa catégorie"],
    fun_fact: "Toutes générations confondues, la Clio s'est vendue à plus de 15 millions d'exemplaires.",
  },
  {
    ...base,
    make: "Porsche", model: "911 Carrera", generation: "992", trim: "Carrera S", year_range: "2019-2024", body_type: "coupe",
    color_name: "Bleu Requin", color_hex: "#3e6fa8", rarity: "epic", confidence: 0.93,
    visible_clues: ["Phares ronds à 4 points LED", "Bandeau lumineux arrière continu", "Silhouette fastback typique 911", "Grille d'aération verticale sur le capot moteur"],
    alternatives: [{ make: "Porsche", model: "911 Carrera", generation: "991.2", confidence: 0.05 }],
    engine: "3.0 flat-6 biturbo", fuel: "essence", power_hp: 450, torque_nm: 530, transmission: "automatique PDK 8", drivetrain: "propulsion",
    acceleration_0_100_s: 3.7, top_speed_kmh: 308, weight_kg: 1515, length_mm: 4519, seats: 4, consumption: "10,7 l/100 km", range_km: 0,
    price_new_eur: 130000, estimated_price_eur: 115000, production_years: "2019-", manufacturer_country: "Allemagne", segment: "sportive",
    highlights: ["Moteur toujours à l'arrière, comme depuis 1963", "Utilisable au quotidien malgré ses performances", "Décote très faible"],
    fun_fact: "La silhouette de la 911, dessinée par Ferdinand Alexander « Butzi » Porsche, est restée reconnaissable depuis 1963.",
  },
  {
    ...base,
    make: "Lamborghini", model: "Revuelto", generation: "LB744", trim: "", year_range: "2023-2025", body_type: "supercar",
    color_name: "Verde Mantis", color_hex: "#7ad21f", rarity: "legendary", confidence: 0.9,
    visible_clues: ["Signature lumineuse en Y", "Portes en élytre", "Échappements hexagonaux hauts", "Taureau sur le capot avant"],
    engine: "6.5 V12 atmosphérique + 3 moteurs électriques", fuel: "hybride_rechargeable", power_hp: 1015, torque_nm: 0, transmission: "double embrayage 8",
    drivetrain: "integrale", acceleration_0_100_s: 2.5, top_speed_kmh: 350, weight_kg: 1772, length_mm: 4947, seats: 2, consumption: "", range_km: 10,
    price_new_eur: 510000, estimated_price_eur: 0, production_years: "2023-", manufacturer_country: "Italie", segment: "hypercar",
    highlights: ["Premier V12 hybride rechargeable de Lamborghini", "Peut rouler en 100 % électrique sur une courte distance", "Châssis monocoque en carbone"],
    fun_fact: "Successeur de l'Aventador, c'est la première Lamborghini hybride rechargeable : un V12 épaulé par trois moteurs électriques.",
  },
];

/** La 911 de démo montre le cas « je ne suis pas sûr » : avec une seule photo, l'IA hésite et demande l'arrière. */
const UNSURE_911 = {
  confidence: 0.58, needs_more_angles: true, suggested_angle: "arriere",
  visible_clues: ["Phares ronds à 4 points LED", "Silhouette fastback typique 911"],
  alternatives: [
    { make: "Porsche", model: "911 Carrera", generation: "991.2", confidence: 0.3 },
    { make: "Porsche", model: "718 Cayman", generation: "982", confidence: 0.08 },
  ],
};

let next = 0;
export async function demoScan(photoCount = 1) {
  await new Promise((r) => setTimeout(r, 1600));
  const car = DEMO_CARS[next % DEMO_CARS.length];
  if (car.model === "911 Carrera" && photoCount === 1) {
    return { result: { ...car, ...UNSURE_911 }, remaining: null, demoPhoto: await demoPhoto(car) };
  }
  next++;
  return { result: { ...car }, remaining: null, demoPhoto: await demoPhoto(car) };
}

export async function demoSpecs(car) {
  await new Promise((r) => setTimeout(r, 900));
  const known = DEMO_CARS.find((d) => d.make === car.make && d.model === car.model && (!car.generation || d.generation === car.generation));
  if (known) return { result: { ...known }, remaining: null };
  // Voiture inconnue de la démo : fiche vide plutôt qu'inventée.
  return {
    result: {
      ...DEMO_CARS[0], ...car, trim: car.trim || "", engine: "", fuel: "inconnu", power_hp: 0, torque_nm: 0, transmission: "", drivetrain: "inconnu",
      acceleration_0_100_s: 0, top_speed_kmh: 0, weight_kg: 0, length_mm: 0, seats: 0, consumption: "", range_km: 0, price_new_eur: 0,
      estimated_price_eur: 0, production_years: "", manufacturer_country: "", segment: "", highlights: [],
      fun_fact: "Mode démo : la fiche complète s'affiche quand le serveur est configuré.",
    },
    remaining: null,
  };
}

/** Photo factice dessinée au canvas (coucher de soleil + silhouette). */
export async function demoPhoto(car) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 640;
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, 640);
  sky.addColorStop(0, "#2a0f4a");
  sky.addColorStop(0.55, "#ff2e88");
  sky.addColorStop(0.7, "#ffb347");
  sky.addColorStop(0.71, "#1f1036");
  sky.addColorStop(1, "#140a24");
  g.fillStyle = sky;
  g.fillRect(0, 0, 1024, 640);
  g.fillStyle = "#ffd27a";
  g.beginPath();
  g.arc(512, 440, 120, Math.PI, 0);
  g.fill();
  // silhouette
  g.fillStyle = car.color_hex;
  g.strokeStyle = "#2de2e6";
  g.lineWidth = 6;
  g.beginPath();
  const low = car.body_type === "supercar" ? 40 : 0;
  g.moveTo(180, 520);
  g.lineTo(200, 450 + low / 2);
  g.lineTo(370, 425 + low);
  g.lineTo(450, 350 + low);
  g.lineTo(640, 350 + low);
  g.lineTo(740, 430 + low / 2);
  g.lineTo(850, 450);
  g.lineTo(860, 520);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = "#140a24";
  for (const x of [320, 720]) {
    g.beginPath();
    g.arc(x, 525, 50, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.fillStyle = "rgba(255,255,255,.85)";
  g.font = "bold 44px sans-serif";
  g.fillText(`DÉMO · ${car.make} ${car.model}`, 40, 70);
  return canvasToImage(c);
}
