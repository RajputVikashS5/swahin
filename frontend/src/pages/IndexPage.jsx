import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { money, escapeHTML, resolveAssetUrl } from '../utils/index';

export default function IndexPage() {
  const [products, setProducts] = useState([]);
  const [tableGroups, setTableGroups] = useState([]);
  const [categories, setCategories] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [showHomeReviews, setShowHomeReviews] = useState(true);
  const [heroSettings, setHeroSettings] = useState({});
  const newDropsRef = useRef(null);
  const bestSellersRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const [prodRes, sfRes, catRes, tgRes] = await Promise.all([
          fetch('/api/products'),
          fetch('/api/storefront'),
          fetch('/api/categories'),
          fetch('/api/table-groups'),
        ]);
        const prodData = prodRes.ok ? await prodRes.json() : [];
        if (!cancelled) setProducts(prodData);
        const tgData = tgRes.ok ? await tgRes.json() : { tableGroups: [] };
        if (!cancelled && Array.isArray(tgData.tableGroups)) setTableGroups(tgData.tableGroups);

        if (sfRes.ok) {
          const sf = await sfRes.json();
          if (!cancelled) {
            setReviews(sf.reviews || []);
            if (sf.settings) {
              setHeroSettings(sf.settings);
              // Admin can hide the section from the admin panel (StoreSettings)
              if (sf.settings.showHomeReviews === false) setShowHomeReviews(false);
            }
          }
        }

        const catData = catRes.ok ? await catRes.json() : { categories: [] };
        if (Array.isArray(catData.categories) && catData.categories.length > 0) {
          if (!cancelled) setCategories(catData.categories);
        } else {
          // Fallback: derive real categories from active products (never demo data)
          const map = new Map();
          for (const p of prodData) {
            const name = String(p.category || '').trim();
            if (!name) continue;
            const key = name.toLowerCase();
            const existing = map.get(key);
            if (existing) {
              existing.productCount += 1;
            } else {
              map.set(key, {
                _id: name,
                name,
                slug: key.replace(/[^a-z0-9]+/g, '-'),
                productCount: 1,
                image: (Array.isArray(p.images) ? p.images.find(Boolean) : '') || '',
              });
            }
          }
          if (!cancelled) setCategories([...map.values()]);
        }
      } catch {
        console.warn('Storefront unavailable; showing empty grid.');
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const SLIDER_LIMIT = 10;
  const allNewDrops = products.filter((p) => (p.badges || []).some((b) => /new/i.test(b)));
  const newDrops = allNewDrops.slice(0, SLIDER_LIMIT);
  const allBestSellers = products.filter((p) => (p.badges || []).includes('Bestseller'));
  const bestSellers = allBestSellers.slice(0, SLIDER_LIMIT);

  const scrollSlider = (ref, dir) => {
    const el = ref.current;
    if (!el) return;
    const step = Math.max(240, el.clientWidth * 0.8);
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const ProductCard = ({ p }) => {
    const images = (Array.isArray(p.images) ? p.images : []).filter(Boolean);
    const src = resolveAssetUrl(images[0]) || '/assets/banners/hero-banner.jpg';
    return (
      <article className="product-card">
        <div className="product-image">
          <a href={`products/${p.id}`}>
            <img loading="lazy" src={src} alt={escapeHTML(p.name || 'Product')} />
          </a>
          {p.badges?.[0] && <span className="badge">{escapeHTML(p.badges[0])}</span>}
        </div>
        <div className="product-info">
          <a href={`products/${p.id}`}>
            <h3>{escapeHTML(p.name || 'Product')}</h3>
          </a>
          <span className="price">{money(p.price)}</span>
          {p.originalPrice ? <span className="old-price">{money(p.originalPrice)}</span> : null}
        </div>
      </article>
    );
  };

  const ViewAllCard = ({ to, label }) => (
    <Link className="product-card slider-view-all-card" to={to} aria-label={`View all ${label}`}>
      <div className="slider-view-all-inner">
        <span className="slider-view-all-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </svg>
        </span>
        <h3>VIEW ALL</h3>
      </div>
    </Link>
  );

  return (
    <main>
      {/* ── Hero ───────────────────────────────────────────────────── */}
      {(() => {
        const heroImgUrl = heroSettings.heroImage ? resolveAssetUrl(heroSettings.heroImage) : '';
        const heroStyle = heroImgUrl
          ? { '--swah-hero-image': `url("${heroImgUrl}")` }
          : undefined;
        return (
          <section className="hero" style={heroStyle}>
            <div className="hero-content">
              <span className="eyebrow">{heroSettings.heroEyebrow || 'The new streetwear edit'}</span>
              <h1>
                {heroSettings.heroTitle ? (
                  heroSettings.heroTitle
                ) : (
                  <>WEAR YOUR <span style={{ color: '#B6FF00' }}>IDENTITY.</span></>
                )}
              </h1>
              <p>{heroSettings.heroDescription || 'Redefine your style. Discover the latest drops.'}</p>
              <div className="actions">
                <Link className="btn" to="/products">Shop now ↗</Link>
                <Link className="btn ghost" to="/categories">Explore collection</Link>
              </div>
            </div>
          </section>
        );
      })()}

      {/* ── Table Groups (Men / Women / Custom → Categories → Subcategories → Products) ── */}
      <section className="section wrap">
        <div className="section-head">
          <div>
            <span className="eyebrow">Browse by style</span>
            <h2>SHOP BY CATEGORY</h2>
          </div>
          <Link className="nav-link" to="/categories">View all ↗</Link>
        </div>
        <div className="level-grid">
          {(tableGroups.length > 0 ? tableGroups : [{ name: 'Men' }, { name: 'Women' }]).map((tg) => {
            const g = tg.name;
            const gProds = products.filter(p => String(p.gender || '').toLowerCase() === g.toLowerCase() || (['men', 'women'].includes(g.toLowerCase()) && String(p.gender || '').toLowerCase() === 'unisex'));
            const sampleCat = categories.find(c => String(c.gender || '').toLowerCase() === g.toLowerCase() && c.image);
            const sampleProd = gProds.find(p => Array.isArray(p.images) && p.images[0]);
            const img = resolveAssetUrl(tg.image || sampleCat?.image || sampleProd?.images?.[0] || '');
            return (
              <Link key={tg._id || g} className="level-card" to={`/categories?gender=${encodeURIComponent(g)}`}>
                {img ? (
                  <img loading="lazy" src={img} alt={g} />
                ) : (
                  <div style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg,#18181b,#09090b)' }} />
                )}
                <div className="level-copy">
                  <h3>{g}</h3>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ── New Drops ──────────────────────────────────────────────── */}
      <section className="section wrap">
        <div className="section-head">
          <div>
            <span className="eyebrow">Just landed</span>
            <h2>NEW DROPS</h2>
          </div>
          <Link className="nav-link" to="/products?collection=new-drops">View all ↗</Link>
        </div>
        <div className="product-grid product-slider" ref={newDropsRef} aria-label="New drops">
          {newDrops.map((p) => <ProductCard key={p.id} p={p} />)}
          {allNewDrops.length > 0 && (
            <ViewAllCard to="/products?collection=new-drops" label="New Drops" />
          )}
        </div>
      </section>

      {/* ── Most Loved ─────────────────────────────────────────────── */}
      <section className="section wrap">
        <div className="section-head">
          <div>
            <span className="eyebrow">The community favourites</span>
            <h2>MOST LOVED</h2>
          </div>
          <div className="slider-actions">
            <button className="icon-btn" onClick={() => scrollSlider(bestSellersRef, -1)} aria-label="Previous">←</button>
            <button className="icon-btn" onClick={() => scrollSlider(bestSellersRef, 1)} aria-label="Next">→</button>
            <Link className="nav-link" to="/products?collection=most-loved">Shop all ↗</Link>
          </div>
        </div>
        <div className="product-grid product-slider best-slider" ref={bestSellersRef} aria-label="Most loved">
          {bestSellers.map((p) => <ProductCard key={p.id} p={p} />)}
          {allBestSellers.length > 0 && (
            <ViewAllCard to="/products?collection=most-loved" label="Most Loved" />
          )}
        </div>
      </section>

      {/* ── Reviews & Feedback ─────────────────────────────────────── */}
      {showHomeReviews && reviews.length > 0 && (
        <section className="section wrap" id="customerReviews">
          <div className="section-head">
            <div>
              <span className="eyebrow">Real words, real people</span>
              <h2>REVIEWS &amp; FEEDBACK</h2>
            </div>
            <a className="nav-link" href="/products">Shop the collection ↗</a>
          </div>
          <div className="review-grid">
            {reviews.map((r) => (
              <article key={r.reviewId || r.id} className="review-card">
                {(r.productImage || r.productName) && (
                  <a
                    href={r.productId ? `products/${r.productId}` : '#'}
                    className="review-card-product"
                    style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '12px', textDecoration: 'none', color: 'inherit' }}
                  >
                    {r.productImage ? (
                      <img
                        src={resolveAssetUrl(r.productImage)}
                        alt={escapeHTML(r.productName || 'Product')}
                        style={{ width: '48px', height: '48px', objectFit: 'cover', borderRadius: '4px' }}
                        loading="lazy"
                      />
                    ) : (
                      <div style={{ width: '48px', height: '48px', borderRadius: '4px', background: 'rgba(0,0,0,.08)' }} />
                    )}
                    <strong style={{ fontSize: '0.85rem' }}>{escapeHTML(r.productName || 'SWAH product')}</strong>
                  </a>
                )}
                <div className="review-stars" style={{ color: '#b6ff00', letterSpacing: '2px' }}>
                  {'★'.repeat(Math.max(1, Math.min(5, Number(r.rating) || 5)))}
                  {'☆'.repeat(Math.max(0, 5 - Math.max(1, Math.min(5, Number(r.rating) || 5))))}
                </div>
                {r.title && <h3 style={{ margin: '8px 0 4px' }}>{escapeHTML(r.title)}</h3>}
                <p>{escapeHTML(r.content || r.body || '')}</p>
                <small>
                  {escapeHTML(r.customerName || r.name || 'SWAH customer')}
                  {r.verifiedPurchase ? ' · ✓ Verified purchase' : ''}
                </small>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}