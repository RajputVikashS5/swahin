import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { money, escapeHTML, toast, resolveAssetUrl, api } from '../utils/index';
import { useStore } from '../context/StoreContext.jsx';

export default function ProductDetailPage() {
  const { id } = useParams();
  const { addToCart, user } = useStore();
  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [activeImg, setActiveImg] = useState(0);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [qty, setQty] = useState(1);

  // Reviews & feedback
  const [summary, setSummary] = useState(null);
  const [productReviews, setProductReviews] = useState([]);
  const [eligibility, setEligibility] = useState(null);
  const [reviewForm, setReviewForm] = useState({ rating: 5, title: '', content: '' });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const r = await fetch('/api/products');
        const products = r.ok ? await r.json() : [];
        const p = products.find((x) => String(x.id) === String(id)) || null;
        setProduct(p);
        setActiveImg(0);
        if (p) {
          setQty(1);
          setSelectedSize(p.sizes?.[0] || '');
          setSelectedColor(p.colors?.[0] || '');
          setRelated(
            products.filter((x) =>
              (p.relatedProductIds || []).includes(x.id),
            ),
          );
        } else {
          setRelated([]);
        }
      } catch (e) {
        console.warn('Product unavailable:', e);
      }
    };
    load();
  }, [id]);

  // Load rating summary + published reviews for this product
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const load = async () => {
      try {
        const [sumRes, revRes] = await Promise.all([
          api(`/api/products/${id}/rating-summary`),
          api(`/api/products/${id}/reviews?limit=5`).catch(() => ({ reviews: [] })),
        ]);
        if (cancelled) return;
        setSummary(sumRes.summary || null);
        setProductReviews(revRes.reviews || []);
      } catch {
        /* DB offline or no reviews — section renders empty */
      }
    };
    load();
    return () => { cancelled = true; };
  }, [id]);

  // Check whether the signed-in user can review this product
  useEffect(() => {
    if (!user || !id) return;
    let cancelled = false;
    api(`/api/account/review-eligibility/${id}`)
      .then((r) => { if (!cancelled) setEligibility(r); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [user, id]);

  const submitReview = async () => {
    const { rating, title, content } = reviewForm;
    if (!content.trim() && !title.trim()) {
      toast('Write a few words about the product first');
      return;
    }
    setSubmitting(true);
    try {
      await api(`/api/products/${id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating, title, content }),
      });
      toast('Thanks! Your review is live.');
      setSubmitted(true);
      setReviewForm({ rating: 5, title: '', content: '' });
      // Refresh the summary + review list so the new review appears
      const [sumRes, revRes] = await Promise.all([
        api(`/api/products/${id}/rating-summary`),
        api(`/api/products/${id}/reviews?limit=5`).catch(() => ({ reviews: [] })),
      ]);
      setSummary(sumRes.summary || null);
      setProductReviews(revRes.reviews || []);
    } catch (e) {
      toast(e.message || 'Could not submit review');
    } finally {
      setSubmitting(false);
    }
  };

  if (!product)
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <p className="muted">Product not found.</p>
        <Link to="/products">← Back to shop</Link>
      </div>
    );

  const images = (Array.isArray(product.images) ? product.images : []).filter(Boolean).map(resolveAssetUrl);
  const sizes = Array.isArray(product.sizes) && product.sizes.length ? product.sizes : ['One Size'];

  const matchedVariant = Array.isArray(product.variants)
    ? product.variants.find((v) =>
        (!selectedSize || v.size === selectedSize) && (!selectedColor || v.color === selectedColor)
      )
    : null;

  const addToBag = async () => {
    try {
      await addToCart(product.id, selectedSize, selectedColor, qty, matchedVariant?.sku || '');
      toast('Added to bag');
    } catch (e) {
      toast(e.message || 'Could not add to bag');
    }
  };

  return (
    <main>
      <section className="page-top">
        <div className="breadcrumbs">
          <Link to="/">Home</Link> / <Link to="/products">Shop</Link> / Product
        </div>
      </section>

      <div className="product-detail" id="productDetail">
        <div className="detail-gallery-wrap">
          <div className="gallery-main swah-carousel-viewport">
            <div
              className="swah-carousel-track"
              data-carousel-track
              style={{ transform: `translateX(-${activeImg * 100}%)`, transition: 'transform 0.3s ease' }}
            >
              {images.map((im, i) => (
                <div className="swah-carousel-slide" key={i}>
                  <img src={im} alt={escapeHTML(product.name)} onClick={() => setActiveImg(i)} />
                </div>
              ))}
            </div>
            {images.length > 1 && (
              <>
                <button className="carousel-arrow carousel-prev" onClick={() => setActiveImg((a) => (a - 1 + images.length) % images.length)}>‹</button>
                <button className="carousel-arrow carousel-next" onClick={() => setActiveImg((a) => (a + 1) % images.length)}>›</button>
              </>
            )}
            <span className="gallery-counter">{images.length > 1 ? activeImg + 1 + ' / ' + images.length : ''}</span>
          </div>
          {images.length > 1 && (
            <div className="thumbs">
              {images.map((im, i) => (
                <button key={i} className={i === activeImg ? 'active' : ''} onClick={() => setActiveImg(i)}>
                  <img src={im} alt={escapeHTML(product.name)} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="detail-copy">
          <span className="eyebrow">
            {escapeHTML(product.category || '')} / {escapeHTML(product.subcategory || '')}
          </span>
          <h1>{escapeHTML(product.name)}</h1>
          <p>
            <strong className="price">{money(product.price)}</strong>
            {Number(product.originalPrice) > 0 && (
              <span className="old-price">{money(product.originalPrice)}</span>
            )}
          </p>
          <p className="muted">
            ★ {Number(product.rating || 0).toFixed(1)} · {Number(product.reviewCount) || 0} reviews
          </p>
          <p>{escapeHTML(product.description || '')}</p>

          <p className="eyebrow">Select size</p>
          <div className="option-row" id="sizes">
            {sizes.map((v, i) => (
              <button key={i} className={`chip ${selectedSize === v ? 'active' : ''}`} onClick={() => setSelectedSize(v)} data-size={v}>
                {escapeHTML(v)}
              </button>
            ))}
          </div>

          {product.colors?.length ? (
            <>
              <p className="eyebrow">Select colour</p>
              <div className="option-row" id="colors">
                {product.colors.map((v, i) => (
                  <button key={i} className={`chip ${selectedColor === v ? 'active' : ''}`} onClick={() => setSelectedColor(v)}>
                    {escapeHTML(v)}
                  </button>
                ))}
              </div>
            </>
          ) : null}

          <div className="qty">
            <span>Quantity</span>
            <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
            <strong>{qty}</strong>
            <button onClick={() => setQty(qty + 1)}>+</button>
          </div>

          <div className="detail-actions">
            <button className="btn" onClick={addToBag}>Add to bag</button>
          </div>

          <p className="muted">✓ {escapeHTML(product.stockStatus || 'In stock')} · Secure checkout · Easy support</p>
        </div>
      </div>

      {/* ── Ratings & Reviews ─────────────────────────────────────── */}
      <section className="section wrap" id="reviewsSection">
        <div className="section-head">
          <div>
            <span className="eyebrow">From our customers</span>
            <h2>RATINGS &amp; REVIEWS</h2>
          </div>
          {summary && Number(summary.totalReviews) > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="review-stars">
                {'★'.repeat(Math.round(Number(summary.averageRating) || 0))}
                {'☆'.repeat(5 - Math.round(Number(summary.averageRating) || 0))}
              </span>
              <span className="muted">
                {Number(summary.averageRating).toFixed(1)} · {summary.totalReviews} review{summary.totalReviews === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </div>

        <div className="review-grid" style={{ marginTop: '20px' }}>
          {productReviews.map((r) => (
            <article key={r.reviewId} className="review-card">
              <div className="review-stars">
                {'★'.repeat(Math.max(0, Math.min(5, Number(r.rating) || 0)))}
                {'☆'.repeat(5 - Math.max(0, Math.min(5, Number(r.rating) || 0)))}
              </div>
              {r.title && <h3>{escapeHTML(r.title)}</h3>}
              <p>{escapeHTML(r.content || '')}</p>
              <small>
                {r.verifiedPurchase ? '✓ Verified purchase · ' : ''}
                {new Date(r.createdAt || Date.now()).toLocaleDateString('en-IN')}
                {r.adminResponse ? ` · Reply: ${escapeHTML(r.adminResponse)}` : ''}
              </small>
            </article>
          ))}

          {/* Review form card */}
          <article className="review-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0 }}>Write a review</h3>

            {!user ? (
              <p className="muted" style={{ margin: 0 }}>
                <Link to="/login" style={{ color: 'var(--neon, #b6ff00)' }}>Sign in</Link>{' '}
                to share your feedback on {escapeHTML(product.name)}.
              </p>
            ) : submitted ? (
              <p className="muted" style={{ margin: 0 }}>Thanks — you’ve already reviewed this product.</p>
            ) : eligibility?.eligible ? (
              <>
                <div>
                  <span style={{ fontSize: '.85rem', color: '#ccc' }}>Your rating</span>
                  <div className="review-stars" style={{ cursor: 'pointer', fontSize: '1.5rem', display: 'inline-block' }}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <span
                        key={n}
                        onClick={() => setReviewForm((f) => ({ ...f, rating: n }))}
                        style={{ opacity: n <= reviewForm.rating ? 1 : 0.25 }}
                      >
                        ★
                      </span>
                    ))}
                  </div>
                </div>
                <input
                  value={reviewForm.title}
                  onChange={(e) => setReviewForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Headline (optional)"
                  maxLength={80}
                  style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid var(--line, #333)', background: 'rgba(255,255,255,.05)', color: '#fff', fontFamily: 'inherit' }}
                />
                <textarea
                  value={reviewForm.content}
                  onChange={(e) => setReviewForm((f) => ({ ...f, content: e.target.value }))}
                  placeholder="Fit, fabric, quality — what should others know?"
                  rows={3}
                  maxLength={1000}
                  style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid var(--line, #333)', background: 'rgba(255,255,255,.05)', color: '#fff', fontFamily: 'inherit', resize: 'vertical' }}
                />
                <button className="btn" onClick={submitReview} disabled={submitting} style={{ alignSelf: 'flex-start' }}>
                  {submitting ? 'Submitting…' : 'Submit review'}
                </button>
              </>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                {escapeHTML(eligibility?.reason || 'Only verified purchasers can review this product.')}
                {/purchase/i.test(eligibility?.reason || '') && (
                  <> You can leave a review once your order is delivered.</>
                )}
              </p>
            )}
          </article>
        </div>
      </section>

      <section className="section">
        <span className="eyebrow">Keep exploring</span>
        <h2>YOU MAY ALSO LIKE</h2>
        <div className="product-grid" id="relatedProducts">
          {related.map((p) => (
            <Link to={`/products/${p.id}`} key={p.id}>
              <article className="product-card">
                <img src={resolveAssetUrl(p.images?.[0]) || '/assets/banners/hero-banner.jpg'} alt={escapeHTML(p.name)} />
                <div className="product-info">
                  <h3>{escapeHTML(p.name)}</h3>
                  <span className="price">{money(p.price)}</span>
                </div>
              </article>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
