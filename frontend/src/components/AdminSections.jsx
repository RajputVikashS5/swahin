import { useState, useEffect, useCallback } from 'react';
import { api, money, escapeHTML, toast, resolveAssetUrl } from '../utils/index';

const STATUS_COLORS = {
  New: '#2196F3',
  Confirmed: '#4CAF50',
  Processing: '#FF9800',
  Shipped: '#9C27B0',
  Delivered: '#2a9d8f',
  Cancelled: '#f44336',
  'Refund Requested': '#FF9800',
  Refunded: '#2a9d8f',
  Paid: '#4CAF50',
  Pending: '#FF9800',
  Failed: '#f44336'
};

function Badge({ text }) {
  const color = STATUS_COLORS[text] || '#888';
  return (
    <span style={{
      background: `${color}22`,
      color,
      padding: '3px 9px',
      borderRadius: '10px',
      fontSize: '0.72rem',
      fontWeight: 600,
      textTransform: 'uppercase',
      whiteSpace: 'nowrap'
    }}>
      {text || '—'}
    </span>
  );
}

const inputStyle = {
  padding: '9px 12px',
  borderRadius: '6px',
  border: '1px solid rgba(255,255,255,.2)',
  background: 'rgba(0,0,0,.35)',
  color: '#fff',
  fontFamily: 'inherit'
};

const cardStyle = {
  background: 'rgba(255,255,255,.03)',
  border: '1px solid rgba(255,255,255,.1)',
  borderRadius: '12px',
  padding: '20px',
  marginBottom: '20px'
};

