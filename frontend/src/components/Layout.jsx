import { Outlet, useLocation } from 'react-router-dom';
import Header from './Header.jsx';
import Footer from './Footer.jsx';
import SplashScreen from './SplashScreen.jsx';
import { useSplashScreen } from '../hooks/useSplashScreen.js';
import { SPLASH_CONFIG } from '../config/splashConfig.js';
import { useStore } from '../context/StoreContext.jsx';
import { resolveAssetUrl } from '../utils/index';

// Wraps every storefront route with the shared header + footer chrome.
// Uses a true fixed <img> background layer so it stays visible on mobile
// and never shifts/jitters while scrolling (fixes iOS/Android background-attachment bugs).
export default function Layout() {
  const location = useLocation();
  const { settings } = useStore();
  const { show, revealed, dismiss } = useSplashScreen(location.pathname);

  const shellClass = SPLASH_CONFIG.playback.animateHomepageReveal
    ? `swah-app-shell ${revealed ? 'swah-app-shell--revealed' : 'swah-app-shell--waiting'}`
    : '';

  const bgUrl = settings?.backgroundImage ? resolveAssetUrl(settings.backgroundImage) : '/assets/banners/bg.jpg';

  return (
    <>
      {show && <SplashScreen onComplete={dismiss} />}
      {bgUrl && (
        <div className="swah-fixed-bg" aria-hidden="true">
          <img src={bgUrl} alt="" />
          <div className="swah-fixed-bg__overlay" />
        </div>
      )}
      <div className={shellClass}>
        <Header />
        <Outlet />
        <Footer />
      </div>
    </>
  );
}
