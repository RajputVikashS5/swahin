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
          <button className="btn" id="googleSignInBtn" onClick={handleGoogleLogin}>
            Continue with Google
          </button>
          {devGoogle && (
            <button className="btn" id="googleSignInDevBtn" onClick={handleGoogleDevLogin} style={{ marginTop: '0.8rem' }}>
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
