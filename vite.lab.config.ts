import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The move lab: a dev tool to try every move and mark it keep/change/drop. Not part of the app.
// Build: npx vite build -c vite.lab.config.ts (into dist-lab/, gitignored); or npx vite and open /lab.html.
export default defineConfig({
  plugins: [react()],
  base: "./",
  publicDir: false,
  build: {
    outDir: "dist-lab",
    emptyOutDir: true,
    rollupOptions: { input: "lab.html" },
  },
});
