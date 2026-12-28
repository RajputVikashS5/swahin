import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStore } from '../context/StoreContext.jsx';

const profileIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="3.4"/><path d="M5.2 20a6.8 6.8 0 0 1 13.6 0"/></svg>';
const bagIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';

function CategoryTree({ gender, categories, legacyData, onNavigate }) {
  // Prefer live Admin-managed categories (Gender -> Category -> Subcategory)
  const dbCats = (categories || []).filter((c) => c.gender === gender || c.gender === 'All');
  if (dbCats.length > 0) {
    return (
      <div className="drawer-gender">
        <strong>{gender.toUpperCase()}</strong>
        {dbCats.map((cat) => {
          const subs = Array.isArray(cat.subcategoryItems) ? cat.subcategoryItems : [];
          return subs.length > 0 ? (
            <details key={cat._id || cat.name}>
              <summary>{cat.name}</summary>
              <Link
                className="drawer-sub"
                to={`/products?gender=${encodeURIComponent(gender)}&category=${encodeURIComponent(cat.name)}`}
                onClick={onNavigate}
              >
                All {cat.name}
              </Link>
              {subs.map((sub) => (
                <Link
                  key={sub._id || sub.name}
                  className="drawer-sub"
                  to={`/products?gender=${encodeURIComponent(gender)}&category=${encodeURIComponent(cat.name)}&subcategory=${encodeURIComponent(sub.name)}`}
                  onClick={onNavigate}
                >
                  {sub.name}
                </Link>
              ))}
            </details>
          ) : (
            <Link
              key={cat._id || cat.name}
              className="drawer-sub"
              style={{ paddingLeft: 0 }}
              to={`/products?gender=${encodeURIComponent(gender)}&category=${encodeURIComponent(cat.name)}`}
              onClick={onNavigate}
            >
              {cat.name}
            </Link>
          );
        })}
      </div>
    );
  }

  const groups = legacyData?.[gender] || {};
  return (
    <div className="drawer-gender">
      <strong>{gender.toUpperCase()}</strong>
      {Object.keys(groups).map((group) => (
        <details key={group}>
          <summary>{group}</summary>
          {(groups[group] || []).map((sub) => (
            <Link
              key={sub}
              className="drawer-sub"
              to={`/products?gender=${encodeURIComponent(gender)}&category=${encodeURIComponent(group)}&subcategory=${encodeURIComponent(sub)}`}
              onClick={onNavigate}
            >
              {sub}
            </Link>
          ))}
        </details>
      ))}
    </div>
  );
}

