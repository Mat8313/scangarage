# Mettre ScanGarage en ligne, pas à pas

Ce guide part de zéro. Compte environ **45 minutes** la première fois.
Tout est gratuit, et aucune carte bancaire n'est demandée.

Tu vas mettre en place trois choses :

1. **Une clé Gemini** (Google) : c'est l'IA qui reconnaît les voitures.
2. **Un Worker Cloudflare** : un petit serveur qui garde la clé secrète et vérifie le code d'accès.
3. **Le site sur GitHub Pages** : l'application elle-même, que tes amis installent sur leur téléphone.

---

## Étape 0 : installer les outils (une seule fois)

1. **Node.js** : va sur <https://nodejs.org>, télécharge la version **LTS**, installe-la avec les options par défaut.
2. **GitHub Desktop** : va sur <https://desktop.github.com>, installe-le, puis connecte-toi (ou crée un compte GitHub gratuit).
3. Crée aussi un compte gratuit sur <https://dash.cloudflare.com/sign-up>.

Pour vérifier Node : ouvre le menu Démarrer, tape **PowerShell**, ouvre-le et tape :

```powershell
node -v
```

Un numéro de version doit s'afficher (par exemple `v22.x.x`).

> **Ouvrir un terminal dans un dossier** : dans l'Explorateur Windows, ouvre le dossier, clique dans la barre d'adresse, tape `powershell` et appuie sur Entrée. Toutes les commandes ci-dessous se tapent dans cette fenêtre.

---

## Étape 1 : créer la clé Gemini (gratuite)

1. Va sur <https://aistudio.google.com> et connecte-toi avec un compte Google.
2. Clique sur **Get API key** (ou « Obtenir une clé API »), puis **Create API key**.
3. Copie la clé (elle commence par `AIza…`) et garde-la dans un endroit sûr, par exemple un gestionnaire de mots de passe.

⚠️ Ne la mets jamais dans un fichier du projet, ni dans un message. Elle ira uniquement dans Cloudflare, à l'étape 2.

ℹ️ Avec l'offre gratuite, Google peut utiliser les images envoyées pour améliorer ses produits. Ce sont des photos de voitures (l'app demande à l'IA d'ignorer les plaques), mais évite de scanner des personnes.

---

## Étape 2 : déployer le Worker Cloudflare

Ouvre un terminal **dans le dossier `worker`** du projet.

**2.1. Installer et se connecter**

```powershell
npm install
```

```powershell
npx wrangler login
```

Une page Cloudflare s'ouvre dans ton navigateur : clique sur **Allow**.

**2.2. Créer le stockage des compteurs (quota de scans)**

```powershell
npx wrangler kv namespace create SCANS
```

La commande affiche un bloc contenant une ligne `id = "…"`.
- Si elle te demande d'ajouter la configuration à ton fichier, réponds **oui** (`Y`).
- Sinon, ouvre `worker/wrangler.toml` avec le Bloc-notes et remplace `REMPLACE_MOI_PAR_L_ID_KV` par l'id affiché (garde les guillemets).

**2.3. Mettre le Worker en ligne**

```powershell
npx wrangler deploy
```

La première fois, Cloudflare te demande de choisir un sous-domaine `workers.dev` : choisis ce que tu veux.
À la fin, une adresse s'affiche, du type :

```
https://scangarage-proxy.ton-sous-domaine.workers.dev
```

**Note-la : c'est l'adresse du Worker.**

**2.4. Ajouter les deux secrets**

```powershell
npx wrangler secret put GEMINI_API_KEY
```

Colle ta clé Gemini et appuie sur Entrée (rien ne s'affiche pendant que tu colles, c'est normal).

```powershell
npx wrangler secret put ACCESS_CODE
```

Tape le ou les codes d'accès à donner à tes proches, séparés par des virgules, par exemple :
`garage-matis,garage-lea,garage-tom`.
Chaque code a sa propre limite de **30 analyses par jour** (une photo supplémentaire ou une correction compte comme une analyse). Choisis des codes difficiles à deviner.

**2.5. Vérifier**

Ouvre dans ton navigateur l'adresse du Worker suivie de `/health`, par exemple
`https://scangarage-proxy.ton-sous-domaine.workers.dev/health`.
Tu dois voir : `{"ok":true}`.

---

## Étape 3 : publier l'application sur GitHub Pages

**3.1. Envoyer le projet sur GitHub**

1. Ouvre **GitHub Desktop** → menu **File** → **Add local repository** → choisis le dossier du projet.
2. Clique sur **Publish repository**.
   - Nom : `scangarage`.
   - **Décoche** « Keep this code private » (GitHub Pages gratuit exige un dépôt public).
   - Le dépôt ne contient aucun secret : la clé Gemini et les codes sont chez Cloudflare.
