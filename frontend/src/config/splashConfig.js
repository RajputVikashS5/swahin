/**
 * SWAH.IN — Centralized Cinematic Startup Animation Configuration
 *
 * Modify values here to tune timing, colors, glow, visibility,
 * excluded routes, or disable the splash screen entirely.
 */
export const SPLASH_CONFIG = Object.freeze({
  /** Set to false to completely disable the startup animation */
  enabled: true,

  /** Animation timeline markers in milliseconds */
  timing: Object.freeze({
    logoStart: 200,      // 0–200ms: pure black background
    loadingStart: 500,   // 200–500ms: logo scale/blur/glow reveal
    fadeOutStart: 1000,  // 500–1000ms: neon illumination + progress bar
    exitStart: 1300,     // 1000–1300ms: logo & bar fade out
    totalDuration: 1500, // 1300–1500ms: overlay fades to reveal homepage
    safetyCap: 4000,     // hard cap so the splash can never get stuck
  }),

  /** Shorter timings used when prefers-reduced-motion: reduce is active */
  reducedMotionTiming: Object.freeze({
    logoStart: 40,
    loadingStart: 100,
    fadeOutStart: 260,
    exitStart: 320,
    totalDuration: 420,
    safetyCap: 800,
  }),

  /** Brand logo asset path (leading slash so nested routes resolve correctly) */
  logoSrc: '/assets/logo/swah-logo-white.png',
  logoAlt: 'SWAH',

  /** Logo dimensions */
  logoSize: Object.freeze({
    desktopHeight: '72px',
    desktopMaxWidth: '210px',
    tabletHeight: '62px',
    tabletMaxWidth: '180px',
    mobileHeight: '52px',
    mobileMaxWidth: '148px',
  }),

  /** Colors & glow */
  backgroundColor: '#000000',
  glowColor: '#B6FF00',
  glowRgb: '182, 255, 0',
  glowIntensity: 1, // Multiplier (0.5 = subtle, 1 = standard, 1.4 = intense)

  /** Motion easing curves */
  easing: Object.freeze({
    reveal: 'cubic-bezier(0.16, 1, 0.3, 1)',
    exit: 'cubic-bezier(0.4, 0, 0.2, 1)',
  }),

  /** Loading indicator visibility */
  showProgressBar: true,
  showLoadingText: true,
  loadingText: 'Loading Your World',

  /** Route allowlist: when non-empty, splash ONLY plays on these exact paths */
  onlyRoutes: Object.freeze(['/']),

  /** Route prefixes where the splash screen must NOT play */
  excludedRoutes: Object.freeze(['/admin', '/checkout']),

  /** Playback behavior */
  playback: Object.freeze({
    /** Play once per full page load / manual refresh (ignored on SPA navigation) */
    oncePerPageLoad: true,
    /** Apply subtle entrance animation to header/hero when splash finishes */
    animateHomepageReveal: true,
  }),
});

export default SPLASH_CONFIG;
