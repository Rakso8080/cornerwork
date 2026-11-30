import { useEffect, useMemo, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const displayMode = window.matchMedia?.('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(displayMode || iosStandalone);
}

/**
 * Chrome fires `beforeinstallprompt` once, often before a screen mounts. Keep it
 * at module scope so the whole app can offer installation at any point.
 */
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedNow = isStandalone();
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedNow = true;
    notify();
  });
  const display = window.matchMedia?.('(display-mode: standalone)');
  display?.addEventListener?.('change', () => {
    if (display.matches) {
      installedNow = true;
      notify();
    }
  });
}

export function useInstallPrompt() {
  const [, force] = useState(0);

  useEffect(() => {
    const listener = () => force((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const { ios, iosSafari } = useMemo(() => {
    if (typeof navigator === 'undefined') return { ios: false, iosSafari: false };
    const ua = navigator.userAgent;
    const iPhoneOrPod = /iphone|ipod/i.test(ua);
    const iPad = /ipad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isIos = iPhoneOrPod || iPad;
    // Only Safari can add a web app to the iOS Home Screen. Chrome, Firefox,
    // Edge, in-app browsers and Google Search all need the link opened in Safari.
    const nonSafari = /crios|fxios|edgios|opios|gsa|instagram|fban|fbav|line\/|snapchat|tiktok/i.test(ua);
    return { ios: isIos, iosSafari: isIos && !nonSafari };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') installedNow = true;
    deferredPrompt = null;
    notify();
    return choice.outcome;
  };

  return { canInstall: deferredPrompt !== null, installed: installedNow, ios, iosSafari, install };
}
