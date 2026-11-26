import { useEffect, useState, useSyncExternalStore } from "react";

/** Value that follows `value` after it has been stable for `delay` ms. */
export function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

// ------------------------------------------------------------------ theme

export type Theme = "light" | "dark";
const THEME_KEY = "buildcheck.theme";
const themeListeners = new Set<() => void>();

function readTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

let theme: Theme | null = null;

export function getTheme(): Theme {
  if (theme === null) theme = readTheme();
  return theme;
}

/** Apply the persisted theme to <html>. Called once before the first render. */
export function applyTheme(): void {
  document.documentElement.dataset.theme = getTheme();
}

export function setTheme(next: Theme): void {
  theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    /* not persisted */
  }
  applyTheme();
  themeListeners.forEach((listener) => listener());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (listener) => {
      themeListeners.add(listener);
      return () => themeListeners.delete(listener);
    },
    getTheme,
    getTheme,
  );
}

// -------------------------------------------------------------- clipboard

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall back to the legacy way below */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} — BuildCheck` : "BuildCheck — конфигуратор ПК";
  }, [title]);
}
