import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { money, resolveAssetUrl } from '../utils/index';

export function OrderSuccessPage() {
  const [order, setOrder] = useState(null);

  useEffect(() => {
    try {
      const orderData = JSON.parse(localStorage.getItem('swah_last_order') ?? '{}');
      setOrder(orderData && orderData.orderId ? orderData : null);
    } catch {
      /* ignore */
    }
  }, []);

  const handlePrint = () => window.print();

  return (
    <main className="wrap page-top">
      <div className="no-print">
        <span className="eyebrow">Success</span>
        <h1>ORDER PLACED</h1>
        <p className="muted" style={{ marginBottom: '18px' }}>
          Confirmation has been queued to your email and WhatsApp (when a phone number is provided).
        </p>
      </div>

      {order ? (
        <section className="invoice-card" aria-label="Order Invoice">
          <div className="invoice-head">
            <div>
              <h2 style={{ margin: 0, letterSpacing: '0.12em' }}>SWAH.IN</h2>
              <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>Tax Invoice / Order Receipt</p>
            </div>
            <div style={{ textAlign: 'right', fontSize: '0.85rem' }}>
              <div><strong>Invoice #:</strong> {order.invoiceNo || `INV-${order.orderId}`}</div>
              <div><strong>Order ID:</strong> #{order.orderId}</div>
              <div><strong>Date:</strong> {order.date ? new Date(order.date).toLocaleString('en-IN') : new Date().toLocaleDateString('en-IN')}</div>
            </div>
          </div>

          <div className="invoice-meta">
            <div>
              <strong style={{ fontSize: '0.82rem', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Billed &amp; Delivered To</strong>
              <p style={{ margin: '6px 0 2px', fontWeight: 600 }}>{order.customer?.name || 'Customer'}</p>
              {order.customer?.phone && <p style={{ margin: '2px 0', fontSize: '0.88rem' }}>Phone: {order.customer.phone}</p>}
              {order.customer?.email && <p style={{ margin: '2px 0', fontSize: '0.88rem' }}>Email: {order.customer.email}</p>}
              {(order.customer?.address || order.customer?.city) && (
                <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
                  {[order.customer.address, order.customer.city, order.customer.state, order.customer.pin].filter(Boolean).join(', ')}
                </p>
              )}
            </div>
            <div>
              <strong style={{ fontSize: '0.82rem', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Payment Details</strong>
              <p style={{ margin: '6px 0 2px', fontSize: '0.88rem' }}>Method: <strong>{order.paymentMethod || 'N/A'}</strong></p>
              <p style={{ margin: '2px 0', fontSize: '0.88rem' }}>Status: <strong>{order.paymentStatus || 'Pending'}</strong></p>
              {order.paymentId && <p style={{ margin: '2px 0', fontSize: '0.82rem' }}>Ref: {order.paymentId}</p>}
            </div>
          </div>

          {Array.isArray(order.items) && order.items.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table className="invoice-table">
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left' }}>Item</th>
                    <th style={{ textAlign: 'center' }}>Qty</th>
                    <th style={{ textAlign: 'right' }}>Unit Price</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item, idx) => (
                    <tr key={idx}>
                      <td>
                        <strong>{item.name}</strong>
                        {(item.size || item.color) && (
                          <div className="muted" style={{ fontSize: '0.78rem' }}>
                            {[item.size, item.color].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}>{item.qty}</td>
                      <td style={{ textAlign: 'right' }}>{money(item.price)}</td>
                      <td style={{ textAlign: 'right' }}>{money((item.price || 0) * (item.qty || 1))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="invoice-totals">
            <div><span>Subtotal</span><span>{money(order.subtotal || 0)}</span></div>
            {Number(order.discount) > 0 && (
              <div style={{ color: '#4CAF50' }}>
                <span>Discount{order.coupon ? ` (${order.coupon})` : ''}</span>
                <span>-{money(order.discount)}</span>
              </div>
            )}
            <div><span>Shipping</span><span>{money(order.shipping || 0)}</span></div>
            <div><span>GST ({order.gstRate || 7.5}%)</span><span>{money(order.gst || 0)}</span></div>
            <div className="invoice-grand">
              <span>Grand Total</span>
              <span>{money(order.total || 0)}</span>
            </div>
          </div>

          <p className="muted" style={{ marginTop: '18px', fontSize: '0.78rem', textAlign: 'center' }}>
            Thank you for shopping with SWAH.IN · Support: support@swah.in · +91 8218151644
          </p>
        </section>
      ) : (
        <div id="orderSuccessData" className="muted">Thanks for your order — we'll notify you via email and WhatsApp.</div>
      )}

      <div className="no-print" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '20px' }}>
        {order && (
          <button type="button" className="btn" onClick={handlePrint}>Print / Download Invoice (PDF)</button>
        )}
        <Link className="btn ghost" to="/profile">View orders</Link>
        <Link className="btn ghost" to="/products">Continue shopping</Link>
      </div>
    </main>
  );
}

export function RegisterPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Join us</span>
      <h1>CREATE ACCOUNT</h1>
      <p className="muted" style={{ marginBottom: '18px' }}>Sign in with Google to track orders, save addresses, and check out faster.</p>
      <a className="btn" href={`/api/auth/google?next=/profile&returnOrigin=${encodeURIComponent(window.location.origin)}`}>Sign in with Google</a>
    </main>
  );
}

export function ComplaintsPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Support</span>
      <h1>COMPLAINTS &amp; SUPPORT</h1>
      <section className="legal-copy" style={{ marginTop: '20px' }}>
        <p>We take every order issue seriously and aim to respond promptly during business hours.</p>
        <p><strong>Email:</strong> <a href="mailto:support@swah.in">support@swah.in</a></p>
        <p><strong>Phone (India):</strong> <a href="tel:+918218151644">+91 8218151644</a></p>
        <p><strong>Instagram:</strong> <a href="https://www.instagram.com/swah.inn" target="_blank" rel="noopener noreferrer">@swah.inn</a></p>
        <p>Please include your Order ID (e.g. <code>SW...</code>), registered email address, and photos if reporting a damaged or incorrect item.</p>
      </section>
    </main>
  );
}

export function HelpPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Help</span>
      <h1>HELP CENTRE</h1>
      <section className="legal-copy" style={{ marginTop: '20px' }}>
        <h3>Orders &amp; Tracking</h3>
        <p>Sign in with your Google account and open <Link to="/profile">your profile</Link> to view order history and live status updates. Order confirmations and tracking updates are sent by email and WhatsApp.</p>
        <h3>Payments</h3>
        <p>We support <strong>Cash on Delivery (COD)</strong> on eligible PIN codes and secure online payments via <strong>Razorpay</strong> (UPI, credit/debit cards, and NetBanking).</p>
        <h3>Need Assistance?</h3>
        <p>Call us at <a href="tel:+918218151644">+91 8218151644</a> or email <a href="mailto:support@swah.in">support@swah.in</a>.</p>
      </section>
    </main>
  );
}

