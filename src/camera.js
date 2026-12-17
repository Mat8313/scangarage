// Caméra arrière en direct + capture d'une image compressée.

export async function startCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error("Caméra non disponible sur ce navigateur."), { code: "unsupported" });
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
  video.setAttribute("playsinline", ""); // obligatoire sur iOS
  video.muted = true;
  video.srcObject = stream;
  await video.play().catch(() => {});
  return stream;
}

export function stopCamera(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

export function cameraErrorMessage(err) {
  if (err?.name === "NotAllowedError") return "Accès à la caméra refusé. Autorise-le dans les réglages du navigateur, puis recharge.";
  if (err?.name === "NotFoundError" || err?.name === "OverconstrainedError") return "Aucune caméra trouvée sur cet appareil.";
  if (location.protocol !== "https:" && location.hostname !== "localhost") return "La caméra demande une adresse en https://.";
  return err?.message || "Impossible d'ouvrir la caméra.";
}

/** Redimensionne une source (vidéo ou canvas) à 1024 px max et l'encode en WebP (JPEG si WebP indisponible, ex. Safari). */
export async function captureFrame(source, maxSide = 1024) {
  const w = source.videoWidth || source.width;
  const h = source.videoHeight || source.height;
  if (!w || !h) throw new Error("La caméra n'est pas encore prête.");
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvasToImage(canvas);
}

export async function canvasToImage(canvas) {
  const toBlob = (type, q) => new Promise((res) => canvas.toBlob(res, type, q));
  let blob = await toBlob("image/webp", 0.8);
  if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg", 0.82);
  return blob;
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

/** Position GPS arrondie (~100 m) si l'utilisateur l'autorise ; null sinon. Reste sur l'appareil. */
export function getPosition() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3) }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 120000 },
    );
  });
}
