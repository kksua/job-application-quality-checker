import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import AccountRoot from "./AccountRoot";

import "@fontsource/dm-serif-display/latin-400.css";
import "@fontsource-variable/inter";
import "./design.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AccountRoot />
  </StrictMode>,
);
