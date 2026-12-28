import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // host: true makes the dev server reachable on the local network and
    // through the private preview gateway used by this workspace.
    host: true,
    port: 5173,
    // The preview gateway forwards requests with a different Host header.
    // This is a private, non-public dev server; allowing any host here
    // keeps the in-workspace preview working. Never expose this server
    // to the public internet.
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: 4173,
    allowedHosts: true,
  },
});
