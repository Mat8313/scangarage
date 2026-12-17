// Générateur procédural de voiture low-poly à partir de body_type + color_hex.
// Repère : x = longueur (avant en +x), y = haut, z = largeur. Unités ≈ mètres.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/*
 * Proportions par type. Les x sont mesurés depuis le centre (avant = +L/2).
 *  cabF / cabR : bas du pare-brise / bas de la lunette arrière
 *  roofF / roofR : début / fin du toit ;  roofH : hauteur du toit
 *  beltF / beltR : hauteur du capot / du coffre ;  noseH / tailH : hauteur à l'avant / l'arrière
 */
const PROFILES = {
  hatchback:   { L: 4.05, W: 1.76, wb: 2.58, wheelR: 0.32, clear: 0.17, noseH: 0.66, beltF: 0.92, beltR: 0.98, tailH: 0.98, noseLen: 0.30, tailLen: 0.06, cabF: 0.62,  roofF: -0.18, roofR: -1.62, cabR: -1.95, roofH: 1.45 },
  sedan:       { L: 4.75, W: 1.82, wb: 2.85, wheelR: 0.33, clear: 0.15, noseH: 0.64, beltF: 0.90, beltR: 0.98, tailH: 0.95, noseLen: 0.35, tailLen: 0.18, cabF: 0.80,  roofF: -0.05, roofR: -1.15, cabR: -1.65, roofH: 1.44 },
  wagon:       { L: 4.80, W: 1.83, wb: 2.85, wheelR: 0.33, clear: 0.16, noseH: 0.64, beltF: 0.90, beltR: 1.00, tailH: 1.00, noseLen: 0.35, tailLen: 0.06, cabF: 0.80,  roofF: -0.05, roofR: -2.20, cabR: -2.36, roofH: 1.48 },
  suv:         { L: 4.65, W: 1.90, wb: 2.80, wheelR: 0.39, clear: 0.24, noseH: 0.88, beltF: 1.12, beltR: 1.16, tailH: 1.14, noseLen: 0.28, tailLen: 0.06, cabF: 0.80,  roofF: -0.05, roofR: -2.05, cabR: -2.28, roofH: 1.72 },
  coupe:       { L: 4.50, W: 1.85, wb: 2.50, wheelR: 0.34, clear: 0.12, noseH: 0.55, beltF: 0.82, beltR: 0.92, tailH: 0.92, noseLen: 0.45, tailLen: 0.20, cabF: 0.45,  roofF: -0.25, roofR: -0.85, cabR: -1.80, roofH: 1.30 },
  convertible: { L: 4.40, W: 1.82, wb: 2.50, wheelR: 0.33, clear: 0.12, noseH: 0.56, beltF: 0.82, beltR: 0.86, tailH: 0.88, noseLen: 0.45, tailLen: 0.20, cabF: 0.45,  roofF: 0.10,  roofR: 0.02,  cabR: -0.05, roofH: 1.12, open: true },
  pickup:      { L: 5.30, W: 1.98, wb: 3.40, wheelR: 0.41, clear: 0.26, noseH: 0.98, beltF: 1.20, beltR: 1.22, tailH: 1.22, noseLen: 0.22, tailLen: 0.02, cabF: 1.20,  roofF: 0.55,  roofR: -0.55, cabR: -0.62, roofH: 1.92, bed: true },
  van:         { L: 4.95, W: 1.92, wb: 3.00, wheelR: 0.35, clear: 0.18, noseH: 0.85, beltF: 1.10, beltR: 1.10, tailH: 1.10, noseLen: 0.30, tailLen: 0.03, cabF: 1.65,  roofF: 0.85,  roofR: -2.40, cabR: -2.45, roofH: 1.95 },
  supercar:    { L: 4.70, W: 2.00, wb: 2.70, wheelR: 0.35, clear: 0.10, noseH: 0.42, beltF: 0.70, beltR: 0.92, tailH: 0.96, noseLen: 0.70, tailLen: 0.10, cabF: 0.55,  roofF: -0.15, roofR: -0.75, cabR: -1.85, roofH: 1.14 },
};

