// Showroom 3D : plateau tournant, sol réfléchissant, éclairage studio néon.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { el, blobUrl, fmtEur, fmtInt, toast } from "../ui.js";
import { listCars } from "../db.js";
import { RARITY_LABEL } from "../rarity.js";
import { buildCar } from "../car3d.js";
import { loadDemoGarage } from "./garage.js";

function radialTexture(stops) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => grd.addColorStop(o, col));
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function mount(root, startId) {
  const wrap = el("section.showroom");
  root.append(wrap);
  let disposed = false;
  let cleanup = () => {};

  listCars().then((cars) => {
    if (disposed) return;
    if (!cars.length) {
      wrap.append(
        el(
          "div.page",
          {},
          el("h1.page-title", {}, "Showroom"),
          el(
            "div.empty",
            {},
            el("p", {}, "Aucune voiture à exposer. Scanne-en une, ou charge les voitures démo pour essayer."),
            el(
              "button.btn",
              {
                onclick: async () => {
                  await loadDemoGarage();
                  toast("3 voitures démo ajoutées");
                  wrap.replaceChildren();
                  cleanup = start(wrap, await listCars(), null);
                },
              },
              "Charger les 3 voitures démo",
            ),
            el("a.btn.ghost", { href: "#scan" }, "Scanner une voiture"),
          ),
        ),
      );
      return;
    }
    cleanup = start(wrap, cars, startId);
  });

  return () => {
    disposed = true;
    cleanup();
  };
}

