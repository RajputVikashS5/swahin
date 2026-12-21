import { Outlet, useLocation } from 'react-router-dom';
import Header from './Header.jsx';
import Footer from './Footer.jsx';
import SplashScreen from './SplashScreen.jsx';
import { useSplashScreen } from '../hooks/useSplashScreen.js';
import { SPLASH_CONFIG } from '../config/splashConfig.js';
import { useStore } from '../context/StoreContext.jsx';
import { resolveAssetUrl } from '../utils/index';

// Wraps every storefront route with the shared header + footer chrome.
// Admin uses its own minimal shell (no storefront chrome).
//
// The cinematic splash screen plays once per page-load / manual refresh on
// storefront routes, and skips excluded routes such as /admin and /checkout.
export default function Layout() {
  const location = useLocation();
  const { settings } = useStore();
  const { show, revealed, dismiss } = useSplashScreen(location.pathname);

  const shellClass = SPLASH_CONFIG.playback.animateHomepageReveal
    ? `swah-app-shell ${revealed ? 'swah-app-shell--revealed' : 'swah-app-shell--waiting'}`
    : '';

  const bgUrl = settings?.backgroundImage ? resolveAssetUrl(settings.backgroundImage) : '';

  return (
    <>
      {show && <SplashScreen onComplete={dismiss} />}
      {bgUrl && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: -1,
            backgroundImage: `linear-gradient(rgba(0,0,0,.78), rgba(0,0,0,.86)), url("${bgUrl}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundAttachment: 'fixed',
            pointerEvents: 'none'
          }}
        />
      )}
      <div className={shellClass}>
        <Header />
        <Outlet />
        <Footer />
      </div>
    </>
  );
}
