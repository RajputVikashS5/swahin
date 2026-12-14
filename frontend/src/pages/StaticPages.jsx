import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, money } from '../utils/index';

export function OrderSuccessPage() {
  const [order, setOrder] = useState(null);

  useEffect(() => {
    try {
      const orderData = JSON.parse(localStorage.getItem('swah_last_order') ?? '{}');
      setOrder(orderData);
    } catch (e) {
      /* ignore */
    }
  }, []);

  return (
    <main className="wrap page-top">
      <span className="eyebrow">Success</span>
      <h1>ORDER PLACED</h1>
      {order?.orderId ? (
        <div style={{ marginTop: '20px' }}>
          <div style={{ background: 'rgba(76, 175, 80, 0.1)', border: '1px solid #4CAF50', padding: '20px', borderRadius: '8px', marginBottom: '20px' }}>
            <p style={{ margin: '0 0 8px', fontSize: '1.1rem' }}>Order <strong>#{order.orderId}</strong> confirmed!</p>
            <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
              We've sent a confirmation email. You'll receive updates as your order progresses.
            </p>
          </div>
          <p className="muted" style={{ marginBottom: '20px' }}>
            Payment: {order.paymentStatus || 'Pending'} · Total: {money(order.total || 0)}
          </p>
        </div>
      ) : (
        <div id="orderSuccessData" className="muted">Thanks for your order — we'll email you the confirmation.</div>
      )}
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <Link className="btn" to="/profile">View orders</Link>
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
      <a className="btn" href="/api/auth/google?next=profile">Sign in with Google</a>
    </main>
  );
}

export function ComplaintsPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Support</span>
      <h1>COMPLAINTS</h1>
      <p className="muted">We're here to help. Contact us at support@swah.in or write to us via Instagram.</p>
    </main>
  );
}

export function HelpPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Help</span>
      <h1>HELP CENTRE</h1>
      <p className="muted">Find answers about orders, shipping, returns and more.</p>
    </main>
  );
}

export function AboutPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">SWAH.IN</span>
      <h1>ABOUT SWAH.IN</h1>
      <section className="form-card">
        <p>SWAH.IN is a considered edit of streetwear, accessories and everyday essentials. Wear your identity.</p>
        <a className="btn" href="/">Back to home</a>
      </section>
    </main>
  );
}

export function AboutSwahPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Our story</span>
      <h1>THE SWAH.IN STORY</h1>
      <p className="muted">Built for those who move differently.</p>
    </main>
  );
}

export function TermsPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Legal</span>
      <h1>TERMS &amp; CONDITIONS</h1>
      <p className="muted">By using SWAH.IN, you agree to our terms of service.</p>
    </main>
  );
}

export function PrivacyPolicyPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Legal</span>
      <h1>PRIVACY POLICY</h1>
      <p className="muted">We respect your privacy. Read our data protection policy here.</p>
    </main>
  );
}

export function ShippingPolicyPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Shipping</span>
      <h1>SHIPPING POLICY</h1>
      <p className="muted">Delivery timelines and shipping costs are calculated at checkout.</p>
    </main>
  );
}

export function AccessoriesPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Accessories</span>
      <h1>ACCESSORIES</h1>
      <p className="muted">Browse our full range of accessories.</p>
      <a className="btn" href="/products">Shop accessories</a>
    </main>
  );
}

export function LighterCasesPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Lighter Cases</span>
      <h1>LIGHTER CASES</h1>
      <p className="muted">Browse our lighter cases collection.</p>
      <a className="btn" href="/products">Shop lighter cases</a>
    </main>
  );
}

export function CategoriesPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Collections</span>
      <h1>CATEGORIES</h1>
      <a className="btn" href="/products">View all products</a>
    </main>
  );
}

export function CategoryPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Collection</span>
      <h1>CATEGORY</h1>
    </main>
  );
}

export function SubcategoriesPage() {
  return (
    <main className="wrap page-top">
      <span className="eyebrow">Subcategories</span>
      <h1>SUBCATEGORIES</h1>
    </main>
  );
}

