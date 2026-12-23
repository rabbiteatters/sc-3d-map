import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  // Project Pages URL is https://rabbiteatters.github.io/sc-3d-map/
  base: command === "build" ? "/sc-3d-map/" : "/",
}));
