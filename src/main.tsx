import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Self-hosted Inter font — no runtime requests to Google Fonts.
import "@fontsource-variable/inter";
import "./styles.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
