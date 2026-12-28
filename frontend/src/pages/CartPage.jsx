import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { money, resolveAssetUrl } from '../utils/index';
import { useStore } from '../context/StoreContext';

export function CartPage() {
  const { user, cart, products, cartLoading, changeQty, removeFromCart, applyCoupon, cartCount } = useStore();

  const detail = (item) => products.find((p) => String(p.id) === String(item.productId));
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const subtotal = round2(cart.subtotalPaise / 100);
  const discount = round2((cart.discountPaise || 0) / 100);
  const shipping = round2((cart.shippingPaise || 0) / 100);
  const taxable = Math.max(0, round2(subtotal - discount));
  const gst = round2(taxable * 0.075);
  const total = round2(taxable + shipping + gst);

  // Issues detection
  const unavailableItems = cart.issues?.unavailable || [];
  const insufficientStock = cart.issues?.insufficientStock || [];

  const handleApplyCoupon = async () => {
    const code = prompt('Enter coupon code:');
    if (code) {
      try {
        await applyCoupon(code);
      } catch (e) {
        alert(e.message || 'Coupon not valid');
      }
    }
  };

  return (
    <main className="wrap">
      <section className="page-top">
        <span className="eyebrow">Your bag</span>
        <h1>YOUR BAG</h1>
      </section>

      {cartLoading ? (
        <div className="empty">
          <div className="loading">Loading your bag...</div>
        </div>
      ) : cart.items.length === 0 ? (
        <div className="empty">
          <h2>Your bag is waiting.</h2>
          <p className="muted">Find something that feels like you.</p>
          <Link className="btn" to="/products">Explore products</Link>
        </div>
      ) : (
        <div className="checkout-layout">
          <div id="cartItems">
            {/* Warnings section */}
            {(unavailableItems.length > 0 || insufficientStock.length > 0) && (
              <div style={{
                background: 'rgba(255, 152, 0, 0.1)',
                border: '1px solid #FF9800',
                padding: '12px',
                borderRadius: '8px',
                marginBottom: '16px'
              }}>
                <strong>⚠️ Attention:</strong>
                {unavailableItems.length > 0 && (
                  <p style={{ margin: '4px 0 0', fontSize: '0.9rem' }}>
                    {unavailableItems.length} product(s) in your bag are no longer available.
                  </p>
                )}
                {insufficientStock.length > 0 && (
                  <p style={{ margin: '4px 0 0', fontSize: '0.9rem' }}>
                    Insufficient stock for {insufficientStock.length} item(s).
                  </p>
                )}
              </div>
            )}

            {cart.items.map((item) => {
              const p = detail(item);
              const unavailable = unavailableItems.some(i => i.productId === item.productId);
              const lowStock = insufficientStock.some(i => i.productId === item.productId && i.sku === item.sku);

              return (
                <div
                  className="cart-row"
                  key={item.itemId}
                  style={{ opacity: unavailable ? 0.5 : 1 }}
                >
                  {p && p.images?.[0] && <img src={resolveAssetUrl(p.images[0])} alt={p.name} />}
                  <div className="cart-row-body">
                    <div className="cart-row-info">
                      <h3 style={{ margin: 0 }}>{p?.name || item.productId}</h3>
                      <p className="muted" style={{ margin: '4px 0 6px' }}>
                        {item.size || 'One size'}{item.color ? ' · ' + item.color : ''}
                      </p>

                      {unavailable && (
                        <span style={{
                          background: 'rgba(244, 67, 54, 0.15)',
                          color: '#f44336',
                          padding: '4px 8px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 600
                        }}>
                          No longer available
                        </span>
                      )}
                      {lowStock && !unavailable && (
                        <span style={{
                          background: 'rgba(255, 152, 0, 0.15)',
                          color: '#FF9800',
                          padding: '4px 8px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 600
                        }}>
                          Low stock
                        </span>
                      )}
                    </div>

                    <div className="cart-row-controls">
                      <div className="cart-qty-group">
                        <button
                          className="chip"
                          aria-label={item.quantity <= 1 ? 'Remove item' : 'Decrease quantity'}
                          onClick={() => item.quantity <= 1 ? removeFromCart(item.itemId) : changeQty(item.itemId, item.quantity - 1)}
                        >−</button>
                        <span className="cart-qty-val">{item.quantity}</span>
                        <button className="chip" aria-label="Increase quantity" onClick={() => changeQty(item.itemId, item.quantity + 1)}>+</button>
                        <button className="chip cart-remove-btn" onClick={() => removeFromCart(item.itemId)}>Remove</button>
                      </div>
                      {p && <strong className="cart-price">{money((p.price || 0) * item.quantity)}</strong>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div id="cartSummary" className="summary">
            <h3>Order summary</h3>
            <div style={{ marginBottom: '16px' }}>
              <p style={{ display: 'flex', justifyContent: 'space-between', margin: '8px 0' }}>
                Subtotal <strong>{money(subtotal)}</strong>
              </p>
              {discount > 0 && (
                <p style={{ display: 'flex', justifyContent: 'space-between', margin: '4px 0', color: '#4CAF50' }}>
                  Discount <strong>-{money(discount)}</strong>
                </p>
              )}
              <p style={{ display: 'flex', justifyContent: 'space-between', margin: '4px 0' }}>
                Shipping <strong>{shipping === 0 ? 'Free' : money(shipping)}</strong>
              </p>
              <p style={{ display: 'flex', justifyContent: 'space-between', margin: '4px 0' }}>
                GST (7.5%) <strong>{money(gst)}</strong>
              </p>
              <p style={{ display: 'flex', justifyContent: 'space-between', margin: '12px 0', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,.12)', fontSize: '1.1rem', fontWeight: 600 }}>
                Total <strong>{money(total)}</strong>
              </p>
              <p className="muted" style={{ fontSize: '0.8rem' }}>Final shipping may adjust by PIN code at checkout.</p>
            </div>

            {cart.coupon ? (
              <div style={{
                background: 'rgba(76, 175, 80, 0.1)',
                padding: '10px',
                borderRadius: '6px',
                marginBottom: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <span style={{ color: '#4CAF50', fontWeight: 600 }}>Coupon applied: {cart.coupon}</span>
                <button
                  className="btn small"
                  style={{ background: 'rgba(255,255,255,.1)' }}
                  onClick={() => applyCoupon('')}
                >
                  Remove
                </button>
              </div>
            ) : (
              <button
                className="btn ghost small"
                onClick={handleApplyCoupon}
                style={{ width: '100%', marginBottom: '16px' }}
              >
                Have a coupon code? Apply
              </button>
            )}

            <Link
              className="btn"
              to={user ? '/checkout' : '/login?next=/checkout'}
              style={{ width: '100%', display: 'inline-block', textAlign: 'center' }}
            >
              Continue to checkout
            </Link>
          </div>
        </div>
      )}
    </main>
  );
}