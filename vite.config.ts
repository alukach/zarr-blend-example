import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Served from https://<user>.github.io/zarr-blend-example/ on GitHub Pages.
export default defineConfig({
  base: "/zarr-blend-example/",
  plugins: [react()],
});