// ── Orders Management Tab ──────────────────────────────────────────────────
export function AdminOrdersTab() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState({ q: '', status: '', paymentStatus: '', paymentMethod: '' });
  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusForm, setStatusForm] = useState({ status: '', note: '', trackingNumber: '', carrier: '' });
  const [saving, setSaving] = useState(false);

  const loadOrders = useCallback(async (p = 1, activeFilters = filters) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(p), limit: '25' });
      Object.entries(activeFilters).forEach(([k, v]) => { if (v) params.set(k, v); });
      const res = await api(`/api/admin/orders?${params}`);
      setOrders(res.orders || []);
      setPage(res.page || p);
      setPages(res.pages || 1);
      setTotal(res.total || 0);
    } catch (e) {
      toast(e.message || 'Could not load orders');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadOrders(1);
  }, []);

  const openOrder = async (row) => {
    setSelected(row);
    setStatusForm({
      status: row.status || 'New',
      note: '',
      trackingNumber: row.trackingNumber || '',
      carrier: row.carrier || ''
    });
    setDetailLoading(true);
    try {
      const detail = await api(`/api/admin/orders/${row.id}`);
      setSelected(detail);
      setStatusForm({
        status: detail.status || row.status || 'New',
        note: '',
        trackingNumber: detail.trackingNumber || '',
        carrier: detail.carrier || ''
      });
    } catch {
      /* fall back to summary row */
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveStatus = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await api(`/api/admin/orders/${selected.id}/status`, {
        method: 'PUT',
        body: JSON.stringify({
          status: statusForm.status,
          note: statusForm.note,
          trackingNumber: statusForm.trackingNumber,
          carrier: statusForm.carrier
        })
      });
      toast(`Order #${selected.id} updated to ${statusForm.status}`);
      setSelected(null);
      loadOrders(page);
    } catch (e) {
      try {
        await api(`/api/admin/orders/${selected.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: statusForm.status, note: statusForm.note })
        });
        toast(`Order #${selected.id} updated to ${statusForm.status}`);
        setSelected(null);
        loadOrders(page);
      } catch (err2) {
        toast(err2.message || e.message || 'Could not update order');
      }
    } finally {
      setSaving(false);
    }
  };

  const exportUrl = () => {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', filters.status);
    if (filters.paymentMethod) params.set('paymentMethod', filters.paymentMethod);
    return `/api/admin/orders/export?${params}`;
  };

  return (
    <div className="admin-tab">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0 }}>Order Management</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>{total} total order(s)</p>
        </div>
        <a className="btn ghost" href={exportUrl()} target="_blank" rel="noreferrer">⬇ Export CSV</a>
      </div>

      <div style={{ display: 'flex', gap: '10px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <input
          type="text"
          placeholder="Search order ID, name, email..."
          value={filters.q}
          onChange={e => setFilters({ ...filters, q: e.target.value })}
          style={{ ...inputStyle, flex: 1, minWidth: '200px' }}
        />
        <select value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })} style={inputStyle}>
          <option value="">All Status</option>
          {['New', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Refund Requested', 'Refunded'].map(s => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select value={filters.paymentStatus} onChange={e => setFilters({ ...filters, paymentStatus: e.target.value })} style={inputStyle}>
          <option value="">All Payments</option>
          {['Pending', 'Paid', 'Failed', 'Refunded'].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={filters.paymentMethod} onChange={e => setFilters({ ...filters, paymentMethod: e.target.value })} style={inputStyle}>
          <option value="">All Methods</option>
          <option value="COD">COD</option>
          <option value="Razorpay">Razorpay</option>
        </select>
        <button className="btn" onClick={() => loadOrders(1)}>Filter</button>
        <button className="btn ghost" onClick={() => {
          const cleared = { q: '', status: '', paymentStatus: '', paymentMethod: '' };
          setFilters(cleared);
          loadOrders(1, cleared);
        }}>Clear</button>
      </div>

      <div style={{ overflowX: 'auto' }}>
        {loading ? (
          <p className="muted" style={{ padding: '32px', textAlign: 'center' }}>Loading orders...</p>
        ) : orders.length === 0 ? (
          <p className="muted" style={{ padding: '32px', textAlign: 'center' }}>No orders found.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid rgba(255,255,255,.12)' }}>
                <th style={{ padding: '12px' }}>Order ID</th>
                <th style={{ padding: '12px' }}>Customer</th>
                <th style={{ padding: '12px' }}>Items</th>
                <th style={{ padding: '12px' }}>Total</th>
                <th style={{ padding: '12px' }}>Payment</th>
                <th style={{ padding: '12px' }}>Status</th>
                <th style={{ padding: '12px' }}>Date</th>
                <th style={{ padding: '12px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {orders.map(o => (
                <tr key={o.id} style={{ borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                  <td style={{ padding: '12px' }}><strong>#{o.id}</strong></td>
                  <td style={{ padding: '12px' }}>
                    <div>{escapeHTML(o.customerName || 'Guest')}</div>
                    <div className="muted" style={{ fontSize: '0.78rem' }}>{escapeHTML(o.customerEmail || '')}</div>
                  </td>
                  <td style={{ padding: '12px' }}>{o.itemCount || 0}</td>
                  <td style={{ padding: '12px' }}><strong>{money(o.total || 0)}</strong></td>
                  <td style={{ padding: '12px' }}>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.8rem' }}>{o.paymentMethod || '—'}</span>
                      <Badge text={o.paymentStatus} />
                    </div>
                  </td>
                  <td style={{ padding: '12px' }}><Badge text={o.status} /></td>
                  <td style={{ padding: '12px', fontSize: '0.82rem' }}>{o.createdAt ? new Date(o.createdAt).toLocaleDateString('en-IN') : '—'}</td>
                  <td style={{ padding: '12px' }}>
                    <button className="btn small" onClick={() => openOrder(o)}>Manage</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {pages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '16px' }}>
          <button className="btn small" disabled={page <= 1} onClick={() => loadOrders(page - 1)}>Previous</button>
          <span style={{ display: 'flex', alignItems: 'center', padding: '0 12px' }}>Page {page} of {pages}</span>
          <button className="btn small" disabled={page >= pages} onClick={() => loadOrders(page + 1)}>Next</button>
        </div>
      )}

      {selected && (
        <div className="modal-overlay" onClick={() => setSelected(null)}>
          <div className="modal" style={{ maxWidth: '780px', width: '92%', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <h2 style={{ margin: 0 }}>Order #{selected.id}</h2>
              <button className="btn ghost small" onClick={() => setSelected(null)}>Close</button>
            </div>

            {detailLoading ? (
              <p className="muted">Loading order details...</p>
            ) : (
              <div style={{ display: 'grid', gap: '16px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                  <div style={{ ...cardStyle, marginBottom: 0 }}>
                    <strong style={{ fontSize: '0.85rem', color: '#b6ff00' }}>Customer &amp; Shipping</strong>
                    <p style={{ margin: '8px 0 4px' }}>{escapeHTML(selected.customer?.name || selected.customerName || 'Guest')}</p>
                    <p className="muted" style={{ margin: '2px 0', fontSize: '0.85rem' }}>{escapeHTML(selected.customer?.email || selected.customerEmail || '')}</p>
                    {selected.customer?.phone && <p className="muted" style={{ margin: '2px 0', fontSize: '0.85rem' }}>📞 {escapeHTML(selected.customer.phone)}</p>}
                    {(selected.customer?.address || selected.customer?.city) && (
                      <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.82rem' }}>
                        {[selected.customer.address, selected.customer.city, selected.customer.state, selected.customer.pin].filter(Boolean).join(', ')}
                      </p>
                    )}
                  </div>
                  <div style={{ ...cardStyle, marginBottom: 0 }}>
                    <strong style={{ fontSize: '0.85rem', color: '#b6ff00' }}>Payment Summary</strong>
                    <p style={{ margin: '8px 0 4px' }}>Method: <strong>{selected.paymentMethod || '—'}</strong></p>
                    <p style={{ margin: '4px 0' }}>Payment: <Badge text={selected.paymentStatus} /></p>
                    <p style={{ margin: '4px 0' }}>Total: <strong>{money(selected.total || 0)}</strong></p>
                    <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.8rem' }}>Placed: {selected.createdAt ? new Date(selected.createdAt).toLocaleString('en-IN') : '—'}</p>
                  </div>
                </div>

                {Array.isArray(selected.items) && selected.items.length > 0 && (
                  <div style={{ ...cardStyle, marginBottom: 0 }}>
                    <strong style={{ fontSize: '0.85rem', color: '#b6ff00' }}>Items ({selected.items.length})</strong>
                    <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '8px' }}>
                      <tbody>
                        {selected.items.map((item, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                            <td style={{ padding: '8px 4px' }}>{escapeHTML(item.name)}{item.size ? ` (${item.size})` : ''}{item.color ? ` · ${item.color}` : ''}</td>
                            <td style={{ padding: '8px 4px', textAlign: 'center' }}>x{item.qty}</td>
                            <td style={{ padding: '8px 4px', textAlign: 'right' }}>{money((item.price || 0) * (item.qty || 1))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ ...cardStyle, marginBottom: 0 }}>
                  <strong style={{ fontSize: '0.85rem', color: '#b6ff00', display: 'block', marginBottom: '12px' }}>Update Status &amp; Tracking</strong>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '12px' }}>
                    <select value={statusForm.status} onChange={e => setStatusForm({ ...statusForm, status: e.target.value })} style={inputStyle}>
                      {['New', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Refund Requested', 'Refunded'].map(s => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <input
                      type="text" placeholder="Tracking Number"
                      value={statusForm.trackingNumber}
                      onChange={e => setStatusForm({ ...statusForm, trackingNumber: e.target.value })}
                      style={inputStyle}
                    />
                    <input
                      type="text" placeholder="Carrier (e.g. Delhivery)"
                      value={statusForm.carrier}
                      onChange={e => setStatusForm({ ...statusForm, carrier: e.target.value })}
                      style={inputStyle}
                    />
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Optional admin note / status update message..."
                    value={statusForm.note}
                    onChange={e => setStatusForm({ ...statusForm, note: e.target.value })}
                    style={{ ...inputStyle, width: '100%', marginBottom: '12px' }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                    <button className="btn ghost" onClick={() => setSelected(null)}>Cancel</button>
                    <button className="btn" disabled={saving} onClick={handleSaveStatus}>
                      {saving ? 'Updating...' : 'Save Order Update'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Users / Customers Management Tab ───────────────────────────────────────
export function AdminCustomersTab() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api('/api/admin/customers');
      setCustomers(res.customers || []);
    } catch (e) {
      toast(e.message || 'Could not load customers');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const toggleLock = async (c) => {
    const id = c._id || c.id;
    const nextLocked = !c.isLocked;
    try {
      await api(`/api/admin/users/${id}/suspend`, {
        method: 'PATCH',
        body: JSON.stringify({ isLocked: nextLocked })
      });
      toast(nextLocked ? 'User account locked' : 'User account unlocked');
      loadCustomers();
    } catch (e) {
      toast(e.message || 'Could not update user status');
    }
  };

  const filtered = customers.filter(c => {
    if (!q.trim()) return true;
    const ql = q.toLowerCase();
    return [c.name, c.email, c.phone, c.city, c.state].some(v => String(v || '').toLowerCase().includes(ql));
  });

  return (
    <div className="admin-tab">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0 }}>Customer Management</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>{customers.length} registered customer(s)</p>
        </div>
        <input
          type="text"
          placeholder="Search name, email, phone, city..."
          value={q}
          onChange={e => setQ(e.target.value)}
          style={{ ...inputStyle, minWidth: '240px' }}
        />
      </div>

      <div style={{ overflowX: 'auto' }}>
        {loading ? (
          <p className="muted" style={{ padding: '32px', textAlign: 'center' }}>Loading customers...</p>
        ) : filtered.length === 0 ? (
          <p className="muted" style={{ padding: '32px', textAlign: 'center' }}>No customers found.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid rgba(255,255,255,.12)' }}>
                <th style={{ padding: '12px' }}>Customer</th>
                <th style={{ padding: '12px' }}>Phone</th>
                <th style={{ padding: '12px' }}>Location</th>
                <th style={{ padding: '12px' }}>Joined</th>
                <th style={{ padding: '12px' }}>Status</th>
                <th style={{ padding: '12px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(c => (
                <tr key={c._id || c.id} style={{ borderBottom: '1px solid rgba(255,255,255,.06)' }}>
                  <td style={{ padding: '12px' }}>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      {c.avatar ? (
                        <img src={c.avatar} alt="" style={{ width: '34px', height: '34px', borderRadius: '50%', objectFit: 'cover' }} />
                      ) : (
                        <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: 'rgba(182,255,0,.18)', color: '#b6ff00', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: '0.8rem' }}>
                          {(c.name || c.email || '?')[0].toUpperCase()}
                        </div>
                      )}
                      <div>
                        <strong>{escapeHTML(c.name || 'Unnamed')}</strong>
                        <div className="muted" style={{ fontSize: '0.78rem' }}>{escapeHTML(c.email || '')}</div>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '12px' }}>{escapeHTML(c.phone || '—')}</td>
                  <td style={{ padding: '12px', fontSize: '0.85rem' }}>{[c.city, c.state].filter(Boolean).join(', ') || '—'}</td>
                  <td style={{ padding: '12px', fontSize: '0.82rem' }}>{c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN') : '—'}</td>
                  <td style={{ padding: '12px' }}>
                    <Badge text={c.isLocked ? 'Cancelled' : 'Confirmed'} />
                    <span className="muted" style={{ marginLeft: '6px', fontSize: '0.75rem' }}>{c.isLocked ? 'Locked' : 'Active'}</span>
                  </td>
                  <td style={{ padding: '12px' }}>
                    <button
                      className="btn small ghost"
                      onClick={() => toggleLock(c)}
                    >
                      {c.isLocked ? 'Unlock' : 'Lock'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── Storefront Appearance & ImageKit Tab ───────────────────────────────────
export function AdminAppearanceTab() {
  const [settings, setSettings] = useState({
    heroImage: '',
    backgroundImage: '',
    heroEyebrow: '',
    heroTitle: '',
    heroDescription: ''
  });
  const [ikStatus, setIkStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploadingField, setUploadingField] = useState('');
  const [saving, setSaving] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migrationResult, setMigrationResult] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, ikRes] = await Promise.all([
        api('/api/admin/settings').catch(() => ({ settings: {} })),
        api('/api/admin/imagekit/status').catch(() => null)
      ]);
      if (sRes?.settings) {
        setSettings(prev => ({
          ...prev,
          heroImage: sRes.settings.heroImage || '',
          backgroundImage: sRes.settings.backgroundImage || '',
          heroEyebrow: sRes.settings.heroEyebrow || '',
          heroTitle: sRes.settings.heroTitle || '',
          heroDescription: sRes.settings.heroDescription || ''
        }));
      }
      setIkStatus(ikRes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleUpload = async (field, file) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await fetch('/api/admin/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setSettings(prev => ({
        ...prev,
        [field]: data.url
      }));
      toast(`Uploaded to ${data.storage === 'imagekit' ? 'ImageKit' : 'local storage'}`);
    } catch (e) {
      toast(e.message || 'Upload failed');
    } finally {
      setUploadingField('');
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          heroImage: settings.heroImage || '',
          backgroundImage: settings.backgroundImage || '',
          heroEyebrow: settings.heroEyebrow || '',
          heroTitle: settings.heroTitle || '',
          heroDescription: settings.heroDescription || ''
        })
      });
      toast('Storefront appearance saved');
    } catch (e) {
      toast(e.message || 'Failed to save appearance');
    } finally {
      setSaving(false);
    }
  };

  const runImageKitMigration = async (dryRun) => {
    setMigrating(true);
    setMigrationResult(null);
    try {
      const res = await api('/api/admin/imagekit/migrate', {
        method: 'POST',
        body: JSON.stringify({ dryRun })
      });
      setMigrationResult(res);
      toast(dryRun ? 'Dry run complete' : `Migrated ${res.uploadedCount} image(s) to ImageKit`);
    } catch (e) {
      toast(e.message || 'Migration failed');
    } finally {
      setMigrating(false);
    }
  };

  if (loading) return <p className="muted" style={{ padding: '32px' }}>Loading storefront settings...</p>;

  return (
    <div className="admin-tab">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0 }}>Appearance, Hero Image &amp; ImageKit</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
            Customize your homepage hero image, site background image, and ImageKit cloud storage.
          </p>
        </div>
        <button className="btn" disabled={saving} onClick={handleSave}>
          {saving ? 'Saving...' : 'Save Appearance Settings'}
        </button>
      </div>

      {/* Hero Section Image */}
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0 }}>Hero Section Image</h3>
        <div style={{ display: 'grid', gap: '10px', marginBottom: '16px' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              placeholder="/assets/banners/hero-banner.jpg or uploaded URL"
              value={settings.heroImage || ''}
              onChange={e => setSettings({ ...settings, heroImage: e.target.value })}
              style={{ ...inputStyle, flex: 1, minWidth: '220px' }}
            />
            <label className="btn small ghost" style={{ cursor: 'pointer' }}>
              {uploadingField === 'heroImage' ? 'Uploading...' : 'Upload Image'}
              <input type="file" accept="image/*" hidden onChange={e => handleUpload('heroImage', e.target.files?.[0])} />
            </label>
            {settings.heroImage && (
              <button type="button" className="btn small ghost" onClick={() => setSettings({ ...settings, heroImage: '' })}>Clear</button>
            )}
          </div>
          {settings.heroImage && (
            <img
              src={resolveAssetUrl(settings.heroImage)}
              alt="Hero preview"
              style={{ width: '100%', maxHeight: '220px', objectFit: 'cover', borderRadius: '8px', border: '1px solid rgba(255,255,255,.1)' }}
            />
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          <input
            type="text" placeholder="Eyebrow (e.g. The new streetwear edit)"
            value={settings.heroEyebrow || ''}
            onChange={e => setSettings({ ...settings, heroEyebrow: e.target.value })}
            style={inputStyle}
          />
          <input
            type="text" placeholder="Headline (leave blank for default)"
            value={settings.heroTitle || ''}
            onChange={e => setSettings({ ...settings, heroTitle: e.target.value })}
            style={inputStyle}
          />
          <input
            type="text" placeholder="Subtext / description"
            value={settings.heroDescription || ''}
            onChange={e => setSettings({ ...settings, heroDescription: e.target.value })}
            style={inputStyle}
          />
        </div>
      </div>

      {/* Site Background Image */}
      <div style={cardStyle}>
        <h3 style={{ marginTop: 0 }}>Global Site Background Image</h3>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '12px' }}>
          <input
            type="text"
            placeholder="Background image URL (leave blank for pure black)"
            value={settings.backgroundImage || ''}
            onChange={e => setSettings({ ...settings, backgroundImage: e.target.value })}
            style={{ ...inputStyle, flex: 1, minWidth: '220px' }}
          />
          <label className="btn small ghost" style={{ cursor: 'pointer' }}>
            {uploadingField === 'backgroundImage' ? 'Uploading...' : 'Upload Background'}
            <input type="file" accept="image/*" hidden onChange={e => handleUpload('backgroundImage', e.target.files?.[0])} />
          </label>
          {settings.backgroundImage && (
            <button type="button" className="btn small ghost" onClick={() => setSettings({ ...settings, backgroundImage: '' })}>Clear</button>
          )}
        </div>
        {settings.backgroundImage && (
          <img
            src={resolveAssetUrl(settings.backgroundImage)}
            alt="Background preview"
            style={{ width: '100%', maxHeight: '180px', objectFit: 'cover', borderRadius: '8px', border: '1px solid rgba(255,255,255,.1)' }}
          />
        )}
      </div>

      {/* ImageKit Status & Migration */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
          <h3 style={{ margin: 0 }}>ImageKit Storage</h3>
          <span style={{
            padding: '4px 10px',
            borderRadius: '10px',
            fontSize: '0.75rem',
            fontWeight: 600,
            background: ikStatus?.configured ? 'rgba(76,175,80,.2)' : 'rgba(255,152,0,.2)',
            color: ikStatus?.configured ? '#4CAF50' : '#FF9800'
          }}>
            {ikStatus?.configured ? 'CONNECTED TO IMAGEKIT' : 'LOCAL FALLBACK ACTIVE'}
          </span>
        </div>

        {ikStatus?.configured ? (
          <div style={{ fontSize: '0.88rem', marginBottom: '14px' }}>
            <p style={{ margin: '4px 0' }}>Endpoint: <strong>{ikStatus.urlEndpoint}</strong></p>
            <p style={{ margin: '4px 0' }}>Base Folder: <strong>{ikStatus.baseFolder}</strong></p>
          </div>
        ) : (
          <div className="muted" style={{ fontSize: '0.85rem', marginBottom: '14px', lineHeight: 1.6 }}>
            <p style={{ margin: '0 0 6px' }}>
              Uploads currently save to <code>backend/uploads/</code>. Once you add your ImageKit credentials in <code>backend/.env</code>, all new uploads automatically go to ImageKit and you can migrate every existing product and website image below.
            </p>
            {ikStatus?.missingEnv?.length > 0 && (
              <p style={{ margin: '4px 0', color: '#FF9800' }}>• Missing env vars: <code>{ikStatus.missingEnv.join(', ')}</code></p>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button type="button" className="btn ghost small" disabled={migrating} onClick={() => runImageKitMigration(true)}>
            {migrating ? 'Working...' : 'Preview Migration (Dry Run)'}
          </button>
          <button
            type="button"
            className="btn small"
            disabled={migrating || !ikStatus?.configured}
            onClick={() => runImageKitMigration(false)}
          >
            {migrating ? 'Migrating...' : 'Migrate All Images to ImageKit'}
          </button>
        </div>

        {migrationResult && (
          <pre style={{
            marginTop: '14px', padding: '12px', borderRadius: '8px',
            background: 'rgba(0,0,0,.45)', fontSize: '0.78rem', overflowX: 'auto', color: '#b6ff00'
          }}>
            {JSON.stringify(migrationResult, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
