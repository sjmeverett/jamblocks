import { inApp } from "./platform";

// light or dark colours, or whichever the system is using. Kept between
// visits and restarts, like the zoom: it's not part of any one song

export type ColorScheme = "system" | "light" | "dark";

const schemeKey = "jamblocks.colorScheme";

export function loadColorScheme(): ColorScheme {
  const saved = localStorage.getItem(schemeKey);
  return saved === "light" || saved === "dark" ? saved : "system";
}

export function saveColorScheme(scheme: ColorScheme) {
  localStorage.setItem(schemeKey, scheme);
  applyColorScheme(scheme);
}

// index.css picks the colours from data-scheme, or follows the system
// without it
export function applyColorScheme(scheme: ColorScheme) {
  if (scheme === "system") delete document.documentElement.dataset.scheme;
  else document.documentElement.dataset.scheme = scheme;
  if (inApp) {
    void setWindowTheme(scheme).catch((e) =>
      console.warn("Couldn't change the title bar's colours", e),
    );
  }
}

// the desktop app's title bar and dialogs. Null follows the system
async function setWindowTheme(scheme: ColorScheme) {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().setTheme(scheme === "system" ? null : scheme);
}