const SHARED = {
  tire: new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.85 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xd9dce3, metalness: 1, roughness: 0.22 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x0b0f1c, metalness: 0.1, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.88 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x0d0d12, roughness: 0.6 }),
  head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeaf6ff, emissiveIntensity: 2.2 }),
  tail: new THREE.MeshStandardMaterial({ color: 0x400008, emissive: 0xff1a3a, emissiveIntensity: 2.4 }),
};

function extrude(shape, depth, bevel = 0.04, segments = 10) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    curveSegments: segments,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

function bodyShape(p) {
  const xf = p.L / 2;
  const xr = -p.L / 2;
  const archR = p.wheelR + 0.07;
  const fw = p.wb / 2 + 0.05; // roue avant
  const rw = -p.wb / 2 + 0.05; // roue arrière
  const wy = p.wheelR; // centre de roue
  const s = new THREE.Shape();
  s.moveTo(xr, p.clear + 0.12);
  s.lineTo(xr, p.tailH);
  s.lineTo(xr + p.tailLen, p.beltR);
  s.lineTo(p.cabR, p.beltR);
  s.lineTo(p.cabF, p.beltF);
  s.lineTo(xf - p.noseLen, p.beltF - 0.05);
  s.lineTo(xf, p.noseH);
  s.lineTo(xf, p.clear + 0.14);
  s.lineTo(xf - 0.12, p.clear);
  // bas de caisse avec passages de roues
  s.lineTo(fw + archR, p.clear);
  s.lineTo(fw + archR, wy);
  s.absarc(fw, wy, archR, 0, Math.PI, false);
  s.lineTo(fw - archR, p.clear);
  s.lineTo(rw + archR, p.clear);
  s.lineTo(rw + archR, wy);
  s.absarc(rw, wy, archR, 0, Math.PI, false);
  s.lineTo(rw - archR, p.clear);
  s.lineTo(xr + 0.12, p.clear);
  s.closePath();
  return s;
}

function cabinShape(p) {
  const s = new THREE.Shape();
  s.moveTo(p.cabR, p.beltR - 0.03);
  s.lineTo(p.roofR, p.roofH);
  s.lineTo(p.roofF, p.roofH);
  s.lineTo(p.cabF, p.beltF - 0.03);
  s.closePath();
  return s;
}

function makeWheel(r, width) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, width, 22, 1), SHARED.tire);
  tire.rotation.x = Math.PI / 2;
  g.add(tire);

  // jante : disque + 5 branches fusionnés en une seule géométrie (moins d'appels de dessin)
  const parts = [new THREE.CylinderGeometry(r * 0.2, r * 0.2, width + 0.03, 12)];
  const ring = new THREE.TorusGeometry(r * 0.64, r * 0.06, 6, 22);
  ring.rotateX(Math.PI / 2);
  parts.push(ring);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.BoxGeometry(r * 0.12, width * 0.25, r * 0.62);
    spoke.translate(0, 0, r * 0.32);
    spoke.rotateY((i / 5) * Math.PI * 2);
    parts.push(spoke);
  }
  const rimGeo = mergeGeometries(parts.map((x) => x.toNonIndexed()));
  rimGeo.rotateX(Math.PI / 2);
  rimGeo.translate(0, 0, width * 0.35);
  const rim = new THREE.Mesh(rimGeo, SHARED.rim);
  g.add(rim);
  return { group: g, rim };
}

