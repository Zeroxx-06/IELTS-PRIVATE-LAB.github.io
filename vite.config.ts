
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Use the GitHub Pages repository path only in GitHub Actions.
// Local development continues using the normal root path.
const isGitHubActions = process.env.GITHUB_ACTIONS === "true";

export default defineConfig({
  base: isGitHubActions
    ? "/IELTS-PRIVATE-LAB.github.io/"
    : "/",

  plugins: [react(), tailwindcss()],

  server: {
    host: true,
    port: 5173,
    allowedHosts: true,
  },

  preview: {
    host: true,
    port: 4173,
    allowedHosts: true,
  },
});
