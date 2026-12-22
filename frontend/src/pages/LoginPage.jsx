import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../utils/index';
import { escapeHTML } from '../utils/index';

export default function LoginPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [devGoogle, setDevGoogle] = useState(false);
  const [rememberMe, setRememberMe] = useState(localStorage.getItem('swah_remember_me') === 'true');

  useEffect(() => {
    const checkSession = async () => {
      try {
        const d = await api('/api/auth/me');
        if (d.user) {
          setUser(d.user);
          navigate('/profile');
        } else {
          // Backend reports whether the secondary (dev) Google strategy is enabled.
          setDevGoogle(!!d.devGoogle);
        }
      } catch (e) {
        // Not logged in — leave login UI
      }
    };
    checkSession();
  }, [navigate]);

  if (user) return null; // redirected

  const handleGoogleLogin = async () => {
    localStorage.setItem('swah_remember_me', rememberMe ? 'true' : 'false');
    const next = new URLSearchParams(window.location.search).get('next') || '/products';
    const returnOrigin = encodeURIComponent(window.location.origin);
    window.location.href = `/api/auth/google?next=${encodeURIComponent(next)}&rememberMe=${rememberMe}&returnOrigin=${returnOrigin}`;
  };

  const handleGoogleDevLogin = async () => {
    localStorage.setItem('swah_remember_me', rememberMe ? 'true' : 'false');
    const next = new URLSearchParams(window.location.search).get('next') || '/products';
    const returnOrigin = encodeURIComponent(window.location.origin);
    window.location.href = `/api/auth/google-dev?next=${encodeURIComponent(next)}&rememberMe=${rememberMe}&returnOrigin=${returnOrigin}`;
  };

  const handleGuestContinue = () => {
    navigate('/products');
  };

  const handleRememberMeChange = (e) => {
    setRememberMe(e.target.checked);
  };

  return (
    <main>
      <div className="login-overlay show">
        <section className="form-card">
          <span className="eyebrow">SWAH.IN ACCOUNT</span>
          <h1>WELCOME BACK.</h1>
          <p className="muted">
            Sign in securely with your Google account to track orders and check out faster.
          </p>
          <button
            className="btn"
            id="googleSignInBtn"
            onClick={handleGoogleLogin}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '10px', width: '100%' }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"/>
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.3v3.1A12 12 0 0 0 12 24z"/>
              <path fill="#FBBC05" d="M5.3 14.31A7.2 7.2 0 0 1 4.92 12c0-.8.14-1.58.38-2.31v-3.1H1.3A12 12 0 0 0 0 12c0 1.94.46 3.77 1.3 5.41l4-3.1z"/>
              <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.59l4 3.1C6.24 6.86 8.88 4.75 12 4.75z"/>
            </svg>
            Continue with Google
          </button>
          {devGoogle && (
            <button
              className="btn"
              id="googleSignInDevBtn"
              onClick={handleGoogleDevLogin}
              style={{ marginTop: '0.8rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '10px', width: '100%' }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"/>
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.3v3.1A12 12 0 0 0 12 24z"/>
                <path fill="#FBBC05" d="M5.3 14.31A7.2 7.2 0 0 1 4.92 12c0-.8.14-1.58.38-2.31v-3.1H1.3A12 12 0 0 0 0 12c0 1.94.46 3.77 1.3 5.41l4-3.1z"/>
                <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.59l4 3.1C6.24 6.86 8.88 4.75 12 4.75z"/>
              </svg>
              Continue with Google (Dev)
            </button>
          )}

          <div style={{ marginTop: '1.2rem', padding: '12px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '6px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0 }}>
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={handleRememberMeChange}
                style={{ cursor: 'pointer', width: '18px', height: '18px' }}
              />
              <span className="muted" style={{ fontSize: '0.9rem' }}>Keep me signed in for 30 days</span>
            </label>
          </div>

          <p className="muted" id="loginNote" style={{ marginTop: '1.2rem', fontSize: '0.85rem' }}>
            You can also continue browsing without signing in.
          </p>
          <a href="/" className="guest-link" onClick={handleGuestContinue}>
            Continue as guest →
          </a>
        </section>
      </div>
    </main>
  );
}
