import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { money, api } from '../utils/index';

export default function ProfilePage() {
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    pin: ''
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const load = async () => {
      try {
        const d = await api('/api/auth/me');
        setUser(d.user);
        if (d.user) {
          const od = await api('/api/user/orders');
          setOrders(od.orders || []);
        }
      } catch (e) {
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleLogout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      localStorage.removeItem('swah_cart');
      setUser(null);
      navigate('/login');
    } catch (e) {
      console.error('Logout error:', e);
    }
  };

  const startEditing = () => {
    setFormData({
      name: user.name || '',
      phone: user.phone || '',
      address: user.address || '',
      city: user.city || '',
      state: user.state || '',
      pin: user.pin || ''
    });
    setEditing(true);
    setError('');
    setSuccess('');
  };

  const cancelEditing = () => {
    setEditing(false);
    setError('');
    setSuccess('');
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSaveProfile = async () => {
    setError('');
    setSuccess('');

    // Validate
    if (!formData.name.trim()) {
      setError('Name is required');
      return;
    }
    if (formData.pin && !/^\d{6}$/.test(formData.pin)) {
      setError('PIN must be a 6-digit number');
      return;
    }

    try {
      const result = await api('/api/user/profile', {
        method: 'PUT',
        body: JSON.stringify(formData)
      });

      if (result.ok) {
        setUser(result.user);
        setSuccess('Profile updated successfully');
        setEditing(false);
      }
    } catch (e) {
      setError(e.message || 'Failed to update profile');
    }
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm('Are you absolutely sure you want to delete your account? This action cannot be undone. All your order history will be anonymized.')) {
      return;
    }

    if (!window.confirm('This will permanently delete your account. Please type "DELETE" to confirm.')) {
      return;
    }

    const confirmText = window.prompt('Type "DELETE" to confirm account deletion:');
    if (confirmText !== 'DELETE') {
      alert('Deletion cancelled - confirmation text did not match');
      return;
    }

    setDeleting(true);
    setDeleteError('');
    try {
      await api('/api/user/account', { method: 'DELETE' });
      localStorage.removeItem('swah_cart');
      localStorage.removeItem('swah_remember_me');
      setUser(null);
      navigate('/login');
    } catch (e) {
      setDeleteError(e.message || 'Failed to delete account');
      setDeleting(false);
    }
  };

  if (loading) return <div className="loading">Loading profile…</div>;

  if (!user) {
    return (
      <main className="wrap">
        <section className="page-top">
          <span className="eyebrow">Your account</span>
          <h1>PROFILE.</h1>
        </section>
        <p className="muted">You are browsing as a guest.</p>
        <a className="btn" href={`/api/auth/google?next=/profile&returnOrigin=${encodeURIComponent(window.location.origin)}`}>Sign in with Google</a>
        <p className="muted" style={{ marginTop: '14px' }}>
          <Link to="/">Continue shopping →</Link>
        </p>
      </main>
    );
  }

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
    <main className="wrap">
      <section className="page-top">
        <span className="eyebrow">Your account</span>
        <h1>PROFILE.</h1>
      </section>

      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '18px' }}>
        {user.avatar && (
          <img src={user.avatar} alt="" style={{ width: '56px', height: '56px', borderRadius: '50%', objectFit: 'cover' }} />
        )}
        <div>
          <h2 style={{ margin: 0, fontSize: '1.5rem' }}>{user.name || 'Account'}</h2>
          <p className="muted" style={{ margin: '4px 0 0' }}>{user.email || ''}</p>
        </div>
      </div>
      <p className="muted">Signed in with Google · Account <strong>{user.googleId || ''}</strong></p>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '18px' }}>
        <Link className="btn" to="/cart">View bag</Link>
        {user.isAdmin && <Link className="btn ghost" to="/admin">Admin panel</Link>}
        {!editing && <button className="btn ghost" onClick={startEditing}>Edit Profile</button>}
        <button className="btn ghost" onClick={handleLogout}>Log out</button>
      </div>

      {/* Profile Editing Form */}
      {editing && (
        <div style={{
          marginTop: '24px',
          padding: '24px',
          border: '1px solid rgba(255,255,255,.12)',
          borderRadius: '15px',
          background: '#101010'
        }}>
          <h3 style={{ margin: '0 0 16px' }}>Edit Profile</h3>

          {error && (
            <div style={{
              background: 'rgba(244, 67, 54, 0.1)',
              border: '1px solid #f44336',
              color: '#f44336',
              padding: '12px',
              borderRadius: '6px',
              marginBottom: '16px',
              fontSize: '0.9rem'
            }}>
              {error}
            </div>
          )}

          {success && (
            <div style={{
              background: 'rgba(76, 175, 80, 0.1)',
              border: '1px solid #4CAF50',
              color: '#4CAF50',
              padding: '12px',
              borderRadius: '6px',
              marginBottom: '16px',
              fontSize: '0.9rem'
            }}>
              {success}
            </div>
          )}

          <div style={{ display: 'grid', gap: '16px', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span className="muted" style={{ fontSize: '0.85rem' }}>Full Name *</span>
              <input
                name="name"
                value={formData.name}
                onChange={handleInputChange}
                required
                style={{ padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span className="muted" style={{ fontSize: '0.85rem' }}>Phone</span>
              <input
                name="phone"
                type="tel"
                value={formData.phone}
                onChange={handleInputChange}
                pattern="[0-9+ -]{10,15}"
                style={{ padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', gridColumn: '1 / -1' }}>
              <span className="muted" style={{ fontSize: '0.85rem' }}>Address</span>
              <input
                name="address"
                value={formData.address}
                onChange={handleInputChange}
                style={{ padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span className="muted" style={{ fontSize: '0.85rem' }}>City</span>
              <input
                name="city"
                value={formData.city}
                onChange={handleInputChange}
                style={{ padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span className="muted" style={{ fontSize: '0.85rem' }}>State</span>
              <input
                name="state"
                value={formData.state}
                onChange={handleInputChange}
                style={{ padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span className="muted" style={{ fontSize: '0.85rem' }}>PIN Code</span>
              <input
                name="pin"
                value={formData.pin}
                onChange={handleInputChange}
                inputMode="numeric"
                maxLength="6"
                pattern="[0-9]{6}"
                style={{ padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
              />
            </label>
          </div>

          <div style={{ display: 'flex', gap: '12px', marginTop: '24px', flexWrap: 'wrap' }}>
            <button className="btn" onClick={handleSaveProfile} disabled={!formData.name.trim()}>
              Save Changes
            </button>
            <button className="btn ghost" onClick={cancelEditing}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Profile Display (when not editing) */}
      {!editing && (
        <div style={{ marginTop: '24px', padding: '24px', border: '1px solid rgba(255,255,255,.12)', borderRadius: '15px', background: '#101010' }}>
          <h3 style={{ margin: '0 0 16px' }}>Contact Information</h3>
          <div style={{ display: 'grid', gap: '12px', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))' }}>
            <div>
              <p className="muted" style={{ margin: '0 0 4px', fontSize: '0.85rem' }}>Name</p>
              <p>{user.name || '—'}</p>
            </div>
            <div>
              <p className="muted" style={{ margin: '0 0 4px', fontSize: '0.85rem' }}>Email</p>
              <p>{user.email || '—'}</p>
            </div>
            <div>
              <p className="muted" style={{ margin: '0 0 4px', fontSize: '0.85rem' }}>Phone</p>
              <p>{user.phone || '—'}</p>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <p className="muted" style={{ margin: '0 0 4px', fontSize: '0.85rem' }}>Address</p>
              <p>
                {user.address || '—'}<br/>
                {user.city || '—'}, {user.state || '—'} {user.pin || '—'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Account Deletion */}
      <div style={{ marginTop: '24px', padding: '24px', border: '1px solid rgba(244, 67, 54, 0.3)', borderRadius: '15px', background: 'rgba(244, 67, 54, 0.05)' }}>
        <h3 style={{ margin: '0 0 8px', color: '#f44336' }}>Delete Account</h3>
        <p className="muted" style={{ marginBottom: '16px', fontSize: '0.9rem' }}>
          Permanently delete your account and anonymize your order history. This cannot be undone.
          Accounts with pending orders cannot be deleted.
        </p>
        <button
          className="btn"
          onClick={handleDeleteAccount}
          disabled={deleting}
          style={{ background: '#f44336', opacity: deleting ? 0.6 : 1 }}
        >
          {deleting ? 'Deleting...' : 'Delete Account'}
        </button>
        {deleteError && (
          <p style={{ color: '#f44336', marginTop: '12px', fontSize: '0.9rem' }}>{deleteError}</p>
        )}
      </div>

      {/* Orders Section */}
      {orders.length > 0 && (
        <div id="ordersSection" style={{ marginTop: '34px' }}>
          <h2 style={{ fontSize: '1.6rem' }}>YOUR ORDERS.</h2>
          <div id="ordersList">
            {orders.map((o) => (
              <div key={o.id} style={{ margin: '14px 0', padding: '18px', border: '1px solid rgba(255,255,255,.12)', borderRadius: '15px', background: '#101010' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                  <div>
                    <span className="eyebrow">ORDER</span>
                    <strong>{o.id}</strong><br />
                    <small className="muted">{new Date(o.createdAt).toLocaleString('en-IN')}</small>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong>{money(o.total)}</strong><br />
                    <span className="muted" style={{ fontSize: '.8rem' }}>
                      {o.paymentMethod || 'COD'} · {o.paymentStatus || 'Pending'}
                    </span>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
                  <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>
                    {(o.items || []).map((x) => `${x.name || x.id} × ${x.qty || 1}`).join(' · ')}
                  </p>
                  <span style={{
                    background: statusColors[o.status] || '#666',
                    color: '#fff',
                    padding: '4px 10px',
                    borderRadius: '12px',
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    textTransform: 'uppercase'
                  }}>
                    {o.status || 'New'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {orders.length === 0 && !editing && (
        <div style={{ marginTop: '34px', textAlign: 'center', padding: '40px 20px' }}>
          <p className="muted" style={{ marginBottom: '16px' }}>No orders yet.</p>
          <Link className="btn" to="/products">Start shopping</Link>
        </div>
      )}
    </main>
  );
}