export function AboutPage() {
  return <AboutSwahPage />;
}

export function AboutSwahPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Our story</span>
      <h1>ABOUT SWAH.IN</h1>
      <section className="legal-copy" style={{ marginTop: '20px' }}>
        <p><strong>SWAH.IN</strong> — Wear your identity. We curate bold streetwear, statement pendants, accessories, and everyday essentials designed for those who move differently.</p>
        <p>Every order ships across India with real-time status notifications via email and WhatsApp, transparent pricing in INR, and secure checkout powered by Razorpay and Cash on Delivery.</p>
        <p>Follow new drops on Instagram: <a href="https://www.instagram.com/swah.inn" target="_blank" rel="noopener noreferrer">@swah.inn</a></p>
        <Link className="btn" to="/products" style={{ marginTop: '12px' }}>Explore Collection</Link>
      </section>
    </main>
  );
}

export function TermsPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Legal</span>
      <h1>TERMS &amp; CONDITIONS</h1>
      <section className="legal-copy" style={{ marginTop: '20px' }}>
        <p>By browsing or placing an order on <strong>SWAH.IN</strong>, you agree to the following terms:</p>
        <h3>Pricing &amp; Availability</h3>
        <p>All prices are listed in Indian Rupees (INR). Product stock is reserved at checkout and confirmed once your COD or Razorpay payment order succeeds.</p>
        <h3>Account &amp; Security</h3>
        <p>Customer accounts use Google OAuth authentication. You are responsible for keeping your Google account secure and providing accurate delivery contact details.</p>
        <h3>Cancellations</h3>
        <p>Orders can be cancelled before dispatch via your profile or by contacting <a href="mailto:support@swah.in">support@swah.in</a>.</p>
      </section>
    </main>
  );
}

