import { useState, useEffect, useRef } from 'react';
import { money, escapeHTML } from '../utils/index';

export default function IndexPage() {
  const [products, setProducts] = useState([]);
  const [reviews, setReviews] = useState([]);
  const newDropsRef = useRef(null);
  const bestSellersRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const [prodRes, sfRes] = await Promise.all([
          fetch('/api/products'),
          fetch('/api/storefront'),
        ]);
        if (prodRes.ok) setProducts(await prodRes.json());
        if (sfRes.ok) {
          const sf = await sfRes.json();
          setReviews(sf.reviews || []);
        }
      } catch {
        console.warn('Storefront unavailable; showing empty grid.');
      } finally {
        if (!cancelled) setProducts((p) => p);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const newDrops = products
    .filter((p) => (p.badges || []).some((b) => /new/i.test(b)))
    .slice(0, 8);
  const bestSellers = products
    .filter((p) => (p.badges || []).includes('Bestseller'))
    .slice(0, 8);

  const scrollSlider = (ref, dir) => {
    const el = ref.current;
    if (!el) return;
    const step = Math.max(240, el.clientWidth * 0.8);
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const ProductCard = ({ p }) => {
    const images = (Array.isArray(p.images) ? p.images : []).filter(Boolean);
    const src = images[0] || 'assets/banners/hero-banner.jpg';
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

  return (
    <main>
      {/* ── Hero ───────────────────────────────────────────────────── */}
      <section className="hero">
        <div className="hero-content">
          <span className="eyebrow">The new streetwear edit</span>
          <h1>WEAR YOUR <span style={{ color: '#B6FF00' }}>IDENTITY.</span></h1>
          <p>Redefine your style. Discover the latest drops.</p>
          <div className="actions">
            <a className="btn" href="/products">Shop now ↗</a>
            <a className="btn ghost" href="/categories">Explore collection</a>
          </div>
        </div>
      </section>

      {/* ── New Drops ──────────────────────────────────────────────── */}
      <section className="section wrap">
        <div className="section-head">
          <div>
            <span className="eyebrow">Just landed</span>
            <h2>NEW DROPS</h2>
          </div>
          <a className="nav-link" href="/products?sort=newest">View all ↗</a>
        </div>
        <div className="product-grid product-slider" ref={newDropsRef} aria-label="New drops">
          {newDrops.map((p) => <ProductCard key={p.id} p={p} />)}
        </div>
      </section>

      {/* ── Best Sellers ───────────────────────────────────────────── */}
      <section className="section wrap">
        <div className="section-head">
          <div>
            <span className="eyebrow">The community favourites</span>
            <h2>BEST SELLERS</h2>
          </div>
          <div className="slider-actions">
            <button className="icon-btn" onClick={() => scrollSlider(bestSellersRef, -1)} aria-label="Previous">←</button>
            <button className="icon-btn" onClick={() => scrollSlider(bestSellersRef, 1)} aria-label="Next">→</button>
            <a className="nav-link" href="/products?sort=best">Shop all ↗</a>
          </div>
        </div>
        <div className="product-grid product-slider best-slider" ref={bestSellersRef} aria-label="Best sellers">
          {bestSellers.map((p) => <ProductCard key={p.id} p={p} />)}
        </div>
      </section>

      {/* ── Reviews ────────────────────────────────────────────────── */}
      {reviews.length > 0 && (
        <section className="section wrap" id="customerReviews">
          <div className="section-head">
            <span className="eyebrow">Real words, real people</span>
            <h2>THE COMMUNITY</h2>
          </div>
          <div className="review-grid">
            {reviews.map((r, i) => (
              <article key={i} className="review-card">
                <div className="review-stars">{'★'.repeat(Math.max(1, Math.min(5, Number(r.rating) || 5)))}</div>
                <h3>{escapeHTML(r.title || 'Customer review')}</h3>
                <p>{escapeHTML(r.body || '')}</p>
                <small>{escapeHTML(r.name || 'SWAH customer')}</small>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}