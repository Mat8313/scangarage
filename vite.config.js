import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Sur GitHub Pages, le site est servi sous /<nom-du-repo>/ : le workflow passe BASE_PATH.
const base = process.env.BASE_PATH || "/";

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version || "1.0.0") },
  build: { target: "es2020", chunkSizeWarningLimit: 900 },
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "apple-touch-icon-180x180.png"],
      manifest: {
        name: "ScanGarage",
        short_name: "ScanGarage",
        description: "Scanne les voitures autour de toi et construis ton garage virtuel.",
        lang: "fr",
        start_url: base,
        scope: base,
        display: "fullscreen",
        display_override: ["fullscreen", "standalone"],
        orientation: "portrait",
        background_color: "#140a24",
        theme_color: "#140a24",
        icons: [
          { src: "pwa-64x64.png", sizes: "64x64", type: "image/png" },
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        // Jamais de cache pour l'appel au Worker
        navigateFallbackDenylist: [/\/scan$/],
      },
    }),
  ],
});