/** Construit la voiture. Retourne { group, dispose, size }. */
export function buildCar(bodyType, colorHex) {
  const p = PROFILES[bodyType] || PROFILES.sedan;
  const car = new THREE.Group();
  const owned = []; // géométries/matériaux à libérer

  const paint = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex || "#8a8f98"),
    metalness: 0.65,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });
  owned.push(paint);

  // Caisse
  const bodyGeo = extrude(bodyShape(p), p.W - 0.1, 0.05);
  owned.push(bodyGeo);
  car.add(new THREE.Mesh(bodyGeo, paint));

  // Habitacle vitré + toit
  const cabW = p.W * (p.open ? 0.84 : 0.8);
  const cabGeo = extrude(cabinShape(p), cabW - 0.08, 0.04, 2);
  owned.push(cabGeo);
  car.add(new THREE.Mesh(cabGeo, SHARED.glass));

  if (!p.open) {
    const roofLen = Math.max(0.2, p.roofF - p.roofR - 0.06);
    const roofGeo = new THREE.BoxGeometry(roofLen, 0.06, cabW - 0.02);
    owned.push(roofGeo);
    const roof = new THREE.Mesh(roofGeo, paint);
    roof.position.set((p.roofF + p.roofR) / 2, p.roofH + 0.02, 0);
    car.add(roof);
  } else {
    // cabriolet : appuie-têtes
    const hrGeo = new THREE.BoxGeometry(0.12, 0.28, 0.42);
    owned.push(hrGeo);
    for (const z of [-0.4, 0.4]) {
      const hr = new THREE.Mesh(hrGeo, SHARED.trim);
      hr.position.set(-0.55, p.beltR + 0.12, z);
      car.add(hr);
    }
  }

  // Benne de pick-up : ouverture sombre sur le plateau arrière
  if (p.bed) {
    const bedLen = p.cabR - (-p.L / 2 + p.tailLen) - 0.12;
    const bedGeo = new THREE.BoxGeometry(bedLen, 0.02, p.W - 0.3);
    owned.push(bedGeo);
    const bed = new THREE.Mesh(bedGeo, SHARED.trim);
    bed.position.set(p.cabR - bedLen / 2 - 0.06, p.beltR + 0.045, 0);
    car.add(bed);
  }

  // Phares et feux
  const headGeo = new THREE.BoxGeometry(0.06, 0.08, 0.34);
  const tailGeo = new THREE.BoxGeometry(0.05, 0.07, p.W - 0.35);
  const grilleGeo = new THREE.BoxGeometry(0.04, Math.max(0.08, (p.noseH - p.clear) * 0.35), p.W * 0.45);
  owned.push(headGeo, tailGeo, grilleGeo);
  for (const z of [-1, 1]) {
    const h = new THREE.Mesh(headGeo, SHARED.head);
    h.position.set(p.L / 2 + 0.025, p.noseH - 0.12, z * (p.W / 2 - 0.3));
    car.add(h);
  }
  const tl = new THREE.Mesh(tailGeo, SHARED.tail);
  tl.position.set(-p.L / 2 - 0.03, p.tailH - 0.12, 0);
  car.add(tl);
  const grille = new THREE.Mesh(grilleGeo, SHARED.trim);
  grille.position.set(p.L / 2 + 0.03, p.clear + (p.noseH - p.clear) * 0.4, 0);
  car.add(grille);

  // Roues
  const tireW = bodyType === "supercar" ? 0.3 : 0.24;
  const wheels = [];
  for (const x of [p.wb / 2 + 0.05, -p.wb / 2 + 0.05]) {
    for (const side of [-1, 1]) {
      const { group, rim } = makeWheel(p.wheelR, tireW);
      group.position.set(x, p.wheelR, side * (p.W / 2 - tireW / 2 - 0.02));
      if (side < 0) group.rotation.y = Math.PI; // jante vers l'extérieur
      car.add(group);
      wheels.push(group);
      owned.push(rim.geometry, group.children[0].geometry);
    }
  }

  return {
    group: car,
    size: { L: p.L, W: p.W, H: p.roofH },
    dispose() {
      owned.forEach((o) => o.dispose());
    },
  };
}

export const BODY_TYPES_3D = Object.keys(PROFILES);
