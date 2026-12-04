import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";

export default defineConfig({
  plugins: [react()],
  base: "/",
  // three.js and the star catalogue are most of it, and all of it is needed before anything can be drawn.
  build: { chunkSizeWarningLimit: 1200 },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
