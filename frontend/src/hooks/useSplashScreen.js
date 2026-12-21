import { useState, useCallback, useEffect } from 'react';
import { SPLASH_CONFIG } from '../config/splashConfig.js';

/**
 * SWAH.IN — Splash Screen Hook
 *
 * Behaviour:
 * - Plays once per full page load / manual browser refresh (F5, Ctrl+R).
 * - Never replays during internal React Router navigation or state updates.
 * - Immediately bypassed on excluded routes (e.g. /admin, /checkout) or when disabled.
 * - Removes the static preload overlay immediately if the splash is skipped.
 */
const SPLASH_KEY = '__swah_splash_shown__';

function isRouteAllowed(pathname) {
  const path = String(pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const excluded = SPLASH_CONFIG.excludedRoutes.some((prefix) => {
    const p = prefix.toLowerCase();
    return path === p || path.startsWith(`${p}/`);
  });
  if (excluded) return false;

  if (Array.isArray(SPLASH_CONFIG.onlyRoutes) && SPLASH_CONFIG.onlyRoutes.length > 0) {
    return SPLASH_CONFIG.onlyRoutes.some((allowed) => {
      const a = String(allowed || '/').toLowerCase().replace(/\/+$/, '') || '/';
      return path === a;
    });
  }
  return true;
}

export function useSplashScreen(pathname = '/') {
  const shouldShowInitially = () => {
    if (!SPLASH_CONFIG.enabled) return false;
    if (!isRouteAllowed(pathname)) return false;
    if (SPLASH_CONFIG.playback.oncePerPageLoad && window[SPLASH_KEY]) return false;
    return true;
  };

  const [show, setShow] = useState(shouldShowInitially);
  const [revealed, setRevealed] = useState(() => !shouldShowInitially());

  // If the splash is skipped on initial load (excluded route / disabled / already shown),
  // ensure the static preload overlay from index.html is removed right away.
  useEffect(() => {
    if (!show) {
      const preload = document.getElementById('swah-splash-preload');
      if (preload) preload.remove();
      if (SPLASH_CONFIG.playback.oncePerPageLoad) {
        window[SPLASH_KEY] = true;
      }
      setRevealed(true);
    }
  }, [show]);

  const dismiss = useCallback(() => {
    if (SPLASH_CONFIG.playback.oncePerPageLoad) {
      window[SPLASH_KEY] = true;
    }
    setShow(false);
    setRevealed(true);
    if (document.body.style.overflow === 'hidden') {
      document.body.style.overflow = '';
    }
  }, []);

  return { show, revealed, dismiss };
}

export default useSplashScreen;
