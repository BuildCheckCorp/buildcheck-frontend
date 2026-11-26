// Bridge injected by the Electron preload script of buildcheck-desktop.
// In a regular browser `window.buildcheckDesktop` is undefined.
export interface BuildcheckDesktopBridge {
  /** True when the app runs inside the desktop client. */
  isDesktop?: boolean;
  /** API host chosen by the user in the desktop settings, e.g. "https://buildcheck.example.ru". */
  apiBaseUrl?: string;
  /** Opens the native "connection settings" window. */
  openSettings?: () => void;
}

declare global {
  interface Window {
    buildcheckDesktop?: BuildcheckDesktopBridge;
  }
}
