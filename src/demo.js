// Mode démo : 3 voitures factices, sans réseau.
import { canvasToImage } from "./camera.js";

export const DEMO_CARS = [
  {
    is_real_car: true, looks_like_screen_or_print: false,
    make: "Renault", model: "Clio", generation: "V", year_range: "2019-2025", body_type: "hatchback",
    color_name: "Rouge Flamme", color_hex: "#c8102e", rarity: "common",
    estimated_price_eur: 20000, power_hp: 100, top_speed_kmh: 187,
    fun_fact: "Toutes générations confondues, la Clio s'est vendue à plus de 15 millions d'exemplaires.",
    confidence: 0.94,
  },
  {
    is_real_car: true, looks_like_screen_or_print: false,
    make: "Porsche", model: "911 Carrera", generation: "992", year_range: "2019-2025", body_type: "coupe",
    color_name: "Bleu Requin", color_hex: "#3e6fa8", rarity: "epic",
    estimated_price_eur: 125000, power_hp: 385, top_speed_kmh: 293,
    fun_fact: "La silhouette de la 911, dessinée par Ferdinand Alexander « Butzi » Porsche, est restée reconnaissable depuis 1963.",
    confidence: 0.9,
  },
  {
    is_real_car: true, looks_like_screen_or_print: false,
    make: "Lamborghini", model: "Revuelto", generation: "LB744", year_range: "2023-2025", body_type: "supercar",
    color_name: "Verde Mantis", color_hex: "#7ad21f", rarity: "legendary",
    estimated_price_eur: 510000, power_hp: 1015, top_speed_kmh: 350,
    fun_fact: "Successeur de l'Aventador, c'est la première Lamborghini hybride rechargeable : un V12 épaulé par trois moteurs électriques.",
    confidence: 0.88,
  },
];

let next = 0;
export async function demoScan() {
  await new Promise((r) => setTimeout(r, 1600));
  const data = { ...DEMO_CARS[next % DEMO_CARS.length] };
  next++;
  return { result: data, remaining: null, photo: await demoPhoto(data) };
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
