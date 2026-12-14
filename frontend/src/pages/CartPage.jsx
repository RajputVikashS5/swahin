import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { money } from '../utils/index';

const CART_KEY = 'swah_cart';

function loadCart() {
  try {
    const v = JSON.parse(localStorage.getItem(CART_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function CartPage() {
  const [items, setItems] = useState(loadCart());
  const [products, setProducts] = useState([]);

  // Load catalog so we can look up product details for the bag.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch('/api/products');
        if (r.ok) setProducts(await r.json());
      } catch {
        /* catalog unavailable */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = () => setItems(loadCart());

  const changeQty = (key, delta) => {
    const c = loadCart();
    const item = c.find((x) => x.key === key);
    if (!item) return refresh();
    item.qty = Math.max(1, item.qty + delta);
    localStorage.setItem(CART_KEY, JSON.stringify(c));
    refresh();
  };

  const removeItem = (key) => {
    const c = loadCart().filter((x) => x.key !== key);
    localStorage.setItem(CART_KEY, JSON.stringify(c));
    refresh();
  };

  const detail = (x) => products.find((p) => String(p.id) === String(x.id));
  const subtotal = items.reduce((s, x) => {
    const p = detail(x);
    return s + (p ? p.price * x.qty : 0);
  }, 0);

  return (
    <main className="wrap">
      <section className="page-top">
        <span className="eyebrow">Your bag</span>
        <h1>YOUR BAG</h1>
      </section>

      {items.length === 0 ? (
        <div className="empty">
          <h2>Your bag is waiting.</h2>
          <p className="muted">Find something that feels like you.</p>
          <Link className="btn" to="/products">Explore products</Link>
        </div>
      ) : (
        <div className="checkout-layout">
          <div id="cartItems">
            {items.map((x) => {
              const p = detail(x);
              return (
                <div className="cart-row" key={x.key}>
                  {p && p.images?.[0] && <img src={p.images[0]} alt={p.name} />}
                  <div>
                    <h3>{p?.name || x.id}</h3>
                    <p className="muted">{x.size || 'One size'}{x.color ? ' · ' + x.color : ''}</p>
                    <button className="chip" onClick={() => changeQty(x.key, -1)}>−</button> {x.qty}{' '}
                    <button className="chip" onClick={() => changeQty(x.key, 1)}>+</button>{' '}
                    <button className="chip" onClick={() => removeItem(x.key)}>Remove</button>
                  </div>
                  {p && <strong className="cart-price">{money(p.price * x.qty)}</strong>}
                </div>
              );
            })}
          </div>
          <div id="cartSummary">
            <h3>Order summary</h3>
            <p>Subtotal <strong style={{ float: 'right' }}>{money(subtotal)}</strong></p>
            <p className="muted">Shipping calculated at checkout.</p>
            <Link className="btn" to="/checkout" style={{ width: '100%', display: 'inline-block', textAlign: 'center' }}>
              Continue to checkout
            </Link>
          </div>
        </div>
      )}
    </main>
  );
}
