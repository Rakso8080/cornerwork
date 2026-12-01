import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import { StoreProvider } from './lib/store.tsx';
import { SocialProvider } from './lib/social.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <StoreProvider>
        <SocialProvider>
          <App />
        </SocialProvider>
      </StoreProvider>
    </ErrorBoundary>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const RELOAD_KEY = 'cornerwork.sw-reload';
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;

  // The new worker takes over immediately (public/sw.js), but the page in
  // memory is still the old bundle. One reload swaps it, guarded so a worker
  // loop can never trap the app in a refresh cycle.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    } catch {
      last = 0;
    }
    if (Date.now() - last < 15000) return;
    reloading = true;
    try {
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch {
      /* private mode: reload anyway */
    }
    window.location.reload();
  });

  window.addEventListener('load', () => {
    void navigator.serviceWorker
      // GitHub Pages serves sw.js with a short max-age; never let the browser's
      // HTTP cache decide whether this app is allowed to notice a new build.
      .register('./sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        const check = () => {
          if (document.visibilityState !== 'visible') return;
          void registration.update().catch(() => undefined);
          if (registration.waiting && navigator.serviceWorker.controller) {
            registration.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        };
        // Opening the app is the update check, instead of waiting for the
        // browser's own (up to 24 hour) schedule.
        check();
        window.setInterval(check, 60000);
        document.addEventListener('visibilitychange', check);
        window.addEventListener('focus', check);
      })
      .catch(() => {
        /* offline support is optional; the app works without it */
      });
  });
}
