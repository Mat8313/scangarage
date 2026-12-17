# ScanGarage

Application web installable (PWA) : on vise une vraie voiture avec la caméra du téléphone, l'IA l'identifie, elle rejoint ton garage virtuel et s'expose dans un showroom 3D.

- 100 % gratuit : GitHub Pages + Cloudflare Workers + offre gratuite de Google Gemini.
- iPhone (Safari) et Android (Chrome), installable sur l'écran d'accueil.
- Interface en français, esthétique nuit de Vice City (néons rose et cyan).

👉 **Pour la mise en ligne, suis [DEPLOIEMENT.md](DEPLOIEMENT.md).**

## Fonctionnalités

| Écran | Ce qu'il fait |
|---|---|
| **Scan** | Flux caméra arrière en direct, viseur animé, bouton SCAN avec balayage et vibration. Pas d'import depuis la galerie. Position GPS optionnelle (arrondie à ~100 m, gardée sur le téléphone). |
| **Résultat** | Carte de découverte animée selon la rareté (commune → légendaire), stats, anecdote. Refuse les écrans, les impressions et les identifications incertaines (confiance < 0,5). |
| **Garage** | Grille filtrable (marque, rareté, type), « X/∞ modèles scannés », valeur totale, voiture la plus rare. Même marque + modèle : le compteur ×N augmente au lieu de créer un doublon. |
| **Showroom** | Voiture low-poly générée selon le type de carrosserie et la couleur : peinture métallisée vernie, vitres teintées, jantes, phares émissifs. Plateau tournant réfléchissant, rotation au doigt, pinch zoom, swipe sur le bandeau du bas (ou flèches) pour changer de voiture. Photo réelle en vignette. |
| **Profil** | Pseudo, code d'accès, mode démo, export / import JSON du garage. |

**Mode démo** : actif tant qu'aucun serveur n'est configuré (ou via l'interrupteur dans Profil). Les scans renvoient tour à tour 3 voitures factices (Clio, 911, Revuelto), sans réseau. Le garage et le showroom proposent aussi « Charger les 3 voitures démo ».

## Architecture

```
Téléphone (PWA)                     Cloudflare Worker                Google Gemini
  caméra → photo WebP 1024 px  ──►  vérifie le code d'accès   ──►   gemini-3.8-flash
  IndexedDB (garage + photos)       quota 30 scans/jour/code         (secours : 3.6-flash)
                                    garde la clé GEMINI_API_KEY      réponse JSON stricte
                               ◄──  valide / nettoie la réponse ◄──
```

- La **clé Gemini n'est jamais dans le front** : seul le Worker la connaît (secret Cloudflare).
- Le Worker utilise l'**Interactions API** de Gemini avec `store: false`, et repasse sur `generateContent` si besoin.
- Le prompt interdit explicitement de lire ou de citer une plaque d'immatriculation, et aucun champ de la réponse ne peut en contenir.
- La sortie de l'IA et les fichiers importés sont traités comme des données non fiables : types et bornes revalidés, affichage uniquement via `textContent`.
- Anti-bruteforce : 20 codes faux par heure et par IP. Les codes sont hachés avant de servir de clé de stockage.

## Structure

```
index.html              coquille de l'app + barre d'onglets
src/main.js             routeur (#scan, #garage, #showroom/<id>, #profil)
src/screens/            un fichier par écran (+ result.js pour la carte de découverte)
src/car3d.js            générateur procédural de voitures three.js
src/camera.js           caméra, capture, compression WebP/JPEG, GPS
src/api.js              appel au Worker
src/db.js               IndexedDB (idb), export / import
src/carData.js          validation des fiches, règles de rejet, clé de doublon
src/demo.js             3 voitures factices + photos dessinées
worker/src/index.js     Cloudflare Worker (proxy Gemini)
worker/wrangler.toml    configuration du Worker
worker/test/            tests du Worker (node --test)
.github/workflows/      build + déploiement GitHub Pages
```

## Commandes

```powershell
npm install
```
```powershell
npm run dev            # serveur local (http://localhost:5173), aussi accessible depuis le téléphone sur le même Wi-Fi
```
```powershell
npm run build          # génère dist/
```
```powershell
npm run test:worker    # tests du Worker
```
```powershell
npm run icons          # régénère les icônes depuis public/favicon.svg
```

Pour tester le Worker en local : copie `worker/.dev.vars.example` en `worker/.dev.vars`, mets-y une vraie clé, puis `npx wrangler dev` dans `worker/`. Dans l'app, saisis `http://127.0.0.1:8787` dans Profil → Réglage avancé.

Ajoute `?fps` à l'adresse pour afficher le compteur d'images par seconde dans le showroom.

## Notes

- `npm audit` signale 4 failles « moderate » dans `glob` / `minimatch`, utilisés uniquement au moment du build par workbox (génération du service worker). Rien n'est livré aux téléphones ; à revoir quand `vite-plugin-pwa` publiera une mise à jour.
- Le script d'installation de `workerd` (runtime local de Cloudflare) a été relu et autorisé explicitement (`allowScripts` dans `worker/package.json`).
