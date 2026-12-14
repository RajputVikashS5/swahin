import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api, money } from '../utils/index';
import { useStore } from '../context/StoreContext';

export function CheckoutPage() {
  const navigate = useNavigate();
  const { user, cart, clearCart, products } = useStore();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [orderSummary, setOrderSummary] = useState({
    items: [],
    subtotal: 0,
    shipping: 0,
    discount: 0,
    total: 0
  });

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    pin: '',
    coupon: '',
    paymentMethod: 'COD'
  });

  const [couponApplied, setCouponApplied] = useState(null);
  const [shippingQuote, setShippingQuote] = useState(null);

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!user) {
      navigate('/login?next=/checkout');
    }
  }, [user, navigate]);

  // Prefill form with user data
  useEffect(() => {
    if (user) {
      setFormData(prev => ({
        ...prev,
        name: user.name || '',
        email: user.email || '',
        phone: user.phone || '',
        address: user.address || '',
        city: user.city || '',
        state: user.state || '',
        pin: user.pin || ''
      }));
    }
  }, [user]);

  // Calculate order summary
  useEffect(() => {
    const items = cart.map(item => {
      const product = products.find(p => p.id === item.id);
      return {
        key: item.key,
        id: item.id,
        name: product?.name || 'Unknown',
        price: product?.price || 0,
        qty: item.qty,
        size: item.size,
        color: item.color
      };
    });

    const subtotal = items.reduce((sum, item) => sum + (item.price * item.qty), 0);

    setOrderSummary(prev => ({
      ...prev,
      items,
      subtotal,
      discount: couponApplied?.discount || 0,
      shipping: shippingQuote?.charge || 99,
      total: Math.max(0, subtotal + (shippingQuote?.charge || 99) - (couponApplied?.discount || 0))
    }));
  }, [cart, products, couponApplied, shippingQuote]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    setError('');
  };

  const handlePinChange = async (e) => {
    const { value } = e.target;
    setFormData(prev => ({ ...prev, pin: value }));

    if (value.length === 6 && /^\d{6}$/.test(value)) {
      try {
        const quote = await api('/api/shipping/quote', {
          method: 'POST',
          body: JSON.stringify({ pin: value, subtotal: orderSummary.subtotal })
        });
        setShippingQuote(quote);
      } catch (err) {
        console.error('Shipping quote failed:', err);
      }
    }
  };

  const handleApplyCoupon = async (e) => {
    e.preventDefault();
    if (!formData.coupon.trim()) {
      setCouponApplied(null);
      return;
    }

    try {
      const result = await api('/api/coupon/validate', {
        method: 'POST',
        body: JSON.stringify({
          code: formData.coupon,
          subtotal: orderSummary.subtotal
        })
      });
      setCouponApplied(result);
      setError('');
    } catch (err) {
      setError(err.message || 'Coupon not valid');
      setCouponApplied(null);
    }
  };

  const validateForm = () => {
    if (!formData.name.trim()) return 'Full name is required';
    if (!formData.phone.trim() || !/^[0-9+ -]{10,15}$/.test(formData.phone)) return 'Valid phone number required';
    if (!formData.address.trim()) return 'Address is required';
    if (!formData.city.trim()) return 'City is required';
    if (!formData.state.trim()) return 'State is required';
    if (!/^\d{6}$/.test(formData.pin)) return 'Valid 6-digit PIN code required';
    if (cart.length === 0) return 'Your cart is empty';
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const orderData = {
        items: orderSummary.items,
        customer: {
          name: formData.name,
          email: formData.email,
          phone: formData.phone,
          address: formData.address,
          city: formData.city,
          state: formData.state,
          pin: formData.pin
        },
        coupon: couponApplied?.code || '',
        paymentMethod: formData.paymentMethod
      };

      const result = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify(orderData)
      });

      // Clear cart and redirect to success
      clearCart();
      localStorage.setItem('swah_last_order', JSON.stringify(result));
      navigate('/order-success');
    } catch (err) {
      setError(err.message || 'Failed to place order. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (!user) return null; // Redirecting

  // Show empty cart message
  if (cart.length === 0) {
    return (
      <main className="wrap">
        <section className="page-top">
          <span className="eyebrow">Your bag is empty</span>
          <h1>NOTHING TO CHECK OUT</h1>
        </section>
        <p className="muted" style={{ marginBottom: '20px' }}>
          Add some products to your cart before proceeding to checkout.
        </p>
        <Link className="btn" to="/products">Go to products</Link>
      </main>
    );
  }

  return (
    <main className="wrap">
      <section className="page-top">
        <span className="eyebrow">Almost there</span>
        <h1>CHECKOUT.</h1>
        <p className="muted">Review your details and complete your order.</p>
      </section>

      <div className="checkout-layout">
        <form className="form-card" onSubmit={handleSubmit} style={{ margin: 0 }}>
          {error && (
            <div style={{
              background: '#f44336',
              color: '#fff',
              padding: '12px',
              borderRadius: '6px',
              marginBottom: '18px',
              fontSize: '0.9rem'
            }}>
              {error}
            </div>
          )}

          <h2>Delivery details</h2>
          <label>
            Full name
            <input
              name="name"
              value={formData.name}
              onChange={handleInputChange}
              required
            />
          </label>

          <label>
            Email
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleInputChange}
              readOnly
            />
          </label>

          <label>
            Phone
            <input
              type="tel"
              name="phone"
              value={formData.phone}
              onChange={handleInputChange}
              required
              pattern="[0-9+ -]{10,15}"
              placeholder="Enter 10+ digit phone number"
            />
          </label>

          <label>
            Address
            <input
              name="address"
              value={formData.address}
              onChange={handleInputChange}
              required
            />
          </label>

          <label>
            City
            <input
              name="city"
              value={formData.city}
              onChange={handleInputChange}
              required
            />
          </label>

          <label>
            State
            <input
              name="state"
              value={formData.state}
              onChange={handleInputChange}
              required
            />
          </label>

          <label>
            PIN code
            <input
              name="pin"
              value={formData.pin}
              onChange={handlePinChange}
              required
              inputMode="numeric"
              maxLength="6"
              pattern="[0-9]{6}"
              placeholder="6-digit PIN code"
            />
          </label>

          {shippingQuote && (
            <p className="muted" style={{ fontSize: '0.9rem', background: 'rgba(76, 175, 80, 0.1)', padding: '8px', borderRadius: '4px' }}>
              ✓ Shipping: {shippingQuote.label} ({money(shippingQuote.charge)})
            </p>
          )}

          <h3 style={{ marginTop: '24px' }}>Coupon code</h3>
          <div className="search-box">
            <input
              name="coupon"
              value={formData.coupon}
              onChange={handleInputChange}
              placeholder="Enter coupon code"
            />
            <button className="btn small" type="button" onClick={handleApplyCoupon}>
              Apply
            </button>
          </div>
          {couponApplied && (
            <p className="muted" style={{ fontSize: '0.9rem', color: '#4CAF50' }}>
              ✓ Coupon applied: {money(couponApplied.discount)} discount
            </p>
          )}

          <h3 style={{ marginTop: '24px' }}>Payment</h3>
          <label className="payment-choice">
            <input
              type="radio"
              name="paymentMethod"
              value="COD"
              checked={formData.paymentMethod === 'COD'}
              onChange={handleInputChange}
            />
            Cash on delivery (pay when you receive)
          </label>
          <p className="muted">Your order will be pending until confirmed by our team.</p>

          <button
            className="btn"
            type="submit"
            disabled={loading || cart.length === 0}
            style={{ opacity: loading ? 0.6 : 1, cursor: loading ? 'not-allowed' : 'pointer' }}
          >
            {loading ? 'Placing order...' : 'Place order'}
          </button>
        </form>

        <aside className="summary">
          <h3>Order summary</h3>

          {orderSummary.items.length > 0 ? (
            <>
              {orderSummary.items.map(item => (
                <div key={item.key} style={{ marginBottom: '10px', paddingBottom: '10px', borderBottom: '1px solid rgba(255,255,255,.12)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                    <span>{item.name} × {item.qty}</span>
                    <strong>{money(item.price * item.qty)}</strong>
                  </div>
                  {(item.size || item.color) && (
                    <small className="muted" style={{ fontSize: '0.8rem' }}>
                      {item.size && `Size: ${item.size}`}{item.size && item.color && ' · '}{item.color && `Color: ${item.color}`}
                    </small>
                  )}
                </div>
              ))}

              <div style={{ marginTop: '15px', paddingTop: '15px', borderTop: '2px solid rgba(255,255,255,.12)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.95rem' }}>
                  <span>Subtotal</span>
                  <span>{money(orderSummary.subtotal)}</span>
                </div>

                {shippingQuote && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.95rem' }}>
                    <span>Shipping</span>
                    <span>{money(shippingQuote.charge)}</span>
                  </div>
                )}

                {couponApplied && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.95rem', color: '#4CAF50' }}>
                    <span>Discount</span>
                    <span>-{money(couponApplied.discount)}</span>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,.12)', fontSize: '1.1rem', fontWeight: 'bold' }}>
                  <span>Total</span>
                  <span>{money(orderSummary.total)}</span>
                </div>
              </div>
            </>
          ) : (
            <p className="muted">Your cart is empty</p>
          )}
        </aside>
      </div>
    </main>
  );
}