export default function Header() {
  const { settings, cartCount, user, logout } = useStore();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [sessionWarning, setSessionWarning] = useState(null);
  const [dbCategories, setDbCategories] = useState([]);

  // Always close sidebar drawer on any route/query navigation
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  // Load live Gender -> Category -> Subcategory tree for the sidebar
  useEffect(() => {
    fetch('/api/categories')
      .then((r) => (r.ok ? r.json() : { categories: [] }))
      .then((d) => setDbCategories(Array.isArray(d.categories) ? d.categories : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(Math.max(0, window.scrollY) > 18);
      const nav = document.querySelector('.navbar');
      nav?.classList.remove('nav-hidden');
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Apply the scrolled class directly to the navbar.
  useEffect(() => {
    document.querySelectorAll('.navbar').forEach((n) => n.classList.toggle('navbar-scrolled', scrolled));
  }, [scrolled]);

  // Check session status periodically
  useEffect(() => {
    if (!user) return;

    const checkSession = async () => {
      try {
        const d = await fetch('/api/user/session', { credentials: 'include' });
        if (!d.ok) return;
        const data = await d.json();
        const session = data.session;

        // Warn at 80% of timeout or when session will expire soon
        const timeLeft = user.isAdmin
          ? session.timeoutInAdmin
          : session.timeoutInCustomer;

        let warning = null;
        if (timeLeft <= 300 && timeLeft > 0) { // 5 minutes left
          warning = {
            type: 'warning',
            message: `Your session will expire in ${Math.ceil(timeLeft / 60)} minutes.`
          };
        } else if (timeLeft <= 0) {
          warning = {
            type: 'expired',
            message: 'Your session has expired. Please sign in again.'
          };
        }

        setSessionWarning(warning);
      } catch (e) {
        // Ignore session check errors
      }
    };

    checkSession();
    const interval = setInterval(checkSession, 60000); // Check every minute
    return () => clearInterval(interval);
  }, [user]);

  const handleSessionWarningDismiss = () => {
    setSessionWarning(null);
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch (e) {
      console.error('Logout error:', e);
    }
  };

  const toggleMenu = (force) => setDrawerOpen((cur) => (force === undefined ? !cur : force));

  const Bag = ({ mobile }) => (
    <Link
      className={`icon-btn ${mobile ? 'bag-mobile' : 'bag-desktop'}`}
      to="/cart"
      aria-label="Shopping bag"
      title="Shopping bag"
    >
      <span dangerouslySetInnerHTML={{ __html: bagIcon }} />
      <span className="cart-count">{cartCount}</span>
    </Link>
  );

  return (
    <>
      {sessionWarning && (
        <div style={{
          background: sessionWarning.type === 'warning' ? '#FF9800' : '#f44336',
          color: '#fff',
          padding: '12px',
          textAlign: 'center',
          position: 'relative',
          zIndex: 50,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <span>{sessionWarning.message}</span>
          {sessionWarning.type === 'expired' && (
            <button onClick={handleLogout} style={{ background: 'rgba(255,255,255,.2)', color: '#fff', border: 'none', padding: '6px 16px', borderRadius: '4px', cursor: 'pointer' }}>
              Sign In
            </button>
          )}
          <button onClick={handleSessionWarningDismiss} style={{ background: 'transparent', border: 'none', color: 'rgba(255,255,255,.8)', cursor: 'pointer', fontSize: '1.2rem' }}>×</button>
        </div>
      )}

      <header className="navbar">
        <div className="nav-left">
          <button className="icon-btn menu-trigger" aria-label="Open menu" onClick={() => toggleMenu()}>☰</button>
          <Bag mobile />
        </div>
        <Link className="brand" to="/" aria-label="SWAH.IN home">
          <img src="/assets/logo/swah-logo-white.png" alt="SWAH.IN" />
        </Link>
        <div className="nav-right">
          <Link className="icon-btn profile-nav" to={user ? '/profile' : '/login'} aria-label={user ? 'Profile' : 'Login'} title={user ? 'Profile' : 'Login / Profile'}>
            <span dangerouslySetInnerHTML={{ __html: profileIcon }} />
          </Link>
          <Link className="icon-btn search-nav" to="/products" aria-label="Search">⌕</Link>
          <Bag />
        </div>
      </header>

      <div
        className={`drawer-backdrop ${drawerOpen ? 'open' : ''}`}
        onClick={() => toggleMenu(false)}
      />
      <nav className={`drawer ${drawerOpen ? 'open' : ''}`}>
        <div className="drawer-top">
          <span className="brand">
            <img src="/assets/logo/swah-logo-white.png" alt="SWAH.IN" />
          </span>
          <button className="icon-btn" aria-label="Close menu" onClick={() => toggleMenu(false)}>×</button>
        </div>
        <Link to="/products" onClick={() => toggleMenu(false)}>Shop all</Link>
        <CategoryTree gender="Men" categories={dbCategories} legacyData={settings.catalog} onNavigate={() => toggleMenu(false)} />
        <CategoryTree gender="Women" categories={dbCategories} legacyData={settings.catalog} onNavigate={() => toggleMenu(false)} />
        <div className="drawer-help">
          <Link to="/about" onClick={() => toggleMenu(false)}>About us</Link>
          <Link to="/help" onClick={() => toggleMenu(false)}>Help centre</Link>
          <Link to="/complaints" onClick={() => toggleMenu(false)}>Complaints</Link>
          <a href="https://www.instagram.com/swah.inn" target="_blank" rel="noopener" onClick={() => toggleMenu(false)}>Instagram ↗</a>
        </div>
      </nav>
    </>
  );
}