3. Clique sur **Publish repository**.

**3.2. Indiquer l'adresse du Worker**

Sur <https://github.com>, ouvre ton dépôt `scangarage`, puis :

1. **Settings** → (menu de gauche) **Secrets and variables** → **Actions**.
2. Onglet **Variables** → **New repository variable**.
3. Name : `VITE_WORKER_URL` ; Value : l'adresse du Worker de l'étape 2.3 (sans `/` à la fin).
4. **Add variable**.

**3.3. Activer GitHub Pages**

1. **Settings** → **Pages**.
2. Sous **Build and deployment** → **Source**, choisis **GitHub Actions**.

**3.4. Lancer la publication**

1. Onglet **Actions** du dépôt → à gauche, **Déploiement GitHub Pages** → bouton **Run workflow** → **Run workflow**.
2. Attends que la pastille devienne verte ✅ (2 à 3 minutes).
3. Ton site est en ligne à l'adresse : `https://TON-PSEUDO-GITHUB.github.io/scangarage/`

Ensuite, chaque modification envoyée avec GitHub Desktop (**Commit** puis **Push origin**) republie le site automatiquement.

---

## Étape 4 : réserver le Worker à ton site (recommandé)

Pour que seul ton site puisse appeler le Worker :

1. Ouvre `worker/wrangler.toml` avec le Bloc-notes.
2. Remplace `ALLOWED_ORIGINS = ""` par ton adresse GitHub **sans le nom du dépôt** :
   ```
   ALLOWED_ORIGINS = "https://ton-pseudo-github.github.io"
   ```
3. Dans le terminal du dossier `worker` :
   ```powershell
   npx wrangler deploy
   ```

---

## Étape 5 : installer l'application sur un téléphone

Envoie à tes proches **l'adresse du site** et **leur code d'accès**.

**iPhone (Safari obligatoire)**
1. Ouvre l'adresse du site dans **Safari**.
2. Touche le bouton **Partager** (carré avec une flèche vers le haut).
3. Choisis **Sur l'écran d'accueil**, puis **Ajouter**.
4. Lance ScanGarage depuis l'écran d'accueil, puis autorise la caméra quand c'est demandé.

**Android (Chrome)**
1. Ouvre l'adresse du site dans **Chrome**.
2. Touche le menu **⋮** en haut à droite → **Installer l'application** (ou **Ajouter à l'écran d'accueil**).
3. Lance ScanGarage depuis l'écran d'accueil, puis autorise la caméra.

**Dans l'app** : onglet **Profil** → saisis ton pseudo et ton **code d'accès**. Le badge « Mode démo » de l'écran Scan doit être remplacé par « En ligne ».

---

## En cas de problème

| Ce que tu vois | Que faire |
|---|---|
| « Code d'accès invalide » | Vérifie le code dans Profil. Pour changer les codes : `npx wrangler secret put ACCESS_CODE` dans le dossier `worker`. |
| « Limite de 30 analyses atteinte » | La limite revient le lendemain (minuit UTC). Pour la changer : modifie `DAILY_LIMIT` dans `worker/wrangler.toml` puis `npx wrangler deploy`. |
| « L'IA ne répond pas » | Vérifie la clé Gemini (refais `npx wrangler secret put GEMINI_API_KEY`). Pour voir les erreurs en direct : `npx wrangler tail` dans le dossier `worker`, puis fais un scan. |
| « Mode démo » reste affiché | La variable `VITE_WORKER_URL` n'est pas prise en compte : vérifie l'étape 3.2, puis relance le workflow (étape 3.4). En dépannage, tu peux aussi coller l'adresse dans Profil → Réglage avancé. |
| « Origine refusée » | L'adresse dans `ALLOWED_ORIGINS` ne correspond pas exactement à ton site (étape 4). |
| La caméra ne s'ouvre pas | Le site doit être ouvert en `https://`. Sur iPhone : Réglages → Safari → Caméra → Autoriser. |
| L'app ne se met pas à jour | Ferme-la complètement et rouvre-la : la nouvelle version s'installe toute seule. |
| Le modèle Gemini n'existe plus | Google change parfois ses modèles. Remplace les noms dans `GEMINI_MODELS` (fichier `worker/wrangler.toml`) par ceux listés sur <https://aistudio.google.com>, puis `npx wrangler deploy`. |

**Sauvegarde** : le garage est stocké uniquement sur le téléphone. Dans Profil, **Exporter mon garage** crée un fichier `.json` à garder ; **Importer une sauvegarde** le restaure, par exemple sur un nouveau téléphone.
