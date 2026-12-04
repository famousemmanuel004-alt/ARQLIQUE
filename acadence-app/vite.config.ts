import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),

    VitePWA({
      registerType: "autoUpdate",

      includeAssets: [
        "arqlique-logo.png",
      ],

      manifest: {
        id: "/",
        name: "ARQLIQUE",
        short_name: "ARQLIQUE",

        description:
          "One connected ecosystem for education, learning, assessment, collaboration, and digital services.",

        theme_color: "#101a35",
        background_color: "#101a35",

        display: "standalone",
        orientation: "any",

        start_url: "/",
        scope: "/",

        icons: [
          {
            src: "/arqlique-logo.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/arqlique-logo.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
        ],
      },

      workbox: {
        navigateFallback: "/index.html",
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },

      // Disable service-worker registration during development.
      // PWA functionality remains enabled for production builds.
      devOptions: {
        enabled: false,
      },
    }),
  ],
});