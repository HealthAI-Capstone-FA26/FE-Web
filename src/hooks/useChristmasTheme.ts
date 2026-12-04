import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

const THEME_STORAGE_KEY = '4am_christmas_theme_enabled';
const SNOW_STORAGE_KEY = '4am_christmas_snow_enabled';

function readBool(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  const saved = window.localStorage.getItem(key);
  return saved === null ? fallback : saved === 'true';
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notifySubscribers(): void {
  for (const listener of listeners) {
    listener();
  }
}

function getThemeSnapshot(): boolean {
  if (import.meta.env.VITE_CHRISTMAS_THEME === 'false') return false;
  return readBool(THEME_STORAGE_KEY, true);
}

function getSnowSnapshot(): boolean {
  return readBool(SNOW_STORAGE_KEY, true);
}

/**
 * Công tắc quản lý Theme Giáng Sinh tạm thời cho Patient Portal.
 * Dùng useSyncExternalStore để đồng bộ tức thì giữa DashboardLayout và các view con.
 */
export function useChristmasTheme(isScopeEnabled = true) {
  const envDisabled = import.meta.env.VITE_CHRISTMAS_THEME === 'false';

  const themeEnabled = useSyncExternalStore(subscribe, getThemeSnapshot, () => !envDisabled);
  const snowPref = useSyncExternalStore(subscribe, getSnowSnapshot, () => true);

  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const toggleTheme = useCallback(() => {
    if (envDisabled || typeof window === 'undefined') return;
    const next = !getThemeSnapshot();
    window.localStorage.setItem(THEME_STORAGE_KEY, String(next));
    notifySubscribers();
  }, [envDisabled]);

  const toggleSnow = useCallback(() => {
    if (typeof window === 'undefined') return;
    const next = !getSnowSnapshot();
    window.localStorage.setItem(SNOW_STORAGE_KEY, String(next));
    notifySubscribers();
  }, []);

  const isChristmas = isScopeEnabled && !envDisabled && themeEnabled;

  return {
    isChristmas,
    themeEnabled,
    snowEnabled: isChristmas && snowPref && !reducedMotion,
    userSnowPref: snowPref,
    reducedMotion,
    toggleTheme,
    toggleSnow,
  };
}
