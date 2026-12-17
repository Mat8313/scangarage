// Garage stocké sur l'appareil (IndexedDB via idb).
import { openDB } from "idb";
import { carKey, cleanCar } from "./carData.js";

const dbPromise = openDB("scangarage", 1, {
  upgrade(db) {
    const store = db.createObjectStore("cars", { keyPath: "id" });
    store.createIndex("key", "key", { unique: true });
    store.createIndex("firstSeen", "firstSeen");
  },
});

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

export async function listCars() {
  const cars = await (await dbPromise).getAll("cars");
  return cars.sort((a, b) => b.lastSeen - a.lastSeen);
}

export async function getCar(id) {
  return (await dbPromise).get("cars", id);
}

export async function findByKey(make, model) {
  return (await dbPromise).getFromIndex("cars", "key", carKey(make, model));
}

/**
 * Ajoute un scan. Même marque + modèle déjà au garage : on incrémente le compteur
 * au lieu de créer une nouvelle fiche.
 */
export async function addScan(data, photo, gps) {
  const db = await dbPromise;
  const tx = db.transaction("cars", "readwrite");
  const key = carKey(data.make, data.model);
  const existing = await tx.store.index("key").get(key);
  const now = Date.now();
  let car;
  if (existing) {
    car = { ...existing, count: existing.count + 1, lastSeen: now };
    if (gps) car.gps = gps;
  } else {
    car = { id: newId(), key, data, photo, gps: gps || null, count: 1, firstSeen: now, lastSeen: now };
  }
  await tx.store.put(car);
  await tx.done;
  return { car, isNew: !existing };
}

export async function deleteCar(id) {
  return (await dbPromise).delete("cars", id);
}

export async function clearGarage() {
  return (await dbPromise).clear("cars");
}

// ---------- Sauvegarde JSON ----------

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });

export async function exportGarage(pseudo) {
  const cars = await listCars();
  const out = [];
  for (const c of cars) {
    out.push({ ...c, photo: c.photo ? await blobToDataUrl(c.photo) : null });
  }
  return { app: "ScanGarage", version: 1, exportedAt: new Date().toISOString(), pseudo: pseudo || "", cars: out };
}

/** Importe une sauvegarde. Le fichier est une donnée non fiable : tout est revalidé. */
export async function importGarage(json) {
  if (!json || json.app !== "ScanGarage" || !Array.isArray(json.cars)) {
    throw new Error("Ce fichier n'est pas une sauvegarde ScanGarage.");
  }
  const db = await dbPromise;
  let added = 0;
  let merged = 0;
  for (const raw of json.cars.slice(0, 5000)) {
    const data = cleanCar(raw?.data);
    if (!data || !data.make || !data.model) continue;
    let photo = null;
    if (typeof raw.photo === "string" && /^data:image\/(webp|jpeg|png);base64,/.test(raw.photo) && raw.photo.length < 4_000_000) {
      photo = await (await fetch(raw.photo)).blob();
    }
    const key = carKey(data.make, data.model);
    const count = Math.max(1, Math.min(9999, Math.round(Number(raw.count) || 1)));
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : Date.now());
    const gps = raw.gps && Number.isFinite(raw.gps.lat) && Number.isFinite(raw.gps.lon) ? { lat: raw.gps.lat, lon: raw.gps.lon } : null;
    const existing = await db.getFromIndex("cars", "key", key);
    if (existing) {
      await db.put("cars", { ...existing, count: Math.max(existing.count, count), photo: existing.photo || photo });
      merged++;
    } else {
      await db.put("cars", { id: newId(), key, data, photo, gps, count, firstSeen: num(raw.firstSeen), lastSeen: num(raw.lastSeen) });
      added++;
    }
  }
  return { added, merged };
}
