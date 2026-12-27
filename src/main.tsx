import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { applyPerfMode } from "@/lib/device-perf";

// Must run before the first render so the shell and the shader scene can pick
// the static lite tier from the very first frame.
applyPerfMode();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