export function AdminPage() {
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [inventoryAlerts, setInventoryAlerts] = useState({ out: [], low: [], threshold: 5 });
  const [settings, setSettings] = useState({});
  const [activeTab, setActiveTab] = useState('orders');
  const [loading, setLoading] = useState(true);
  const [orderDetail, setOrderDetail] = useState(null);
  const [statusUpdate, setStatusUpdate] = useState({ status: '', note: '', trackingNumber: '', carrier: '', estimatedDelivery: '' });
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api('/api/auth/me')
      .then((d) => {
        setUser(d.user);
        if (d.user?.isAdmin) {
          loadAllData();
        }
      })
      .catch(() => {});
  }, []);

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [ordersRes, customersRes, adminDataRes, inventoryRes] = await Promise.all([
        api('/api/admin/orders/pending'),
        api('/api/admin/customers'),
        api('/api/admin/data'),
        api('/api/admin/inventory-alerts')
      ]);

      if (ordersRes.orders) setOrders(ordersRes.orders);
      if (customersRes.customers) setCustomers(customersRes.customers);
      if (adminDataRes.products) setProducts(adminDataRes.products);
      if (adminDataRes.settings) setSettings(adminDataRes.settings);
      if (adminDataRes.coupons) setCoupons(adminDataRes.coupons);
      if (inventoryRes.out || inventoryRes.low) setInventoryAlerts(inventoryRes);
    } catch (e) {
      console.error('Failed to load admin data:', e);
    } finally {
      setLoading(false);
    }
  };

  const viewOrder = (order) => {
    setOrderDetail(order);
  };

  const closeOrderDetail = () => {
    setOrderDetail(null);
    setStatusUpdate({ status: '', note: '', trackingNumber: '', carrier: '', estimatedDelivery: '' });
  };

  const handleStatusChange = async () => {
    if (!orderDetail || !statusUpdate.status) return;
    setSaving(true);
    try {
      await api(`/api/admin/orders/${orderDetail.id}/status`, {
        method: 'PUT',
        body: JSON.stringify(statusUpdate)
      });
      closeOrderDetail();
      loadAllData(); // Refresh
    } catch (e) {
      alert(e.message || 'Failed to update status');
    } finally {
      setSaving(false);
    }
  };

  const sendInventoryAlert = async () => {
    try {
      await api('/api/admin/inventory-alerts/send', { method: 'POST' });
      alert('Inventory alert sent to admin email');
    } catch (e) {
      alert('Failed to send inventory alert: ' + (e.message || 'Unknown error'));
    }
  };

  if (!user?.isAdmin) {
    return (
      <main className="wrap page-top">
        <span className="eyebrow">Restricted access</span>
        <h1>ADMIN LOGIN</h1>
        <a className="btn" href="/api/auth/google?next=admin">Sign in with Google (Admin)</a>
      </main>
    );
  }

  if (loading) return <div className="loading">Loading admin panel...</div>;

  const statusColors = {
    'New': '#2196F3',
    'Confirmed': '#4CAF50',
    'Processing': '#FF9800',
    'Shipped': '#9C27B0',
    'Delivered': '#2a9d8f',
    'Cancelled': '#f44336',
    'Refund Requested': '#FF9800',
    'Refunded': '#2a9d8f'
  };

  return (
    <main className="admin-panel">
      <header style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '20px 0',
        borderBottom: '1px solid rgba(255,255,255,.12)',
        marginBottom: '24px'
      }}>
        <div>
          <span className="eyebrow">ADMIN PANEL</span>
          <h1 style={{ margin: '4px 0 0' }}>SWAH.IN Dashboard</h1>
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <span className="muted">Welcome, {user.name}</span>
          <button className="btn ghost" onClick={() => api('/api/auth/logout', { method: 'POST' }).then(() => window.location.href = '/')}>Logout</button>
        </div>
      </header>

      {/* Inventory Alert Banner */}
      {(inventoryAlerts.out?.length > 0 || inventoryAlerts.low?.length > 0) && (
        <div style={{
          background: 'rgba(244, 67, 54, 0.1)',
          border: '1px solid #f44336',
          padding: '16px',
          borderRadius: '8px',
          marginBottom: '24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div>
            <strong>⚠️ Inventory Alert:</strong>
            {inventoryAlerts.out?.length || 0} out of stock, {inventoryAlerts.low?.length || 0} low stock products
          </div>
          <button className="btn" onClick={sendInventoryAlert} style={{ background: '#f44336' }}>
            Send Alert Email
          </button>
        </div>
      )}

      {/* Tab Navigation */}
      <nav style={{
        display: 'flex',
        gap: '8px',
        marginBottom: '24px',
        borderBottom: '1px solid rgba(255,255,255,.12)',
        paddingBottom: '12px'
      }}>
        {[
          { key: 'orders', label: 'Orders', count: orders.length },
          { key: 'customers', label: 'Customers', count: customers.length },
          { key: 'products', label: 'Products', count: products.length },
          { key: 'inventory', label: 'Inventory', count: (inventoryAlerts.out?.length || 0) + (inventoryAlerts.low?.length || 0) },
          { key: 'coupons', label: 'Coupons', count: coupons.length }
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: '10px 20px',
              border: 'none',
              background: activeTab === tab.key ? 'rgba(255,255,255,.1)' : 'transparent',
              color: activeTab === tab.key ? '#fff' : 'rgba(255,255,255,.7)',
              borderRadius: '6px',
              cursor: 'pointer',
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            {tab.label}
            {tab.count > 0 && (
              <span style={{
                background: activeTab === tab.key ? '#fff' : 'rgba(255,255,255,.3)',
                color: activeTab === tab.key ? '#000' : '#fff',
                padding: '2px 8px',
                borderRadius: '12px',
                fontSize: '0.75rem'
              }}>
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* Tab Content */}
      {activeTab === 'orders' && (
        <div className="admin-tab">
          <h2 style={{ marginBottom: '16px' }}>Order Management</h2>
          {orders.length === 0 ? (
            <p className="muted">No pending orders</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '2px solid rgba(255,255,255,.12)' }}>
                    <th style={{ padding: '12px' }}>Order ID</th>
                    <th style={{ padding: '12px' }}>Customer</th>
                    <th style={{ padding: '12px' }}>Date</th>
                    <th style={{ padding: '12px' }}>Total</th>
                    <th style={{ padding: '12px' }}>Payment</th>
                    <th style={{ padding: '12px' }}>Status</th>
                    <th style={{ padding: '12px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map(order => (
                    <tr key={order.id} style={{ borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                      <td style={{ padding: '12px' }}><strong>{order.id}</strong></td>
                      <td style={{ padding: '12px' }}>
                        {order.customer?.name} ({order.customer?.email})
                      </td>
                      <td style={{ padding: '12px' }}>
                        {new Date(order.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td style={{ padding: '12px' }}><strong>{money(order.total)}</strong></td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          background: order.paymentStatus === 'Paid' ? 'rgba(76, 175, 80, 0.2)' : 'rgba(255, 152, 0, 0.2)',
                          color: order.paymentStatus === 'Paid' ? '#4CAF50' : '#FF9800',
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '0.75rem',
                          fontWeight: 600
                        }}>
                          {order.paymentMethod} - {order.paymentStatus}
                        </span>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          background: statusColors[order.status] || '#666',
                          color: '#fff',
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          textTransform: 'uppercase'
                        }}>
                          {order.status}
                        </span>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <button
                          className="btn small"
                          onClick={() => viewOrder(order)}
                          style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'customers' && (
        <div className="admin-tab">
          <h2 style={{ marginBottom: '16px' }}>Customer Management</h2>
          {customers.length === 0 ? (
            <p className="muted">No customers found</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '2px solid rgba(255,255,255,.12)' }}>
                    <th style={{ padding: '12px' }}>Name</th>
                    <th style={{ padding: '12px' }}>Email</th>
                    <th style={{ padding: '12px' }}>Phone</th>
                    <th style={{ padding: '12px' }}>City/State</th>
                    <th style={{ padding: '12px' }}>Orders</th>
                    <th style={{ padding: '12px' }}>Joined</th>
                    <th style={{ padding: '12px' }}>Admin</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map(customer => (
                    <tr key={customer.id} style={{ borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                      <td style={{ padding: '12px' }}>{customer.name}</td>
                      <td style={{ padding: '12px' }}>{customer.email}</td>
                      <td style={{ padding: '12px' }}>{customer.phone || '-'}</td>
                      <td style={{ padding: '12px' }}>
                        {customer.city}, {customer.state}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{ color: '#2196F3' }}>{customer.orderCount || 0} orders</span>
                      </td>
                      <td style={{ padding: '12px' }}>
                        {new Date(customer.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td style={{ padding: '12px' }}>
                        {customer.isAdmin ? (
                          <span style={{ color: '#FF9800', fontWeight: 600 }}>✓ Admin</span>
                        ) : (
                          <span className="muted">No</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'products' && (
        <div className="admin-tab">
          <h2 style={{ marginBottom: '16px' }}>Product Management</h2>
          <p className="muted" style={{ marginBottom: '16px' }}>
            Product editing is done via the catalog API. View current products below.
          </p>
          {products.length === 0 ? (
            <p className="muted">No products found</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '2px solid rgba(255,255,255,.12)' }}>
                    <th style={{ padding: '12px' }}>ID</th>
                    <th style={{ padding: '12px' }}>Name</th>
                    <th style={{ padding: '12px' }}>Category</th>
                    <th style={{ padding: '12px' }}>Price</th>
                    <th style={{ padding: '12px' }}>Stock</th>
                    <th style={{ padding: '12px' }}>Status</th>
                    <th style={{ padding: '12px' }}>Sales</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map(product => (
                    <tr key={product.id} style={{ borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                      <td style={{ padding: '12px' }}>{product.id}</td>
                      <td style={{ padding: '12px' }}>{product.name}</td>
                      <td style={{ padding: '12px' }}>{product.category} / {product.subcategory || '-'}</td>
                      <td style={{ padding: '12px' }}>{money(product.price)}</td>
                      <td style={{ padding: '12px' }}>
                        {product.stockQuantity !== undefined && product.stockQuantity !== null ? (
                          <span style={{ color: product.stockQuantity <= 0 ? '#f44336' : product.stockQuantity < 5 ? '#FF9800' : '#4CAF50' }}>
                            {product.stockQuantity} units
                          </span>
                        ) : (
                          <span className="muted">Unlimited</span>
                        )}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          background: product.stockStatus === 'Out of stock' ? 'rgba(244, 67, 54, 0.2)' :
                                    product.stockStatus === 'Low stock' ? 'rgba(255, 152, 0, 0.2)' : 'rgba(76, 175, 80, 0.2)',
                          color: product.stockStatus === 'Out of stock' ? '#f44336' :
                                 product.stockStatus === 'Low stock' ? '#FF9800' : '#4CAF50',
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '0.75rem'
                        }}>
                          {product.stockStatus || 'In stock'}
                        </span>
                      </td>
                      <td style={{ padding: '12px' }}>{product.salesCount || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'inventory' && (
        <div className="admin-tab">
          <h2 style={{ marginBottom: '16px' }}>Inventory Alerts</h2>
          <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="muted">Threshold:</span>
              <input
                type="number"
                min="1"
                max="100"
                value={inventoryAlerts.threshold}
                onChange={(e) => setInventoryAlerts(prev => ({ ...prev, threshold: parseInt(e.target.value) || 5 }))}
                style={{ width: '80px', padding: '8px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
              />
              <button className="btn small" onClick={() => loadAllData()}>Refresh</button>
              <button className="btn small" onClick={sendInventoryAlert} style={{ background: '#f44336' }}>Send Alert Email</button>
            </label>
          </div>

          {(inventoryAlerts.out?.length === 0 && inventoryAlerts.low?.length === 0) ? (
            <p className="muted">All products have sufficient stock (threshold: {inventoryAlerts.threshold})</p>
          ) : (
            <>
              {inventoryAlerts.out?.length > 0 && (
                <div style={{ marginBottom: '24px' }}>
                  <h3 style={{ color: '#f44336', marginBottom: '12px' }}>Out of Stock ({inventoryAlerts.out.length})</h3>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid rgba(255,255,255,.12)' }}>
                          <th style={{ padding: '12px', textAlign: 'left' }}>Product</th>
                          <th style={{ padding: '12px', textAlign: 'center' }}>Stock</th>
                          <th style={{ padding: '12px', textAlign: 'left' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {inventoryAlerts.out.map(product => (
                          <tr key={product.id} style={{ borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                            <td style={{ padding: '12px' }}>{product.name}</td>
                            <td style={{ padding: '12px', textAlign: 'center', color: '#f44336', fontWeight: 600 }}>0</td>
                            <td style={{ padding: '12px' }}><span style={{ color: '#f44336', fontWeight: 600 }}>Out of stock</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {inventoryAlerts.low?.length > 0 && (
                <div>
                  <h3 style={{ color: '#FF9800', marginBottom: '12px' }}>Low Stock ({inventoryAlerts.low.length})</h3>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid rgba(255,255,255,.12)' }}>
                          <th style={{ padding: '12px', textAlign: 'left' }}>Product</th>
                          <th style={{ padding: '12px', textAlign: 'center' }}>Stock</th>
                          <th style={{ padding: '12px', textAlign: 'left' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {inventoryAlerts.low.map(product => (
                          <tr key={product.id} style={{ borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                            <td style={{ padding: '12px' }}>{product.name}</td>
                            <td style={{ padding: '12px', textAlign: 'center', color: '#FF9800', fontWeight: 600 }}>{product.stockQuantity}</td>
                            <td style={{ padding: '12px' }}><span style={{ color: '#FF9800', fontWeight: 600 }}>Low stock</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'coupons' && (
        <div className="admin-tab">
          <h2 style={{ marginBottom: '16px' }}>Coupon Management</h2>
          {coupons.length === 0 ? (
            <p className="muted">No coupons configured</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '2px solid rgba(255,255,255,.12)' }}>
                    <th style={{ padding: '12px' }}>Code</th>
                    <th style={{ padding: '12px' }}>Type</th>
                    <th style={{ padding: '12px' }}>Value</th>
                    <th style={{ padding: '12px' }}>Min Order</th>
                    <th style={{ padding: '12px' }}>Active</th>
                  </tr>
                </thead>
                <tbody>
                  {coupons.map(coupon => (
                    <tr key={coupon.code} style={{ borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                      <td style={{ padding: '12px' }}><strong>{coupon.code}</strong></td>
                      <td style={{ padding: '12px' }}>{coupon.type === 'percent' ? 'Percentage' : 'Fixed'}</td>
                      <td style={{ padding: '12px' }}>
                        {coupon.type === 'percent' ? coupon.value + '%' : money(coupon.value)}
                      </td>
                      <td style={{ padding: '12px' }}>{money(coupon.minOrder || 0)}</td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          background: coupon.active ? 'rgba(76, 175, 80, 0.2)' : 'rgba(244, 67, 54, 0.2)',
                          color: coupon.active ? '#4CAF50' : '#f44336',
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '0.75rem'
                        }}>
                          {coupon.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Order Detail Modal */}
      {orderDetail && (
        <div className="modal-overlay" onClick={closeOrderDetail}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', paddingBottom: '16px', borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <h2 style={{ margin: 0 }}>Order #{orderDetail.id}</h2>
              <button className="btn ghost" onClick={closeOrderDetail}>Close</button>
            </div>

            <div style={{ marginBottom: '24px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <p className="muted" style={{ margin: '0 0 4px', fontSize: '0.85rem' }}>Customer</p>
                  <p><strong>{orderDetail.customer?.name}</strong></p>
                  <p className="muted" style={{ fontSize: '0.9rem' }}>{orderDetail.customer?.email}</p>
                  <p className="muted" style={{ fontSize: '0.9rem' }}>{orderDetail.customer?.phone}</p>
                </div>
                <div>
                  <p className="muted" style={{ margin: '0 0 4px', fontSize: '0.85rem' }}>Address</p>
                  <p className="muted" style={{ fontSize: '0.9rem' }}>
                    {orderDetail.customer?.address}<br/>
                    {orderDetail.customer?.city}, {orderDetail.customer?.state} {orderDetail.customer?.pin}
                  </p>
                </div>
                <div>
                  <p className="muted" style={{ margin: '0 0 4px', fontSize: '0.85rem' }}>Order Date</p>
                  <p>{new Date(orderDetail.createdAt).toLocaleString('en-IN')}</p>
                </div>
                <div>
                  <p className="muted" style={{ margin: '0 0 4px', fontSize: '0.85rem' }}>Payment</p>
                  <p>{orderDetail.paymentMethod} · {orderDetail.paymentStatus}</p>
                </div>
              </div>

              <div style={{ background: 'rgba(255,255,255,.05)', padding: '16px', borderRadius: '8px' }}>
                <h4 style={{ margin: '0 0 12px' }}>Items</h4>
                {orderDetail.items?.map(item => (
                  <div key={item.key} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                    <span>{item.name} × {item.qty}</span>
                    <strong>{money(item.price * item.qty)}</strong>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '12px', fontWeight: 600, fontSize: '1.1rem' }}>
                  <span>Total</span>
                  <span>{money(orderDetail.total)}</span>
                </div>
              </div>
            </div>

            {/* Status Update */}
            <div style={{ background: 'rgba(255,255,255,.05)', padding: '20px', borderRadius: '8px' }}>
              <h3 style={{ margin: '0 0 16px' }}>Update Order Status</h3>

              <div style={{ display: 'grid', gap: '16px', marginBottom: '16px' }}>
                <label>
                  <span className="muted" style={{ display: 'block', marginBottom: '4px', fontSize: '0.85rem' }}>New Status</span>
                  <select
                    value={statusUpdate.status}
                    onChange={(e) => setStatusUpdate(prev => ({ ...prev, status: e.target.value }))}
                    style={{ width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
                  >
                    <option value="">Select status</option>
                    {['New', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Refund Requested', 'Refunded'].map(s => (
                      <option key={s} value={s} style={{ background: '#1a1a1a' }}>{s}</option>
                    ))}
                  </select>
                </label>

                <label>
                  <span className="muted" style={{ display: 'block', marginBottom: '4px', fontSize: '0.85rem' }}>Note (optional)</span>
                  <textarea
                    value={statusUpdate.note}
                    onChange={(e) => setStatusUpdate(prev => ({ ...prev, note: e.target.value }))}
                    rows="3"
                    style={{ width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
                  />
                </label>

                {statusUpdate.status === 'Shipped' && (
                  <>
                    <label>
                      <span className="muted" style={{ display: 'block', marginBottom: '4px', fontSize: '0.85rem' }}>Tracking Number</span>
                      <input
                        value={statusUpdate.trackingNumber}
                        onChange={(e) => setStatusUpdate(prev => ({ ...prev, trackingNumber: e.target.value }))}
                        placeholder="Enter tracking number"
                        style={{ width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
                      />
                    </label>

                    <label>
                      <span className="muted" style={{ display: 'block', marginBottom: '4px', fontSize: '0.85rem' }}>Carrier</span>
                      <input
                        value={statusUpdate.carrier}
                        onChange={(e) => setStatusUpdate(prev => ({ ...prev, carrier: e.target.value }))}
                        placeholder="e.g., BlueDart, Delhivery, India Post"
                        style={{ width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
                      />
                    </label>

                    <label>
                      <span className="muted" style={{ display: 'block', marginBottom: '4px', fontSize: '0.85rem' }}>Estimated Delivery</span>
                      <input
                        type="date"
                        value={statusUpdate.estimatedDelivery}
                        onChange={(e) => setStatusUpdate(prev => ({ ...prev, estimatedDelivery: e.target.value }))}
                        style={{ width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
                      />
                    </label>
                  </>
                )}

                {statusUpdate.status === 'Cancelled' && (
                  <label>
                    <span className="muted" style={{ display: 'block', marginBottom: '4px', fontSize: '0.85rem' }}>Cancellation Reason</span>
                    <textarea
                      value={statusUpdate.note}
                      onChange={(e) => setStatusUpdate(prev => ({ ...prev, note: e.target.value }))}
                      rows="3"
                      placeholder="Reason for cancellation..."
                      style={{ width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
                    />
                  </label>
                )}
              </div>

              <button
                className="btn"
                onClick={handleStatusChange}
                disabled={saving || !statusUpdate.status}
                style={{ opacity: saving || !statusUpdate.status ? 0.6 : 1 }}
              >
                {saving ? 'Saving...' : 'Update Status'}
              </button>
            </div>

            {/* Status History */}
            {orderDetail.statusHistory?.length > 0 && (
              <div style={{ marginTop: '20px' }}>
                <h3 style={{ marginBottom: '12px' }}>Status History</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {orderDetail.statusHistory.slice().reverse().map((h, i) => (
                    <div key={i} style={{
                      padding: '12px',
                      background: 'rgba(255,255,255,.05)',
                      borderRadius: '8px',
                      borderLeft: `4px solid ${statusColors[h.status] || '#666'}`
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{
                          background: statusColors[h.status] || '#666',
                          color: '#fff',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          textTransform: 'uppercase'
                        }}>
                          {h.status}
                        </span>
                        <small className="muted">
                          {new Date(h.timestamp).toLocaleString('en-IN')} by {h.updatedBy || 'system'}
                        </small>
                      </div>
                      {h.note && <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>{h.note}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
