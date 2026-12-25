import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { applyColorScheme, loadColorScheme } from "./appearance";
import { keepAudioRunning } from "./platform";

applyColorScheme(loadColorScheme());
keepAudioRunning();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
