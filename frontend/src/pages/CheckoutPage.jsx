import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api, money } from '../utils/index';
import { useStore } from '../context/StoreContext';

export function CheckoutPage() {
  const navigate = useNavigate();
  const { user, loading: authLoading, cart, clearCart, products, cartLoading } = useStore();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

  const [shippingQuote, setShippingQuote] = useState(null);

  // Redirect to login if not authenticated (wait for auth check to finish first)
  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/login?next=/checkout');
    }
  }, [authLoading, user, navigate]);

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
          body: JSON.stringify({ pin: value, subtotal: cart.subtotalPaise / 100 })
        });
        setShippingQuote(quote);
      } catch (err) {
        console.error('Shipping quote failed:', err);
      }
    }
  };

  const validateForm = () => {
    if (!formData.name.trim()) return 'Full name is required';
    if (!formData.phone.trim() || !/^[0-9+ -]{10,15}$/.test(formData.phone)) return 'Valid phone number required';
    if (!formData.address.trim()) return 'Address is required';
    if (!formData.city.trim()) return 'City is required';
    if (!formData.state.trim()) return 'State is required';
    if (!/^\d{6}$/.test(formData.pin)) return 'Valid 6-digit PIN code required';
    if (!cart.items || cart.items.length === 0) return 'Your cart is empty';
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
      const addressPayload = {
        name: formData.name,
        phone: formData.phone,
        line1: formData.address,
        city: formData.city,
        state: formData.state,
        pin: formData.pin,
        country: 'IN'
      };

      // 1. Create checkout session (validates cart + reserves inventory atomically)
      const sessionRes = await api('/api/checkout/session', {
        method: 'POST',
        body: JSON.stringify({
          address: addressPayload,
          coupon: cart.coupon || formData.coupon || '',
          paymentMethod: formData.paymentMethod
        })
      });

      if (!sessionRes.ok || !sessionRes.internalId) {
        throw new Error('Could not create checkout session');
      }

      const sessionId = sessionRes.internalId;

      if (formData.paymentMethod === 'COD') {
        // 2. Confirm COD order
        const confirmRes = await api(`/api/checkout/session/${sessionId}/confirm`, {
          method: 'POST'
        });

        if (!confirmRes.ok) {
          throw new Error('Could not confirm order');
        }

        clearCart();
        localStorage.setItem('swah_last_order', JSON.stringify({
          orderId: confirmRes.orderId,
          total: confirmRes.total,
          paymentStatus: confirmRes.paymentStatus
        }));
        navigate('/order-success');
      } else {
        // Razorpay payment flow
        const paymentRes = await api(`/api/checkout/session/${sessionId}/payment`, {
          method: 'POST'
        });

        if (!paymentRes.ok || !paymentRes.razorpayOrderId) {
          throw new Error('Could not initiate payment');
        }

        // If Razorpay script is loaded, open Razorpay modal
        if (window.Razorpay) {
          const rzpOptions = {
            key: paymentRes.keyId,
            amount: paymentRes.amount,
            currency: paymentRes.currency,
            name: 'SWAH.IN',
            description: 'Order Payment',
            order_id: paymentRes.razorpayOrderId,
            handler: async (response) => {
              try {
                const verifyRes = await api(`/api/checkout/session/${sessionId}/verify-payment`, {
                  method: 'POST',
                  body: JSON.stringify({
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature
                  })
                });

                if (verifyRes.ok) {
                  clearCart();
                  localStorage.setItem('swah_last_order', JSON.stringify({
                    orderId: verifyRes.orderId,
                    total: verifyRes.total,
                    paymentStatus: verifyRes.paymentStatus
                  }));
                  navigate('/order-success');
                } else {
                  setError('Payment verification failed. Please contact support.');
                }
              } catch (err) {
                setError(err.message || 'Payment verification failed');
              }
            },
            prefill: {
              name: formData.name,
              email: formData.email,
              contact: formData.phone
            },
            theme: { color: '#b6ff00' }
          };
          const rzp = new window.Razorpay(rzpOptions);
          rzp.on('payment.failed', async (failureResponse) => {
            setError('Payment failed. You have not been charged for this attempt. You can try again.');
            try {
              await api(`/api/checkout/session/${sessionId}/payment-failed`, {
                method: 'POST',
                body: JSON.stringify({
                  errorDescription: failureResponse?.error?.description || 'Payment failed'
                })
              });
            } catch (_) { /* reporting is best-effort */ }
          });
          rzp.open();
        } else {
          // Fallback if Razorpay SDK not loaded
          alert('Razorpay SDK not loaded. Please ensure you are online.');
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to process checkout. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (authLoading || cartLoading) {
    return <div className="loading">Loading checkout...</div>;
  }

  if (!user) return null;

  if (!cart.items || cart.items.length === 0) {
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

  const subtotal = cart.subtotalPaise / 100;
  const discount = cart.discountPaise / 100;
  const shipping = shippingQuote?.charge || 0;
  const total = Math.max(0, subtotal - discount + shipping);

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
            <input name="name" value={formData.name} onChange={handleInputChange} required />
          </label>

          <label>
            Email
            <input type="email" name="email" value={formData.email} onChange={handleInputChange} readOnly />
          </label>

          <label>
            Phone
            <input type="tel" name="phone" value={formData.phone} onChange={handleInputChange} required placeholder="Enter 10+ digit phone number" />
          </label>

          <label>
            Address
            <input name="address" value={formData.address} onChange={handleInputChange} required />
          </label>

          <label>
            City
            <input name="city" value={formData.city} onChange={handleInputChange} required />
          </label>

          <label>
            State
            <input name="state" value={formData.state} onChange={handleInputChange} required />
          </label>

          <label>
            PIN code
            <input name="pin" value={formData.pin} onChange={handlePinChange} required inputMode="numeric" maxLength="6" placeholder="6-digit PIN code" />
          </label>

          {shippingQuote && (
            <p className="muted" style={{ fontSize: '0.9rem', background: 'rgba(76, 175, 80, 0.1)', padding: '8px', borderRadius: '4px' }}>
              ✓ Shipping: {shippingQuote.label} ({money(shippingQuote.charge)})
            </p>
          )}

          <h3 style={{ marginTop: '24px' }}>Payment</h3>
          <label className="payment-choice" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <input type="radio" name="paymentMethod" value="COD" checked={formData.paymentMethod === 'COD'} onChange={handleInputChange} />
            Cash on delivery (pay when you receive)
          </label>
          <label className="payment-choice" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <input type="radio" name="paymentMethod" value="Razorpay" checked={formData.paymentMethod === 'Razorpay'} onChange={handleInputChange} />
            Online payment (Razorpay — UPI, Cards, NetBanking)
          </label>

          <button
            className="btn"
            type="submit"
            disabled={loading}
            style={{ opacity: loading ? 0.6 : 1, cursor: loading ? 'not-allowed' : 'pointer', width: '100%' }}
          >
            {loading ? 'Processing...' : (formData.paymentMethod === 'COD' ? 'Place order (COD)' : 'Proceed to pay')}
          </button>
        </form>

        <aside className="summary">
          <h3>Order summary</h3>
          {cart.items.map(item => {
            const p = products.find(prod => String(prod.id) === String(item.productId));
            return (
              <div key={item.itemId} style={{ marginBottom: '10px', paddingBottom: '10px', borderBottom: '1px solid rgba(255,255,255,.12)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                  <span>{p?.name || item.productId} × {item.quantity}</span>
                  <strong>{money((p?.price || 0) * item.quantity)}</strong>
                </div>
                {(item.size || item.color) && (
                  <small className="muted" style={{ fontSize: '0.8rem' }}>
                    {item.size && `Size: ${item.size}`}{item.size && item.color && ' · '}{item.color && `Color: ${item.color}`}
                  </small>
                )}
              </div>
            );
          })}

          <div style={{ marginTop: '15px', paddingTop: '15px', borderTop: '2px solid rgba(255,255,255,.12)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.95rem' }}>
              <span>Subtotal</span>
              <span>{money(subtotal)}</span>
            </div>
            {shippingQuote && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.95rem' }}>
                <span>Shipping</span>
                <span>{money(shippingQuote.charge)}</span>
              </div>
            )}
            {discount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.95rem', color: '#4CAF50' }}>
                <span>Discount</span>
                <span>-{money(discount)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,.12)', fontSize: '1.1rem', fontWeight: 'bold' }}>
              <span>Total</span>
              <span>{money(total)}</span>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}