export function PrivacyPolicyPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Legal</span>
      <h1>PRIVACY POLICY</h1>
      <section className="legal-copy" style={{ marginTop: '20px' }}>
        <p>Your privacy matters to <strong>SWAH.IN</strong>. We collect only the information needed to run your account, process orders, and send order notifications.</p>
        <h3>Data We Collect</h3>
        <p>Google account basics (name, email, avatar) during sign-in, plus shipping details (phone number, address, city, state, PIN code) that you enter at checkout.</p>
        <h3>How We Use It</h3>
        <p>To fulfill orders, calculate shipping charges, prevent fraud, and send order/payment alerts via email (Brevo) and WhatsApp (Meta Cloud API). We never sell your personal data.</p>
        <h3>Payments</h3>
        <p>Online payments are processed directly by <strong>Razorpay</strong>. SWAH.IN does not store card numbers, CVVs, or UPI PINs.</p>
        <h3>Contact</h3>
        <p>For data or privacy requests, email <a href="mailto:support@swah.in">support@swah.in</a>.</p>
      </section>
    </main>
  );
}

export function ShippingPolicyPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Shipping &amp; Returns</span>
      <h1>SHIPPING &amp; RETURNS POLICY</h1>
      <section className="legal-copy" style={{ marginTop: '20px' }}>
        <h3>Shipping Across India</h3>
        <p>Shipping charges, COD eligibility, and estimated delivery timelines are calculated automatically at checkout based on your 6-digit PIN code.</p>
        <h3>Order Tracking</h3>
        <p>Once dispatched, tracking details (carrier &amp; tracking number) are emailed and messaged via WhatsApp, and remain visible in your <Link to="/profile">account profile</Link>.</p>
        <h3>Returns &amp; Refunds</h3>
        <p>If you receive a damaged, defective, or wrong item, reach out within 7 days of delivery with your Order ID and photos at <a href="mailto:support@swah.in">support@swah.in</a> or <a href="tel:+918218151644">+91 8218151644</a>. Approved refunds for prepaid Razorpay orders are returned to the original payment method.</p>
      </section>
    </main>
  );
}

export function AccessoriesPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Accessories</span>
      <h1>ACCESSORIES</h1>
      <p className="muted" style={{ marginBottom: '16px' }}>Browse our full range of streetwear accessories.</p>
      <Link className="btn" to="/products?category=Accessories">Shop accessories</Link>
    </main>
  );
}

export function LighterCasesPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Lighter Cases</span>
      <h1>LIGHTER CASES</h1>
      <p className="muted" style={{ marginBottom: '16px' }}>Browse our lighter cases collection.</p>
      <Link className="btn" to="/products?type=Lighter%20Cases">Shop lighter cases</Link>
    </main>
  );
}

export function CategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/categories');
        const data = res.ok ? await res.json() : { categories: [] };
        if (data.categories && data.categories.length > 0) {
          if (!cancelled) setCategories(data.categories);
          return;
        }
        // Fallback: derive real categories from active products (never demo data)
        const pRes = await fetch('/api/products');
        const products = pRes.ok ? await pRes.json() : [];
        const map = new Map();
        for (const p of products) {
          const name = String(p.category || '').trim();
          if (!name) continue;
          const existing = map.get(name.toLowerCase());
          if (existing) {
            existing.productCount += 1;
          } else {
            map.set(name.toLowerCase(), {
              _id: name,
              name,
              slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
              productCount: 1,
              image: (Array.isArray(p.images) ? p.images.find(Boolean) : '') || ''
            });
          }
        }
        if (!cancelled) setCategories([...map.values()]);
      } catch {
        if (!cancelled) setCategories([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <main className="wrap page-top">
      <span className="eyebrow">Collections</span>
      <h1>CATEGORIES</h1>
      {loading ? (
        <p className="muted" style={{ padding: '24px 0' }}>Loading categories...</p>
      ) : categories.length === 0 ? (
        <div style={{ padding: '32px 0' }}>
          <p className="muted" style={{ marginBottom: '16px' }}>No categories have been added yet.</p>
          <Link className="btn" to="/products">View all products</Link>
        </div>
      ) : (
        <div className="level-grid" style={{ marginTop: '20px' }}>
          {categories.map((c) => {
            const img = resolveAssetUrl(c.image);
            return (
              <Link
                key={c._id || c.slug}
                className="level-card"
                to={`/products?category=${encodeURIComponent(c.name)}`}
              >
                {img ? (
                  <img loading="lazy" src={img} alt={c.name} />
                ) : (
                  <div style={{ width: '100%', height: '300px', background: 'linear-gradient(135deg,#18181b,#09090b)' }} />
                )}
                <div className="level-copy">
                  <h2>{c.name}</h2>
                  <span>{c.productCount || 0} {c.productCount === 1 ? 'product' : 'products'} →</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}

export function CategoryPage() {
  return <CategoriesPage />;
}

export function SubcategoriesPage() {
  return <CategoriesPage />;
}
