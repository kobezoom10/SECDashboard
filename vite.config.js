import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Local dev note: /api/* functions only run on Vercel (or with `vercel dev`).
export default defineConfig({
  plugins: [react()],
});
