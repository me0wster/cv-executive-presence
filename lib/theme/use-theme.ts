"use client";

import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  getTheme,
  isThemeId,
  type ThemeId,
} from "@/lib/theme/themes";
import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

function readTheme(): ThemeId {
  const value = document.documentElement.dataset.theme;
  return isThemeId(value) ? value : DEFAULT_THEME;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keep tabs in sync when the theme is changed in another window.
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY && isThemeId(event.newValue)) {
      applyTheme(event.newValue, { persist: false });
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function applyTheme(id: ThemeId, { persist = true } = {}) {
  const root = document.documentElement;
  if (root.dataset.theme !== id) root.dataset.theme = id;

  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute("content", getTheme(id).ink);

  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, id);
    } catch {
      // Storage can be unavailable (private mode); the theme still applies.
    }
  }
  listeners.forEach((listener) => listener());
}

/** Current theme id plus a setter. Server render always uses the default. */
export function useTheme(): [ThemeId, (id: ThemeId) => void] {
  const theme = useSyncExternalStore(subscribe, readTheme, () => DEFAULT_THEME);
  const setTheme = useCallback((id: ThemeId) => applyTheme(id), []);
  return [theme, setTheme];
}
