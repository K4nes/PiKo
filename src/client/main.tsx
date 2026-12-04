import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@ui-sdk/core/web.css";
import "./styles.css";
import App from "./App";
import { applyStoredAppearance } from "./api";
import { applyTypography, readTypography } from "./fontPrefs";

applyStoredAppearance();
applyTypography(readTypography());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