function start(wrap, cars, startId) {
  let index = Math.max(0, cars.findIndex((c) => c.id === startId));

  // ---------- Rendu ----------
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const renderer = new THREE.WebGLRenderer({ antialias: dpr < 2, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  wrap.append(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(6.2, 2.4, 6.2);

  // Éclairage studio : clé blanche + contre-jours néon rose / cyan
  scene.add(new THREE.HemisphereLight(0xb8a8ff, 0x1a0b2e, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 6, 4);
  scene.add(key);
  const pink = new THREE.PointLight(0xff2e88, 40, 14, 2);
  pink.position.set(-4, 2.2, -3);
  scene.add(pink);
  const cyan = new THREE.PointLight(0x2de2e6, 34, 14, 2);
  cyan.position.set(4, 1.4, -3.5);
  scene.add(cyan);

  // Sol sombre (dégradé non éclairé qui se fond dans la nuit) + plateau tournant réfléchissant
  const floorTex = radialTexture([[0, "#3a1d63"], [0.25, "#22103d"], [1, "#140a24"]]);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(30, 48),
    new THREE.MeshBasicMaterial({ map: floorTex, toneMapped: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const table = new THREE.Group();
  scene.add(table);
  const R = 3.2;
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R + 0.05, 0.1, 64, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x1e1236, metalness: 0.8, roughness: 0.3 }),
  );
  base.position.y = 0.05;
  table.add(base);
  const refSize = Math.round(512 * Math.min(dpr, 1.5));
  const mirror = new Reflector(new THREE.CircleGeometry(R, 64), {
    clipBias: 0.003,
    textureWidth: refSize,
    textureHeight: refSize,
    color: 0x34304a,
  });
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.y = 0.1;
  table.add(mirror);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff2e88 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.035, 8, 96), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.1;
  table.add(ring);

  // Ombre douce + halo néon sous la voiture (pas de shadow map : plus léger sur mobile)
  const shadowTex = radialTexture([[0, "rgba(0,0,0,0.85)"], [0.55, "rgba(0,0,0,0.5)"], [1, "rgba(0,0,0,0)"]]);
  const glowTex = radialTexture([[0, "rgba(255,46,136,0.9)"], [0.5, "rgba(255,46,136,0.25)"], [1, "rgba(255,46,136,0)"]]);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.104;
  table.add(shadow);
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.102;
  table.add(glow);

  const carHolder = new THREE.Group();
  carHolder.position.y = 0.1;
  table.add(carHolder);

  // ---------- Contrôles tactiles ----------
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 4.2;
  controls.maxDistance = 13;
  controls.minPolarAngle = 0.35;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  controls.target.set(0, 0.45, 0);
  let spinPausedUntil = 0;
  controls.addEventListener("start", () => (spinPausedUntil = Infinity));
  controls.addEventListener("end", () => (spinPausedUntil = performance.now() + 2500));

  // ---------- Interface ----------
  const thumbImg = el("img", { alt: "Photo réelle" });
  const thumb = el("button.thumb", { "aria-label": "Agrandir la photo réelle" }, thumbImg);
  const label = el("div.car-make");
  const title = el("div.car-model", { style: { fontSize: "32px" } });
  const sub = el("div.car-sub");
  const tag = el("span.rarity-tag", { style: { fontSize: "15px", marginBottom: "4px" } });
  const dots = el("div.dots");
  const fps = el("div.fps");
  const prevBtn = el("button.arrow", { "aria-label": "Voiture précédente" }, "‹");
  const nextBtn = el("button.arrow", { "aria-label": "Voiture suivante" }, "›");
  const info = el("div.info", {}, prevBtn, el("div.mid", {}, tag, label, title, sub, dots), nextBtn);
  wrap.append(el("div.top", {}, el("div.brand", {}, "Show", el("b", {}, "room")), thumb), info);
  if (new URLSearchParams(location.search).has("fps")) wrap.append(fps);

  thumb.addEventListener("click", () => {
    const z = el("div.photo-zoom", { onclick: () => z.remove() }, el("img", { src: thumbImg.src, alt: "Photo réelle" }));
    document.body.append(z);
  });

  let current = null;
  let appear = 1;
  function show(i) {
    index = (i + cars.length) % cars.length;
    const c = cars[index];
    const d = c.data;
    if (current) {
      carHolder.remove(current.group);
      current.dispose();
    }
    current = buildCar(d.body_type, d.color_hex);
    carHolder.add(current.group);
    shadow.scale.set(current.size.L + 0.9, current.size.W + 0.9, 1);
    glow.scale.set(current.size.L + 2.2, current.size.W + 2.2, 1);
    appear = 0;

    wrap.className = `showroom rarity-${d.rarity}`;
    ringMat.color.set(getComputedStyle(wrap).getPropertyValue("--rc").trim() || "#ff2e88");
    thumbImg.src = blobUrl(c.photo);
    tag.textContent = RARITY_LABEL[d.rarity];
    label.textContent = d.make;
    title.textContent = d.model;
    sub.textContent = [d.power_hp && `${fmtInt(d.power_hp)} ch`, d.top_speed_kmh && `${fmtInt(d.top_speed_kmh)} km/h`, fmtEur(d.estimated_price_eur), c.count > 1 && `×${c.count}`]
      .filter(Boolean)
      .join("  /  ");
    dots.replaceChildren(...cars.slice(0, 30).map((_, k) => el("i", { class: k === index ? "on" : "" })));
    history.replaceState(null, "", `#showroom/${c.id}`);
  }
  prevBtn.addEventListener("click", () => show(index - 1));
  nextBtn.addEventListener("click", () => show(index + 1));
  const hide = cars.length < 2;
  prevBtn.style.visibility = nextBtn.style.visibility = hide ? "hidden" : "";

  // Swipe gauche/droite sur le bandeau du bas (le reste de l'écran sert à tourner la voiture)
  let sx = null;
  let sy = 0;
  info.addEventListener("pointerdown", (e) => ((sx = e.clientX), (sy = e.clientY)));
  info.addEventListener("pointerup", (e) => {
    if (sx == null) return;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(index + (dx < 0 ? 1 : -1));
  });
  const onKey = (e) => {
    if (e.key === "ArrowRight") show(index + 1);
    if (e.key === "ArrowLeft") show(index - 1);
  };
  window.addEventListener("keydown", onKey);

  // ---------- Boucle ----------
  function resize() {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.8 ? 50 : 38;
    camera.updateProjectionMatrix();
    // Recule la caméra pour que la plus longue voiture (pick-up, ~5,3 m) tienne dans la largeur.
    const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    const dist = Math.max(7, 3.3 / Math.tan(hfov / 2));
    controls.maxDistance = dist * 1.5;
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (dir.lengthSq() < 0.5) dir.set(1, 0.36, 1).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, dist);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(wrap);
  resize();

  const clock = new THREE.Clock();
  let frames = 0;
  let fpsT = 0;
  function tick() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const now = performance.now();
    if (now > spinPausedUntil) table.rotation.y += dt * 0.35;
    if (appear < 1) {
      appear = Math.min(1, appear + dt * 2.2);
      const e = 1 - Math.pow(1 - appear, 3);
      carHolder.scale.setScalar(0.85 + 0.15 * e);
      carHolder.position.y = 0.1 + (1 - e) * 0.6;
    }
    ring.material.color.offsetHSL(0, 0, Math.sin(now / 400) * 0.0015);
    controls.update();
    renderer.render(scene, camera);
    frames++;
    fpsT += dt;
    if (fpsT > 1) {
      fps.textContent = `${Math.round(frames / fpsT)} fps`;
      frames = 0;
      fpsT = 0;
    }
  }
  const onVis = () => renderer.setAnimationLoop(document.hidden ? null : tick);
  document.addEventListener("visibilitychange", onVis);
  show(index);
  renderer.setAnimationLoop(tick);

  return () => {
    renderer.setAnimationLoop(null);
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("keydown", onKey);
    ro.disconnect();
    controls.dispose();
    current?.dispose();
    mirror.dispose();
    scene.traverse((o) => {
      o.geometry?.dispose();
      if (o.material && !o.material.isShared) o.material.dispose?.();
    });
    shadowTex.dispose();
    floorTex.dispose();
    glowTex.dispose();
    envTex.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    document.querySelectorAll(".photo-zoom").forEach((z) => z.remove());
  };
}
