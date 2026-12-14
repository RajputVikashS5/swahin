import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { cart, setCart, money, escapeHTML, api, toast } from '../utils/index';

export default function ProductDetailPage() {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [activeImg, setActiveImg] = useState(0);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [qty, setQty] = useState(1);
  const [allProducts, setAllProducts] = useState([]);

  useEffect(() => {
    const load = async () => {
      try {
        const r = await fetch('/api/products');
        const products = r.ok ? await r.json() : [];
        setAllProducts(products);
        const p = products.find((x) => String(x.id) === String(id)) || products[0];
        setProduct(p);
        if (p) {
          setQty(1);
          setSelectedSize(p.sizes?.[0] || '');
          setSelectedColor(p.colors?.[0] || '');
          setRelated(
            products.filter((x) =>
              (p.relatedProductIds || []).includes(x.id),
            ),
          );
        }
      } catch (e) {
        console.warn('Product unavailable:', e);
      }
    };
    load();
  }, [id]);

  if (!product)
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <p className="muted">Product not found.</p>
        <Link to="/products">← Back to shop</Link>
      </div>
    );

  const images = (Array.isArray(product.images) ? product.images : []).filter(Boolean);
  const sizes = Array.isArray(product.sizes) && product.sizes.length ? product.sizes : ['One Size'];

  const addToBag = () => {
    for (let i = 0; i < qty; i++) {
      let c = cart();
      const key = product.id + '|' + selectedSize + '|' + selectedColor;
      let item = c.find((x) => x.key === key);
      if (item) item.qty++;
      else c.push({ key, id: product.id, size: selectedSize, color: selectedColor, qty: 1 });
      localStorage.setItem('swah_cart', JSON.stringify(c));
    }
    updateCartCount();
    toast('Added to bag');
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
            <div className="swah-carousel-track" data-carousel-track>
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
              <button key={i} className="chip" onClick={() => setSelectedSize(v)} data-size={v}>
                {escapeHTML(v)}
              </button>
            ))}
          </div>

          {product.colors?.length ? (
            <>
              <p className="eyebrow">Select colour</p>
              <div className="option-row" id="colors">
                {product.colors.map((v, i) => (
                  <button key={i} className="chip" onClick={() => setSelectedColor(v)}>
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
            <button className="btn ghost" onClick={() => toggleWish(product.id)}>♡ Wishlist</button>
          </div>

          <p className="muted">✓ {escapeHTML(product.stockStatus || 'In stock')} · Secure checkout · Easy support</p>
        </div>
      </div>

      <section className="section">
        <span className="eyebrow">Keep exploring</span>
        <h2>YOU MAY ALSO LIKE</h2>
        <div className="product-grid" id="relatedProducts">
          {related.map((p) => (
            <Link to={`products/${p.id}`} key={p.id}>
              <article className="product-card">
                <img src={p.images?.[0] || 'assets/banners/hero-banner.jpg'} alt={escapeHTML(p.name)} />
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

function toggleWish(id) {
  const w = wishlist();
  const saving = !w.includes(id);
  if (saving) w.push(id);
  else w.filter((x) => x !== id);
  localStorage.setItem('swah_wishlist', JSON.stringify(w));
  toast(saving ? 'Saved to wishlist' : 'Removed from wishlist');
}

function wishlist() {
  try {
    const v = JSON.parse(localStorage.getItem('swah_wishlist') ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function updateCartCount() {
  const c = cart();
  document.querySelectorAll('[data-cart-count]').forEach((e) => {
    e.textContent = c.reduce((n, x) => n + x.qty, 0);
  });
}
