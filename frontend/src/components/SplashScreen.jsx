import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { SPLASH_CONFIG } from '../config/splashConfig.js';

/**
 * SWAH.IN — Cinematic Splash Screen
 *
 * Configurable timeline (~1.5s default):
 *   0–200ms    — Pure black background
 *   200–500ms  — Original SWAH logo scales up, unblurs, fades in, neon glow blooms
 *   500–1000ms — Neon illumination + breathing glow + decorative progress bar
 *   1000–1300ms — Logo and loading indicator gradually fade out
 *   1300–1500ms — Overlay fades smoothly to reveal the already-rendered homepage
 */
const PHASES = Object.freeze({
  IDLE: 'idle',
  LOGO: 'logo',
  LOADING: 'loading',
  FADEOUT: 'fadeout',
  EXIT: 'exit',
  DONE: 'done',
});

export default function SplashScreen({ onComplete, config = SPLASH_CONFIG }) {
  const [phase, setPhase] = useState(PHASES.IDLE);
  const [progress, setProgress] = useState(0);

  const timersRef = useRef([]);
  const progressIntervalRef = useRef(null);
  const progressValRef = useRef(0);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
  }, []);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    clearAllTimers();
    setPhase(PHASES.DONE);
    onCompleteRef.current?.();
  }, [clearAllTimers]);

  useEffect(() => {
    // Lock scroll while the splash is active
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Remove the static preload overlay div from index.html (if present)
    const preload = document.getElementById('swah-splash-preload');
    if (preload) preload.remove();

    const reduced = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );

    const t = reduced ? config.reducedMotionTiming : config.timing;

    // 200ms: Logo reveal (scale, blur-to-sharp, fade, glow bloom)
    const tLogo = setTimeout(() => setPhase(PHASES.LOGO), t.logoStart);

    // 500ms: Neon illumination + decorative loading progress bar
    const tLoading = setTimeout(() => {
      setPhase(PHASES.LOADING);
      if (!config.showProgressBar) return;

      if (reduced) {
        setProgress(100);
        return;
      }

      const fillDuration = Math.max(200, t.fadeOutStart - t.loadingStart - 20);
      const tickMs = 16;
      const step = (100 * tickMs) / fillDuration;

      progressIntervalRef.current = setInterval(() => {
        progressValRef.current += step;
        if (progressValRef.current >= 100) {
          progressValRef.current = 100;
          setProgress(100);
          clearInterval(progressIntervalRef.current);
          progressIntervalRef.current = null;
          return;
        }
        setProgress(Math.round(progressValRef.current));
      }, tickMs);
    }, t.loadingStart);

    // 1000ms: Logo and progress indicator gradually fade out
    const tFadeOut = setTimeout(() => {
      setProgress(100);
      setPhase(PHASES.FADEOUT);
    }, t.fadeOutStart);

    // 1300ms: Overlay fades smoothly into homepage
    const tExit = setTimeout(() => setPhase(PHASES.EXIT), t.exitStart);

    // 1500ms: Unmount & restore scrolling/interaction
    const tDone = setTimeout(finish, t.totalDuration);

    // Hard safety cap so splash can never get stuck
    const tSafety = setTimeout(finish, t.safetyCap);

    timersRef.current = [tLogo, tLoading, tFadeOut, tExit, tDone, tSafety];

    return () => {
      clearAllTimers();
      document.body.style.overflow = prevOverflow;
    };
  }, [clearAllTimers, finish, config]);

  const cssVars = useMemo(() => ({
    '--splash-bg': config.backgroundColor,
    '--splash-glow-color': config.glowColor,
    '--splash-glow-rgb': config.glowRgb,
    '--splash-glow-intensity': String(config.glowIntensity),
    '--splash-logo-h-desktop': config.logoSize.desktopHeight,
    '--splash-logo-w-desktop': config.logoSize.desktopMaxWidth,
    '--splash-logo-h-tablet': config.logoSize.tabletHeight,
    '--splash-logo-w-tablet': config.logoSize.tabletMaxWidth,
    '--splash-logo-h-mobile': config.logoSize.mobileHeight,
    '--splash-logo-w-mobile': config.logoSize.mobileMaxWidth,
    '--splash-ease-reveal': config.easing.reveal,
    '--splash-ease-exit': config.easing.exit,
  }), [config]);

  if (phase === PHASES.DONE) return null;

  const classSuffix = phase === PHASES.IDLE ? '' : ` swah-splash--${phase}`;

  return (
    <div
      className={`swah-splash${classSuffix}`}
      style={cssVars}
      role="status"
      aria-busy={phase !== PHASES.EXIT}
      aria-live="polite"
      aria-label="Loading SWAH"
    >
      <div className="swah-splash__content">
        <div className="swah-splash__logo">
          <img
            src={config.logoSrc}
            alt={config.logoAlt}
            loading="eager"
            decoding="async"
          />
        </div>

        {config.showProgressBar && (
          <div className="swah-splash__progress" aria-hidden="true">
            <div
              className="swah-splash__progress-fill"
              style={{ transform: `scaleX(${progress / 100})` }}
            />
          </div>
        )}

        {config.showLoadingText && (
          <p className="swah-splash__text">{config.loadingText}</p>
        )}
      </div>
    </div>
  );
}
