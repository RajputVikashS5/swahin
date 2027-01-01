import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, money, escapeHTML, toast, resolveAssetUrl } from '../utils/index';
import { AdminOrdersTab, AdminCustomersTab, AdminAppearanceTab } from '../components/AdminSections.jsx';
import { AdminCategoriesTab } from '../components/AdminCategoriesTab.jsx';

const ALL_PERMISSIONS = [
  'admin.read', 'admin.manage', 'roles.read', 'roles.manage',
  'products.read', 'products.create', 'products.update', 'products.archive', 'products.publish', 'products.import', 'products.export',
  'categories.manage',
  'inventory.read', 'inventory.adjust', 'inventory.export',
  'orders.read', 'orders.manage', 'orders.export',
  'customers.read', 'customers.manage',
  'reports.read',
  'analytics.read', 'analytics.sales', 'analytics.financial', 'analytics.products', 'analytics.inventory', 'analytics.customers', 'analytics.marketing', 'analytics.tax', 'analytics.export',
  'expenses.read', 'expenses.create', 'expenses.update', 'expenses.approve',
  'settings.manage', 'notifications.manage',
  'audit.read'
];

// Reusable Components
function DataTable({ columns, data, keyField = 'id', onRowClick, emptyMessage = 'No data' }) {
  if (!data?.length) {
    return <p className="muted" style={{ textAlign: 'center', padding: '40px' }}>{emptyMessage}</p>;
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '2px solid rgba(255,255,255,.12)' }}>
            {columns.map(col => (
              <th key={col.key} style={{ padding: '12px', width: col.width }}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map(row => (
            <tr
              key={row[keyField]}
              style={{
                borderBottom: '1px solid rgba(255,255,255,.06)',
                cursor: onRowClick ? 'pointer' : 'default'
              }}
              onClick={() => onRowClick?.(row)}
            >
              {columns.map(col => (
                <td key={col.key} style={{ padding: '12px' }}>
                  {col.render ? col.render(row[col.key], row) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Modal({ isOpen, onClose, title, children, size = 'md' }) {
  if (!isOpen) return null;
  const sizes = { sm: '400px', md: '600px', lg: '900px', xl: '1200px' };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: sizes[size], width: '90%' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', paddingBottom: '16px', borderBottom: '1px solid rgba(255,255,255,.12)' }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="btn ghost" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function FormField({ label, type = 'text', value, onChange, required, options, rows, placeholder }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '16px' }}>
      <span className="muted" style={{ fontSize: '0.85rem' }}>{label}{required && <span style={{ color: '#f44336' }}> *</span>}</span>
      {options ? (
        <select value={value} onChange={onChange} style={{ width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}>
          <option value="">Select...</option>
          {options.map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      ) : type === 'textarea' ? (
        <textarea value={value} onChange={onChange} rows={rows || 3} style={{ width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff', fontFamily: 'inherit' }} placeholder={placeholder} />
      ) : (
        <input type={type} value={value} onChange={onChange} placeholder={placeholder} style={{ width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }} />
      )}
    </label>
  );
}

function StatusBadge({ status }) {
  const colors = {
    active: '#4CAF50',
    draft: '#FF9800',
    archived: '#9E9E9E',
    quarantined: '#f44336',
    'New': '#2196F3',
    'Confirmed': '#4CAF50',
    'Processing': '#FF9800',
    'Shipped': '#9C27B0',
    'Delivered': '#2a9d8f',
    'Cancelled': '#f44336',
    'Refund Requested': '#FF9800',
    'Refunded': '#2a9d8f',
    published: '#4CAF50',
    pending: '#FF9800',
    flagged: '#FF9800',
    hidden: '#9E9E9E',
    rejected: '#f44336',
    deleted: '#f44336'
  };
  const color = colors[status] || '#666';
  return (
    <span style={{
      background: `${color}20`,
      color,
      padding: '4px 10px',
      borderRadius: '12px',
      fontSize: '0.75rem',
      fontWeight: 600,
      textTransform: 'uppercase'
    }}>
      {status}
    </span>
  );
}

function ConfirmDialog({ isOpen, onClose, title, message, onConfirm, confirmText = 'Confirm', variant = 'danger' }) {
  if (!isOpen) return null;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: '400px' }} onClick={e => e.stopPropagation()}>
        <h2 style={{ margin: '0 0 12px' }}>{title}</h2>
        <p className="muted" style={{ marginBottom: '24px' }}>{message}</p>
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" onClick={onConfirm} style={{ background: variant === 'danger' ? '#f44336' : '#b6ff00', color: variant === 'danger' ? '#fff' : '#000' }}>
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  // Dashboard metrics
  const [metrics, setMetrics] = useState({});

  // Products
  const [products, setProducts] = useState([]);
  const [productPage, setProductPage] = useState(1);
  const [productFilters, setProductFilters] = useState({ status: '', category: '', q: '' });
  const [productTotal, setProductTotal] = useState(0);
  const [productModal, setProductModal] = useState({ open: false, mode: 'create', data: null });
  const [productForm, setProductForm] = useState({});
  const [confirmProduct, setConfirmProduct] = useState({ open: false, id: null, action: '' });

  // Quarantined products
  const [quarantinedProducts, setQuarantinedProducts] = useState([]);
  const [quarantineModal, setQuarantineModal] = useState({ open: false, product: null });

  // Categories
  const [categories, setCategories] = useState([]);

  // Inventory
  const [inventory, setInventory] = useState([]);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [inventoryFilters, setInventoryFilters] = useState({ status: '', category: '', q: '', threshold: 5 });
  const [restockModal, setRestockModal] = useState({ open: false, product: null, sku: '', mode: 'add', quantity: '10' });

  // Admin Users & Roles
  const [admins, setAdmins] = useState([]);
  const [roles, setRoles] = useState([]);
  const [roleModal, setRoleModal] = useState({ open: false, mode: 'create', data: null });

  // Audit logs
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditPage, setAuditPage] = useState(1);

  // Reviews
  const [reviews, setReviews] = useState([]);
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewFilters, setReviewFilters] = useState({ status: '', q: '' });
  const [reviewModal, setReviewModal] = useState({ open: false, data: { productId: '', rating: 5, title: '', content: '', reviewerName: '', image: '' } });
  const [homeSettings, setHomeSettings] = useState({});

  // Loading states
  const [saving, setSaving] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);

  // Initial load
  useEffect(() => {
    api('/api/auth/me')
      .then(d => {
        setUser(d.user);
        if (d.user?.isAdmin) {
          loadDashboard();
          api('/api/admin/categories').then(res => setCategories(res.categories || [])).catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  // Load tab data on demand whenever switching admin tabs
  useEffect(() => {
    if (activeTab === 'reviews') {
      loadReviews(1);
      loadHomeSettings();
    } else if (activeTab === 'products') {
      loadProducts(1);
    } else if (activeTab === 'quarantined') {
      loadQuarantined();
    } else if (activeTab === 'inventory') {
      loadInventory(1);
    } else if (activeTab === 'admins') {
      loadAdmins();
      loadRoles();
    } else if (activeTab === 'roles') {
      loadRoles();
    } else if (activeTab === 'audit') {
      loadAuditLogs(1);
    }
  }, [activeTab]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [metricsRes, productsRes, inventoryRes, adminsRes, rolesRes] = await Promise.all([
        api('/api/admin/metrics').catch(() => ({})),
        api('/api/admin/products?page=1&limit=100').catch(() => ({ products: [] })),
        api('/api/admin/inventory-alerts?threshold=5').catch(() => ({})),
        api('/api/admin/users').catch(() => ({ admins: [] })),
        api('/api/admin/roles').catch(() => ({ roles: [] }))
      ]);

      if (metricsRes) setMetrics(metricsRes);
      if (productsRes.products) {
        setProducts(productsRes.products);
        setProductTotal(productsRes.total || productsRes.products.length);
      }
      if (inventoryRes.out || inventoryRes.low) {
        setInventory([...(inventoryRes.out || []), ...(inventoryRes.low || [])]);
      }
      if (adminsRes.admins) setAdmins(adminsRes.admins);
      if (rolesRes.roles) setRoles(rolesRes.roles);
    } catch (e) {
      console.error('Dashboard load error:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadProducts = useCallback(async (page = 1) => {
    try {
      const params = new URLSearchParams({ page, limit: 200 });
      Object.entries(productFilters).forEach(([k, v]) => v && params.set(k, v));
      const res = await api(`/api/admin/products?${params}`);
      if (res.products) {
        setProducts(res.products);
        setProductTotal(res.total);
        setProductPage(res.page);
      }
    } catch (e) {
      console.error('Load products error:', e);
    }
  }, [productFilters]);

  const loadQuarantined = useCallback(async () => {
    try {
      const res = await api('/api/admin/products?status=quarantined&limit=100');
      setQuarantinedProducts(res.products || []);
    } catch (e) {
      console.error('Load quarantined error:', e);
    }
  }, []);

  const loadReviews = useCallback(async (page = 1) => {
    try {
      const params = new URLSearchParams({ page, limit: 25 });
      Object.entries(reviewFilters).forEach(([k, v]) => v && params.set(k, v));
      const res = await api(`/api/admin/reviews?${params}`);
      setReviews(res.reviews || []);
      setReviewPage(res.page || page);
    } catch (e) {
      console.error('Load reviews error:', e);
    }
  }, [reviewFilters]);

  const loadHomeSettings = useCallback(async () => {
    try {
      const res = await api('/api/admin/settings');
      if (res.settings) setHomeSettings(res.settings);
    } catch (e) {
      console.error('Load settings error:', e);
    }
  }, []);

  const loadInventory = useCallback(async (page = 1) => {
    try {
      const res = await api(`/api/admin/inventory-alerts?threshold=5&page=${page}`);
      setInventory([...(res.out || []), ...(res.low || [])]);
    } catch (e) {
      console.error('Load inventory error:', e);
    }
  }, []);

  const loadAdmins = useCallback(async () => {
    try {
      const res = await api('/api/admin/users');
      if (res.admins) setAdmins(res.admins);
    } catch (e) {
      console.error('Load admins error:', e);
    }
  }, []);

  const loadRoles = useCallback(async () => {
    try {
      const res = await api('/api/admin/roles');
      if (res.roles) setRoles(res.roles);
    } catch (e) {
      console.error('Load roles error:', e);
    }
  }, []);

  const loadAuditLogs = useCallback(async (page = 1) => {
    try {
      const res = await api(`/api/admin/audit-logs?page=${page}&limit=50`);
      if (res.logs) setAuditLogs(res.logs);
    } catch (e) {
      console.error('Load audit logs error:', e);
    }
  }, []);

  // Product CRUD
  const openProductModal = (mode, product = null) => {
    const initialData = product ? {
      name: product.name || '',
      slug: product.slug || '',
      description: product.description || '',
      category: product.category || '',
      subcategory: product.subcategory || '',
      productType: product.productType || '',
      gender: product.gender || 'Unisex',
      price: product.price || 0,
      originalPrice: product.originalPrice || 0,
      costPrice: product.costPrice || '',
      stockQuantity: product.stockQuantity ?? 0,
      status: product.status || 'active',
      isFeatured: product.isFeatured || false,
      badges: Array.isArray(product.badges) ? [...product.badges] : [],
      tags: (product.tags || []).join(', '),
      images: (product.images || []).join('\n'),
      primaryImage: product.primaryImage || '',
      seoTitle: product.seoTitle || '',
      seoDescription: product.seoDescription || '',
      variants: product.variants || []
    } : {
      name: '', slug: '', description: '', category: '', subcategory: '',
      productType: '', gender: 'Unisex', price: 0, originalPrice: 0, costPrice: '',
      stockQuantity: 10,
      status: 'active', isFeatured: false, badges: [], tags: '', images: '', primaryImage: '',
      seoTitle: '', seoDescription: '', variants: []
    };

    setProductModal({ open: true, mode, data: product });
    setProductForm(initialData);
  };

  const handleProductSubmit = async () => {
    setSaving(true);
    try {
      const parsedTags = Array.isArray(productForm.tags)
        ? productForm.tags
        : String(productForm.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
      const parsedImages = Array.isArray(productForm.images)
        ? productForm.images
        : String(productForm.images || '').split('\n').map((u) => u.trim()).filter(Boolean);
      const parsedStock = Math.max(0, Math.floor(Number(productForm.stockQuantity) || 0));
      const formData = {
        ...productForm,
        stockQuantity: parsedStock,
        badges: Array.isArray(productForm.badges) ? productForm.badges : [],
        tags: parsedTags,
        images: parsedImages,
        variants: productForm.variants || []
      };
      if (productModal.mode === 'create') {
        await api('/api/admin/products', { method: 'POST', body: JSON.stringify(formData) });
        toast('Product created');
      } else {
        await api(`/api/admin/products/${productModal.data.id}`, { method: 'PATCH', body: JSON.stringify(formData) });
        toast('Product updated');
      }
      setProductModal({ open: false, mode: 'create', data: null });
      loadProducts(productPage);
    } catch (e) {
      toast(e.message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handleProductAction = async (id, action) => {
    try {
      const endpoints = {
        archive: 'archive',
        restore: 'restore',
        publish: 'publish',
        unpublish: 'unpublish',
        duplicate: 'duplicate'
      };
      await api(`/api/admin/products/${id}/${endpoints[action]}`, { method: 'POST' });
      toast(`Product ${action}d`);
      loadProducts(productPage);
      if (action === 'archive' || action === 'restore') loadQuarantined();
    } catch (e) {
      toast(e.message || `Failed to ${action} product`);
    }
  };

  // Quarantine actions
  const handleApproveQuarantine = async (product) => {
    try {
      await api(`/api/admin/products/${product.id}/publish`, { method: 'POST' });
      toast('Product approved and published');
      loadQuarantined();
      loadProducts(productPage);
    } catch (e) {
      toast(e.message || 'Failed to approve product');
    }
  };

  // Admin User actions
  const handleAssignRole = async (userId, roleSlug) => {
    if (!roleSlug) return;
    try {
      await api(`/api/admin/users/${userId}/role`, { method: 'PATCH', body: JSON.stringify({ roleSlug }) });
      toast('Role assigned');
      loadAdmins();
    } catch (e) {
      toast(e.message || 'Failed to assign role');
    }
  };

  const handleInviteAdmin = async (e) => {
    e.preventDefault();
    const form = e.target;
    const email = form.email.value.trim();
    const roleSlug = form.roleSlug.value;
    if (!email || !email.includes('@')) {
      toast('Enter a valid email address');
      return;
    }
    try {
      await api('/api/admin/users', { method: 'POST', body: JSON.stringify({ email, roleSlug }) });
      toast(`Role assigned to ${email}`);
      form.reset();
      loadAdmins();
    } catch (err) {
      toast(err.message || 'Failed to invite/assign admin');
    }
  };

  const handleSuspendAdmin = async (userId, isLocked) => {
    try {
      await api(`/api/admin/users/${userId}/suspend`, { method: 'PATCH', body: JSON.stringify({ isLocked }) });
      toast(isLocked ? 'Admin suspended' : 'Admin activated');
      loadAdmins();
    } catch (e) {
      toast(e.message || 'Failed to update status');
    }
  };

  // Role management
  const openRoleModal = (mode, role = null) => {
    setRoleModal({ open: true, mode, data: role });
  };

  const handleRoleSubmit = async () => {
    setSaving(true);
    try {
      const { data } = roleModal;
      if (roleModal.mode === 'create') {
        await api('/api/admin/roles', { method: 'POST', body: JSON.stringify({ name: data.name, description: data.description, permissions: data.permissions || [] }) });
        toast('Role created');
      } else {
        await api(`/api/admin/roles/${data._id}`, { method: 'PATCH', body: JSON.stringify({ permissions: data.permissions || [], description: data.description }) });
        toast('Role updated');
      }
      setRoleModal({ open: false, mode: 'create', data: null });
      loadRoles();
    } catch (e) {
      toast(e.message || 'Failed to save role');
    } finally {
      setSaving(false);
    }
  };

  // Inventory actions — open sleek Restock dialog instead of native prompt()
  const openRestockModal = (product) => {
    const firstSku = product?.variants?.[0]?.sku || '';
    setRestockModal({ open: true, product, sku: firstSku, mode: 'add', quantity: '10' });
  };

  const handleRestockSubmit = async () => {
    const product = restockModal.product;
    if (!product) return;
    const qty = parseInt(restockModal.quantity, 10);
    if (isNaN(qty) || (restockModal.mode === 'add' ? qty <= 0 : qty < 0)) {
      toast(restockModal.mode === 'add' ? 'Enter a positive quantity to add' : 'Enter a valid stock quantity (0 or more)');
      return;
    }
    setSaving(true);
    try {
      const res = await api(`/api/admin/products/${product.id}/restock`, {
        method: 'POST',
        body: JSON.stringify({ quantity: qty, mode: restockModal.mode, sku: restockModal.sku })
      });
      toast(`Stock updated to ${res.product?.stockQuantity ?? qty}`);
      setRestockModal({ open: false, product: null, sku: '', mode: 'add', quantity: '10' });
      await Promise.all([loadInventory(inventoryPage), loadProducts(productPage)]);
    } catch (e) {
      toast(e.message || 'Restock failed');
    } finally {
      setSaving(false);
    }
  };

  // Reviews & feedback actions
  const handleReviewModerate = async (review, status) => {
    try {
      await api(`/api/admin/reviews/${review.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      toast(`Review ${status}`);
      loadReviews(reviewPage);
    } catch (e) {
      toast(e.message || 'Failed to update review');
    }
  };

  const handleReviewReply = async (review) => {
    const text = prompt(`Reply to ${(review.customerName || 'customer')} on "${(review.productName || 'product').slice(0, 40)}":`);
    if (text === null) return;
    try {
      await api(`/api/admin/reviews/${review.id}`, { method: 'PATCH', body: JSON.stringify({ adminResponse: text }) });
      toast('Reply saved — shown to the customer on the product page');
      loadReviews(reviewPage);
    } catch (e) {
      toast(e.message || 'Failed to save reply');
    }
  };

  const handleReviewDelete = async (review) => {
    if (!confirm(`Delete this review by ${review.customerName || 'unknown customer'}? It will be removed from the store and ratings.`)) return;
    try {
      await api(`/api/admin/reviews/${review.id}`, { method: 'DELETE' });
      toast('Review deleted');
      loadReviews(reviewPage);
    } catch (e) {
      toast(e.message || 'Failed to delete review');
    }
  };

  const handleToggleHomeReviews = async (checked) => {
    try {
      await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ showHomeReviews: checked }) });
      setHomeSettings(s => ({ ...s, showHomeReviews: checked }));
      toast(checked ? 'Homepage reviews section enabled' : 'Homepage reviews section hidden');
    } catch (e) {
      toast(e.message || 'Failed to save settings');
    }
  };

  const handleReviewSubmit = async () => {
    const { data } = reviewModal;
    if (!data.productId) { toast('Choose a product'); return; }
    if (!data.content?.trim() && !data.title?.trim()) { toast('Add a title or feedback text'); return; }
    setSaving(true);
    try {
      await api('/api/admin/reviews', { method: 'POST', body: JSON.stringify(data) });
      toast('Review published');
      setReviewModal({ open: false, data: { productId: '', rating: 5, title: '', content: '', reviewerName: '', image: '' } });
      loadReviews(1);
    } catch (e) {
      toast(e.message || 'Failed to create review');
    } finally {
      setSaving(false);
    }
  };

  // Tabs
  const tabs = [
    { key: 'dashboard', label: 'Dashboard', icon: '📊' },
    { key: 'orders', label: 'Orders', icon: '🧾' },
    { key: 'customers', label: 'Customers', icon: '🧑' },
    { key: 'products', label: 'Products', icon: '📦' },
    { key: 'appearance', label: 'Hero & ImageKit', icon: '🖼️' },
    { key: 'quarantined', label: 'Quarantined', icon: '🔒' },
    { key: 'inventory', label: 'Inventory', icon: '📋' },
    { key: 'categories', label: 'Categories', icon: '📁' },
    { key: 'reviews', label: 'Reviews', icon: '⭐' },
    { key: 'admins', label: 'Admins', icon: '👥' },
    { key: 'roles', label: 'Roles', icon: '🔐' },
    { key: 'audit', label: 'Audit Log', icon: '📜' }
  ];

  if (!user?.isAdmin) {
    return (
      <main className="wrap page-top" style={{ textAlign: 'center', padding: '60px 20px' }}>
        <span className="eyebrow">Restricted access</span>
        <h1>ADMIN LOGIN REQUIRED</h1>
        <p className="muted" style={{ margin: '16px 0 24px' }}>Sign in with an authorized Google account to access the admin panel.</p>
        <a className="btn" href={`/api/auth/google?next=/admin&returnOrigin=${encodeURIComponent(window.location.origin)}`}>Sign in with Google (Admin)</a>
      </main>
    );
  }

  if (loading) return <div className="loading">Loading admin panel...</div>;

  const handleLogout = () => api('/api/auth/logout', { method: 'POST' }).then(() => { window.location.href = '/'; });

  return (
    <div className="admin-shell">
      <div
        className={`admin-sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />
      <aside className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Admin navigation">
        <div className="admin-sidebar-brand">
          <span className="eyebrow" style={{ color: '#b6ff00' }}>SWAH.IN</span>
          <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', marginTop: '4px' }}>Admin Panel</div>
          <div className="muted" style={{ fontSize: '0.78rem', marginTop: '2px' }}>{user.email}</div>
        </div>
        <nav className="admin-sidebar-nav">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`admin-nav-btn ${activeTab === tab.key ? 'active' : ''}`}
              onClick={() => {
                setActiveTab(tab.key);
                setSidebarOpen(false);
              }}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              type="button"
              className="admin-mobile-toggle"
              aria-label="Toggle admin menu"
              onClick={() => setSidebarOpen((o) => !o)}
            >
              ☰
            </button>
            <div>
              <span className="eyebrow" style={{ color: '#b6ff00' }}>ADMIN PANEL</span>
              <h1 style={{ margin: '2px 0 0', fontSize: 'clamp(1.35rem, 3vw, 1.9rem)', color: '#fff' }}>
                {(tabs.find(t => t.key === activeTab)?.label) || 'Dashboard'}
              </h1>
            </div>
          </div>
          <a className="btn ghost small" href="/" target="_blank" rel="noreferrer">View Store ↗</a>
        </header>

      {/* Dashboard Metrics */}
      {activeTab === 'dashboard' && (
        <div className="admin-tab">
          <h2 style={{ marginBottom: '24px' }}>Overview</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '32px' }}>
            <MetricCard title="Total Products" value={metrics.totalProducts || products.length} icon="📦" />
            <MetricCard title="Active Products" value={metrics.activeProducts || products.filter(p => p.status === 'active').length} icon="✅" color="#4CAF50" />
            <MetricCard title="Quarantined" value={metrics.quarantinedProducts || products.filter(p => p.status === 'quarantined').length} icon="🔒" color="#f44336" />
            <MetricCard title="Low/Out of Stock" value={metrics.lowStockCount || inventory.length} icon="⚠️" color="#FF9800" />
            <MetricCard title="Total Orders" value={metrics.totalOrders || 0} icon="🧾" color="#2196F3" />
            <MetricCard title="Pending Orders" value={metrics.pendingOrders || 0} icon="⏳" color="#FF9800" />
            <MetricCard title="Customers" value={metrics.totalCustomers || 0} icon="👥" color="#9C27B0" />
            <MetricCard title="Revenue (Collected)" value={money(metrics.collectedRevenue || 0)} icon="💰" color="#4CAF50" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '24px' }}>
            <div style={{ background: 'rgba(255,255,255,.03)', border: '1px solid rgba(255,255,255,.1)', borderRadius: '12px', padding: '20px' }}>
              <h3 style={{ marginBottom: '16px' }}>Recent Orders</h3>
              <RecentOrders />
            </div>
            <div style={{ background: 'rgba(255,255,255,.03)', border: '1px solid rgba(255,255,255,.1)', borderRadius: '12px', padding: '20px' }}>
              <h3 style={{ marginBottom: '16px' }}>Recent Admin Activity</h3>
              <RecentActivity logs={auditLogs.slice(0, 10)} />
            </div>
          </div>
        </div>
      )}

      {/* Orders Management Tab */}
      {activeTab === 'orders' && <AdminOrdersTab />}

      {/* Customers / Users Management Tab */}
      {activeTab === 'customers' && <AdminCustomersTab />}

      {/* Appearance, Hero Media & Cloudflare R2 Tab */}
      {activeTab === 'appearance' && <AdminAppearanceTab />}

      {/* Products Tab */}
      {activeTab === 'products' && (
        <div className="admin-tab">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2>Product Management</h2>
            <button className="btn" onClick={() => openProductModal('create')}>+ Add Product</button>
          </div>

          {/* Filters */}
          <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
            <input
              type="text" placeholder="Search products..."
              value={productFilters.q}
              onChange={e => setProductFilters({ ...productFilters, q: e.target.value })}
              style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff', flex: 1, minWidth: '200px' }}
            />
            <select
              value={productFilters.status}
              onChange={e => setProductFilters({ ...productFilters, status: e.target.value })}
              style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
            >
              <option value="">All Status</option>
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
              <option value="quarantined">Quarantined</option>
            </select>
            <select
              value={productFilters.category}
              onChange={e => setProductFilters({ ...productFilters, category: e.target.value })}
              style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
            >
              <option value="">All Categories</option>
              {categories.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
            <button className="btn" onClick={() => loadProducts(1)}>Apply Filters</button>
            <button className="btn ghost" onClick={() => setProductFilters({ status: '', category: '', q: '' })}>Clear</button>
          </div>

          <DataTable
            columns={[
              { key: 'name', header: 'Product', width: '320px', render: (v, r) => (
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  {r.images?.[0] ? (
                    <img
                      src={resolveAssetUrl(r.images[0])}
                      alt=""
                      style={{ width: '40px', height: '40px', borderRadius: '6px', objectFit: 'cover', flexShrink: 0 }}
                    />
                  ) : (
                    <div style={{ width: '40px', height: '40px', borderRadius: '6px', background: 'rgba(255,255,255,.06)', flexShrink: 0 }} />
                  )}
                  <div>
                    <strong>{escapeHTML(r.name)}</strong>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>{r.id}</div>
                  </div>
                </div>
              )},
              { key: 'category', header: 'Category', width: '150px', render: (v, r) => `${r.category} / ${r.subcategory || '-'}` },
              { key: 'price', header: 'Price', render: v => money(v) },
              { key: 'stockQuantity', header: 'Stock', render: (v, r) => (
                <span style={{ color: (v || 0) <= 0 ? '#f44336' : (v || 0) < 5 ? '#FF9800' : '#4CAF50' }}>
                  {(v || 0) - (r.reservedQuantity || 0)} / {v || 0}
                </span>
              )},
              { key: 'status', header: 'Status', render: v => <StatusBadge status={v} /> },
              { key: 'variants', header: 'Variants', render: v => v?.length || 0 },
              { key: 'actions', header: 'Actions', render: (v, r) => (
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button className="btn small" onClick={() => openProductModal('edit', r)}>Edit</button>
                  {r.status === 'active' && <button className="btn small" style={{ background: 'rgba(255,152,0,.2)', color: '#FF9800' }} onClick={() => handleProductAction(r.id, 'archive')}>Archive</button>}
                  {r.status === 'archived' && <button className="btn small" style={{ background: 'rgba(76,175,80,.2)', color: '#4CAF50' }} onClick={() => handleProductAction(r.id, 'restore')}>Restore</button>}
                  {r.status === 'quarantined' && <button className="btn small" style={{ background: 'rgba(76,175,80,.2)', color: '#4CAF50' }} onClick={() => handleProductAction(r.id, 'publish')}>Publish</button>}
                  {r.status === 'active' && <button className="btn small" style={{ background: 'rgba(255,255,255,.1)' }} onClick={() => handleProductAction(r.id, 'unpublish')}>Unpublish</button>}
                  <button className="btn small" onClick={() => handleProductAction(r.id, 'duplicate')}>Duplicate</button>
                </div>
              )}
            ]}
            data={products}
            keyField="id"
          />

          {/* Pagination */}
          {productTotal > 20 && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '16px' }}>
              <button className="btn small" disabled={productPage <= 1} onClick={() => loadProducts(productPage - 1)}>Previous</button>
              <span style={{ display: 'flex', alignItems: 'center', padding: '0 16px' }}>Page {productPage} of {Math.ceil(productTotal / 20)}</span>
              <button className="btn small" disabled={productPage >= Math.ceil(productTotal / 20)} onClick={() => loadProducts(productPage + 1)}>Next</button>
            </div>
          )}
        </div>
      )}

      {/* Quarantined Tab */}
      {activeTab === 'quarantined' && (
        <div className="admin-tab">
          <h2 style={{ marginBottom: '16px' }}>Quarantined Products</h2>
          <p className="muted" style={{ marginBottom: '16px' }}>
            These products are hidden from the storefront. Review and approve for publication, or keep quarantined.
          </p>
          <DataTable
            columns={[
              { key: 'name', header: 'Product', width: '300px', render: (v, r) => (
                <div>
                  <strong>{escapeHTML(r.name)}</strong>
                  <div className="muted" style={{ fontSize: '0.8rem' }}>{r.id}</div>
                </div>
              )},
              { key: 'category', header: 'Category', render: (v, r) => `${r.category} / ${r.subcategory || '-'}` },
              { key: 'price', header: 'Price', render: v => money(v) },
              { key: 'stockQuantity', header: 'Stock', render: v => v || 'N/A' },
              { key: 'quarantineReason', header: 'Reason', render: (v, r) => (
                <span style={{ color: '#FF9800' }}>Pending review</span>
              )},
              { key: 'actions', header: 'Actions', render: (v, r) => (
                <button className="btn" style={{ background: 'rgba(76,175,80,.2)', color: '#4CAF50' }} onClick={() => handleApproveQuarantine(r)}>
                  Approve & Publish
                </button>
              )}
            ]}
            data={quarantinedProducts}
            keyField="id"
            emptyMessage="No quarantined products"
          />
        </div>
      )}

      {/* Inventory Tab */}
      {activeTab === 'inventory' && (
        <div className="admin-tab">
          <h2 style={{ marginBottom: '16px' }}>Inventory Management</h2>
          <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="muted">Threshold:</span>
              <input type="number" min="1" max="100" value={inventoryFilters.threshold || 5}
                onChange={e => setInventoryFilters({ ...inventoryFilters, threshold: parseInt(e.target.value) || 5 })}
                style={{ width: '80px', padding: '8px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
              />
            </label>
            <input
              type="text" placeholder="Search by SKU or product..."
              value={inventoryFilters.q}
              onChange={e => setInventoryFilters({ ...inventoryFilters, q: e.target.value })}
              style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff', flex: 1, minWidth: '200px' }}
            />
            <button className="btn" onClick={loadInventory}>Refresh</button>
          </div>

          <DataTable
            columns={[
              { key: 'name', header: 'Product', width: '250px' },
              { key: 'variant', header: 'Variant (Size / Color)', width: '200px', render: (v, r) => {
                if (r.variants && r.variants.length) {
                  return r.variants.map(v => `${v.size} / ${v.color}`).join(', ');
                }
                return 'Single variant';
              }},
              { key: 'stock', header: 'On Hand', render: (v, r) => {
                const total = r.variants?.reduce((s, v) => s + (v.stock || 0), 0) || r.stockQuantity || 0;
                return total;
              }},
              { key: 'reserved', header: 'Reserved', render: (v, r) => r.variants?.reduce((s, v) => s + (v.reserved || 0), 0) || r.reservedQuantity || 0 },
              { key: 'available', header: 'Available', render: (v, r) => {
                const total = r.variants?.reduce((s, v) => s + (v.stock || 0), 0) || r.stockQuantity || 0;
                const res = r.variants?.reduce((s, v) => s + (v.reserved || 0), 0) || r.reservedQuantity || 0;
                const avail = total - res;
                return <span style={{ color: avail <= 0 ? '#f44336' : avail < 5 ? '#FF9800' : '#4CAF50' }}>{avail}</span>;
              }},
              { key: 'actions', header: 'Actions', render: (v, r) => (
                <button className="btn small" onClick={() => openRestockModal(r)}>Restock</button>
              )}
            ]}
            data={inventory}
            keyField="id"
            emptyMessage="All products have sufficient stock"
          />
        </div>
      )}

      {/* Categories Tab */}
      {activeTab === 'categories' && (
        <AdminCategoriesTab
          onCategoriesChange={(list) => setCategories(list)}
          onOpenProducts={(catName) => {
            setProductFilters({ status: '', category: catName, q: '' });
            setActiveTab('products');
            setTimeout(() => loadProducts(1), 0);
          }}
        />
      )}

      {/* Admins Tab */}
      {activeTab === 'admins' && (
        <div className="admin-tab">
          <h2 style={{ marginBottom: '12px' }}>Admin User Management</h2>
          <form
            onSubmit={handleInviteAdmin}
            style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '20px', padding: '14px', borderRadius: '10px', background: '#121218', border: '1px solid rgba(255,255,255,.12)' }}
          >
            <input
              type="email"
              name="email"
              required
              placeholder="User email to promote / assign role..."
              style={{ flex: 1, minWidth: '220px', padding: '9px 12px', borderRadius: '6px', border: '1px solid rgba(255,255,255,.22)', background: '#16161d', color: '#fff' }}
            />
            <select
              name="roleSlug"
              required
              style={{ padding: '9px 12px', borderRadius: '6px', border: '1px solid rgba(255,255,255,.22)', background: '#16161d', color: '#fff' }}
            >
              <option value="">Select Role...</option>
              {roles.map(role => <option key={role.slug} value={role.slug}>{role.name}</option>)}
            </select>
            <button type="submit" className="btn small">+ Assign Role / Add Admin</button>
          </form>
          <DataTable
            columns={[
              { key: 'email', header: 'Email', width: '250px' },
              { key: 'name', header: 'Name', width: '150px' },
              { key: 'role', header: 'Role', render: (v, r) => r.role ? (
                <StatusBadge status={r.role.name} />
              ) : '—' },
              { key: 'isLocked', header: 'Status', render: v => v ? (
                <span style={{ color: '#f44336', fontWeight: 600 }}>Suspended</span>
              ) : <span style={{ color: '#4CAF50' }}>Active</span> },
              { key: 'lastActivity', header: 'Last Activity', render: v => v ? new Date(v).toLocaleDateString() : 'Never' },
              { key: 'actions', header: 'Actions', render: (v, r) => (
                <div style={{ display: 'flex', gap: '6px' }}>
                  <select
                    value={r.role?.slug || ''}
                    onChange={e => handleAssignRole(r.id, e.target.value)}
                    style={{ padding: '6px 10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff', fontSize: '0.8rem' }}
                  >
                    <option value="">Assign Role</option>
                    {roles.map(role => <option key={role.slug} value={role.slug}>{role.name}</option>)}
                  </select>
                  <button
                    className="btn small"
                    style={{ background: r.isLocked ? 'rgba(76,175,80,.2)' : 'rgba(244,67,54,.2)', color: r.isLocked ? '#4CAF50' : '#f44336' }}
                    onClick={() => handleSuspendAdmin(r.id, !r.isLocked)}
                  >
                    {r.isLocked ? 'Activate' : 'Suspend'}
                  </button>
                </div>
              )}
            ]}
            data={admins}
            keyField="id"
            emptyMessage="No admin users"
          />
        </div>
      )}

      {/* Roles Tab */}
      {activeTab === 'roles' && (
        <div className="admin-tab">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2>Roles & Permissions</h2>
            <button className="btn" onClick={() => openRoleModal('create')}>+ Create Role</button>
          </div>
          <DataTable
            columns={[
              { key: 'name', header: 'Role', width: '200px' },
              { key: 'slug', header: 'Slug', width: '150px' },
              { key: 'isSystem', header: 'Type', render: v => v ? (
                <span style={{ color: '#b6ff00' }}>System</span>
              ) : <span style={{ color: '#FF9800' }}>Custom</span> },
              { key: 'priority', header: 'Priority', width: '80px' },
              { key: 'permissions', header: 'Permissions', render: v => (
                <span style={{ fontSize: '0.8rem' }}>{(v || []).join(', ')}</span>
              )},
              { key: 'actions', header: 'Actions', render: (v, r) => (
                <button className="btn small" onClick={() => openRoleModal('edit', r)}>Edit Permissions</button>
              )}
            ]}
            data={roles}
            keyField="slug"
            emptyMessage="No roles defined"
          />
        </div>
      )}

      {/* Reviews & Feedback Tab */}
      {activeTab === 'reviews' && (
        <div className="admin-tab">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
            <h2 style={{ margin: 0 }}>Reviews &amp; Feedback</h2>
            <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#fff' }}>
                <input
                  type="checkbox"
                  checked={homeSettings.showHomeReviews !== false}
                  onChange={e => handleToggleHomeReviews(e.target.checked)}
                />
                Show on homepage (above footer)
              </label>
              <button className="btn" onClick={() => setReviewModal({ open: true, data: { productId: '', rating: 5, title: '', content: '', reviewerName: '', image: '' } })}>+ New Review</button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
            <input
              type="text" placeholder="Search reviews, customers, IDs..."
              value={reviewFilters.q}
              onChange={e => setReviewFilters({ ...reviewFilters, q: e.target.value })}
              style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff', flex: 1, minWidth: '200px' }}
            />
            <select
              value={reviewFilters.status}
              onChange={e => setReviewFilters({ ...reviewFilters, status: e.target.value })}
              style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
            >
              <option value="">All Status</option>
              <option value="published">Published</option>
              <option value="pending">Pending</option>
              <option value="flagged">Flagged</option>
              <option value="hidden">Hidden</option>
              <option value="deleted">Deleted</option>
            </select>
            <button className="btn" onClick={() => loadReviews(1)}>Apply Filters</button>
            <button className="btn ghost" onClick={() => { setReviewFilters({ status: '', q: '' }); loadReviews(1); }}>Clear</button>
          </div>

          <DataTable
            columns={[
              { key: 'product', header: 'Product', width: '260px', render: (v, r) => (
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  {r.productImage ? (
                    <img src={r.productImage} alt="" style={{ width: '40px', height: '40px', objectFit: 'cover', borderRadius: '4px' }} />
                  ) : (
                    <div style={{ width: '40px', height: '40px', background: 'rgba(255,255,255,.06)', borderRadius: '4px' }} />
                  )}
                  <div>
                    <strong>{escapeHTML(r.productName || '—')}</strong>
                    <div className="muted" style={{ fontSize: '0.75rem' }}>{escapeHTML(r.customerName || '')}{r.customerEmail ? ` · ${escapeHTML(r.customerEmail)}` : ''}</div>
                  </div>
                </div>
              )},
              { key: 'rating', header: 'Rating', width: '90px', render: v => (
                <span style={{ color: '#b6ff00', letterSpacing: '1px' }}>{'★'.repeat(v || 0)}{'☆'.repeat(5 - (v || 0))}</span>
              )},
              { key: 'content', header: 'Review', render: (v, r) => (
                <div>
                  {r.title && <div><strong>{escapeHTML(r.title)}</strong></div>}
                  <div style={{ fontSize: '0.85rem' }}>{escapeHTML((v || '').slice(0, 140))}{(v || '').length > 140 ? '…' : ''}</div>
                  {r.adminResponse && <div className="muted" style={{ fontSize: '0.75rem', marginTop: '4px' }}>↳ Reply: {escapeHTML(r.adminResponse.slice(0, 100))}</div>}
                </div>
              )},
              { key: 'status', header: 'Status', width: '100px', render: v => <StatusBadge status={v} /> },
              { key: 'actions', header: 'Actions', width: '320px', render: (v, r) => (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {r.status !== 'published' && r.status !== 'deleted' && (
                    <button className="btn small" style={{ background: 'rgba(76,175,80,.2)', color: '#4CAF50' }} onClick={() => handleReviewModerate(r, 'published')}>Publish</button>
                  )}
                  {r.status === 'published' && (
                    <button className="btn small" style={{ background: 'rgba(255,152,0,.2)', color: '#FF9800' }} onClick={() => handleReviewModerate(r, 'hidden')}>Hide</button>
                  )}
                  {r.status === 'hidden' && (
                    <button className="btn small" style={{ background: 'rgba(76,175,80,.2)', color: '#4CAF50' }} onClick={() => handleReviewModerate(r, 'published')}>Unhide</button>
                  )}
                  <button className="btn small ghost" onClick={() => handleReviewReply(r)}>Reply</button>
                  {r.status !== 'deleted' && (
                    <button className="btn small" style={{ background: 'rgba(244,67,54,.2)', color: '#f44336' }} onClick={() => handleReviewDelete(r)}>Delete</button>
                  )}
                </div>
              )}
            ]}
            data={reviews}
            keyField="id"
            emptyMessage="No reviews found"
          />
          {reviews.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '16px' }}>
              <button className="btn small" disabled={reviewPage <= 1} onClick={() => loadReviews(reviewPage - 1)}>Previous</button>
              <span>Page {reviewPage}</span>
              <button className="btn small" disabled={reviews.length < 25} onClick={() => loadReviews(reviewPage + 1)}>Next</button>
            </div>
          )}
        </div>
      )}

      {/* Audit Log Tab */}
      {activeTab === 'audit' && (
        <div className="admin-tab">
          <h2 style={{ marginBottom: '16px' }}>Admin Audit Log</h2>
          <DataTable
            columns={[
              { key: 'timestamp', header: 'Time', width: '160px', render: v => new Date(v).toLocaleString() },
              { key: 'action', header: 'Action', width: '200px' },
              { key: 'entity', header: 'Entity', width: '120px' },
              { key: 'entityId', header: 'Entity ID', width: '150px' },
              { key: 'userEmail', header: 'Admin', width: '180px' },
              { key: 'details', header: 'Details', render: v => JSON.stringify(v).slice(0, 100) + '...' }
            ]}
            data={auditLogs}
            keyField="_id"
            emptyMessage="No audit logs"
          />
          {auditLogs.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '16px' }}>
              <button className="btn small" disabled={auditPage <= 1} onClick={() => loadAuditLogs(auditPage - 1)}>Previous</button>
              <span style={{ display: 'flex', alignItems: 'center', padding: '0 16px' }}>Page {auditPage}</span>
              <button className="btn small" onClick={() => loadAuditLogs(auditPage + 1)}>Next</button>
            </div>
          )}
        </div>
      )}

      {/* Product Modal */}
      <Modal isOpen={productModal.open} onClose={() => setProductModal({ open: false, mode: 'create', data: null })} title={productModal.mode === 'create' ? 'Create Product' : `Edit: ${productModal.data?.name}`} size="xl">
        <div style={{ display: 'grid', gap: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <FormField label="Name" value={productForm.name} onChange={e => setProductForm({ ...productForm, name: e.target.value })} required />
            <FormField label="Slug" value={productForm.slug} onChange={e => setProductForm({ ...productForm, slug: e.target.value })} required placeholder="auto-generated from name" />
            {(() => {
              const tableGroupOptions = Array.from(new Set(['Men', 'Women', 'Unisex', 'All', ...categories.map(c => c.gender).filter(Boolean)]));
              const selectedGroupLower = String(productForm.gender || '').toLowerCase();
              const matchingCats = categories.filter(c => {
                if (!selectedGroupLower || selectedGroupLower === 'all' || selectedGroupLower === 'unisex') return true;
                const cg = String(c.gender || '').toLowerCase();
                return cg === selectedGroupLower || cg === 'all';
              });
              const categoryNames = Array.from(new Set([
                ...matchingCats.map(c => c.name).filter(Boolean),
                ...(productForm.category ? [productForm.category] : [])
              ])).sort();

              const selectedCatLower = String(productForm.category || '').toLowerCase();
              const matchingCatDocs = matchingCats.filter(c => String(c.name || '').toLowerCase() === selectedCatLower);
              const subNames = Array.from(new Set([
                ...matchingCatDocs.flatMap(c => (c.subcategoryItems || []).map(s => s.name).filter(Boolean)),
                ...matchingCatDocs.flatMap(c => (c.subcategories || []).filter(Boolean)),
                ...(productForm.subcategory ? [productForm.subcategory] : [])
              ])).sort();

              return (
                <>
                  <FormField
                    label="Table Group (Gender)"
                    type="select"
                    value={productForm.gender}
                    onChange={e => setProductForm({ ...productForm, gender: e.target.value, category: '', subcategory: '' })}
                    options={tableGroupOptions.map(v => ({ value: v, label: v }))}
                  />
                  <FormField
                    label="Category"
                    type="select"
                    value={productForm.category}
                    onChange={e => setProductForm({ ...productForm, category: e.target.value, subcategory: '' })}
                    options={categoryNames.map(v => ({ value: v, label: v }))}
                    required
                  />
                  <FormField
                    label="Subcategory"
                    type="select"
                    value={productForm.subcategory}
                    onChange={e => setProductForm({ ...productForm, subcategory: e.target.value })}
                    options={subNames.map(v => ({ value: v, label: v }))}
                  />
                </>
              );
            })()}
            <FormField label="Status" type="select" value={productForm.status} onChange={e => setProductForm({ ...productForm, status: e.target.value })} options={['draft', 'active', 'archived', 'quarantined'].map(v => ({ value: v, label: v }))} />
            <FormField label="Price (INR)" type="number" value={productForm.price} onChange={e => setProductForm({ ...productForm, price: parseFloat(e.target.value) || 0 })} required />
            <FormField label="MRP (INR)" type="number" value={productForm.originalPrice} onChange={e => setProductForm({ ...productForm, originalPrice: parseFloat(e.target.value) || 0 })} />
            <FormField label="Cost Price (INR)" type="number" value={productForm.costPrice} onChange={e => setProductForm({ ...productForm, costPrice: e.target.value })} />
            <FormField
              label="Stock Quantity"
              type="number"
              value={productForm.stockQuantity ?? 0}
              onChange={e => setProductForm({ ...productForm, stockQuantity: Math.max(0, parseInt(e.target.value, 10) || 0) })}
              placeholder="e.g. 10"
              required
            />
            <FormField label="Featured" type="select" value={productForm.isFeatured ? 'true' : 'false'} onChange={e => setProductForm({ ...productForm, isFeatured: e.target.value === 'true' })} options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} />
          </div>

          {/* Storefront Section Selector (New Drops / Most Loved) */}
          <div style={{ padding: '14px 16px', borderRadius: '8px', border: '1px solid rgba(255,255,255,.12)', background: 'rgba(255,255,255,.03)' }}>
            <span className="muted" style={{ display: 'block', fontSize: '0.85rem', marginBottom: '10px' }}>
              Show Product In Section
            </span>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              {[
                { label: 'New Drops', badge: 'New Arrival' },
                { label: 'Most Loved', badge: 'Bestseller' },
              ].map(({ label, badge }) => {
                const currentBadges = Array.isArray(productForm.badges) ? productForm.badges : [];
                const active = badge === 'New Arrival'
                  ? currentBadges.some((b) => /new/i.test(b))
                  : currentBadges.includes(badge);
                const toggleBadge = () => {
                  let next;
                  if (badge === 'New Arrival') {
                    next = active
                      ? currentBadges.filter((b) => !/new/i.test(b))
                      : [...currentBadges, badge];
                  } else {
                    next = active
                      ? currentBadges.filter((b) => b !== badge)
                      : [...currentBadges, badge];
                  }
                  setProductForm({ ...productForm, badges: next });
                };
                return (
                  <label
                    key={badge}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 14px',
                      borderRadius: '999px',
                      cursor: 'pointer',
                      border: `1px solid ${active ? '#b6ff00' : 'rgba(255,255,255,.18)'}`,
                      background: active ? 'rgba(182,255,0,.14)' : 'rgba(0,0,0,.25)',
                      color: active ? '#b6ff00' : '#eee',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={toggleBadge}
                      style={{ accentColor: '#b6ff00', width: '15px', height: '15px' }}
                    />
                    {label}
                  </label>
                );
              })}
            </div>
            <p className="muted" style={{ fontSize: '0.78rem', margin: '8px 0 0' }}>
              Selecting a section adds the matching storefront badge automatically so it appears in that homepage slider and collection page.
            </p>
          </div>

          <FormField label="Description" type="textarea" value={productForm.description} onChange={e => setProductForm({ ...productForm, description: e.target.value })} rows={4} />
          <FormField label="Images (one per line)" type="textarea" value={productForm.images} onChange={e => setProductForm({ ...productForm, images: e.target.value })} rows={4} />
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginTop: '-10px', marginBottom: '6px', flexWrap: 'wrap' }}>
            <label className="btn small ghost" style={{ cursor: uploadingImages ? 'wait' : 'pointer', opacity: uploadingImages ? 0.65 : 1 }}>
              {uploadingImages ? 'Uploading photos...' : '+ Upload Multiple Photos'}
              <input
                type="file"
                accept="image/*"
                multiple
                hidden
                disabled={uploadingImages}
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  if (!files.length) return;
                  setUploadingImages(true);
                  try {
                    const fd = new FormData();
                    files.forEach((f) => fd.append('images', f));
                    const res = await fetch('/api/admin/upload-multiple', { method: 'POST', body: fd });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.error || 'Upload failed');
                    const uploadedUrls = Array.isArray(data.urls) ? data.urls.filter(Boolean) : [];
                    if (!uploadedUrls.length) throw new Error('No images were uploaded');
                    setProductForm(prev => {
                      const current = Array.isArray(prev.images)
                        ? prev.images
                        : String(prev.images || '').split('\n').map((u) => u.trim()).filter(Boolean);
                      const merged = [...current, ...uploadedUrls];
                      return {
                        ...prev,
                        images: merged.join('\n'),
                        primaryImage: prev.primaryImage || merged[0] || ''
                      };
                    });
                    toast(`${uploadedUrls.length} ${uploadedUrls.length === 1 ? 'photo' : 'photos'} uploaded (${data.storage === 'imagekit' ? 'ImageKit' : 'local'})`);
                  } catch (err) {
                    toast(err.message || 'Image upload failed');
                  } finally {
                    setUploadingImages(false);
                    e.target.value = '';
                  }
                }}
              />
            </label>
            <span className="muted" style={{ fontSize: '0.78rem' }}>Select up to 15 images at once (JPG, PNG, WEBP, GIF · max 5MB each)</span>
          </div>
          {(() => {
            const previewList = (Array.isArray(productForm.images)
              ? productForm.images
              : String(productForm.images || '').split('\n').map((u) => u.trim()).filter(Boolean));
            if (!previewList.length) return null;
            return (
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
                {previewList.map((url, idx) => {
                  const isPrimary = (productForm.primaryImage || previewList[0]) === url;
                  return (
                    <div
                      key={`${url}-${idx}`}
                      style={{
                        position: 'relative',
                        width: '78px',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        border: `1px solid ${isPrimary ? '#b6ff00' : 'rgba(255,255,255,.16)'}`,
                        background: '#111'
                      }}
                    >
                      <img
                        src={resolveAssetUrl(url)}
                        alt={`Product preview ${idx + 1}`}
                        style={{ width: '78px', height: '90px', objectFit: 'cover', display: 'block' }}
                      />
                      <button
                        type="button"
                        title="Remove image"
                        onClick={() => {
                          const next = previewList.filter((_, i) => i !== idx);
                          setProductForm(prev => ({
                            ...prev,
                            images: next.join('\n'),
                            primaryImage: prev.primaryImage === url ? (next[0] || '') : prev.primaryImage
                          }));
                        }}
                        style={{
                          position: 'absolute',
                          top: '3px',
                          right: '3px',
                          width: '20px',
                          height: '20px',
                          borderRadius: '50%',
                          border: 0,
                          background: 'rgba(0,0,0,.78)',
                          color: '#fff',
                          fontSize: '12px',
                          lineHeight: 1,
                          padding: 0,
                          cursor: 'pointer'
                        }}
                      >
                        ×
                      </button>
                      <button
                        type="button"
                        onClick={() => setProductForm(prev => ({ ...prev, primaryImage: url }))}
                        style={{
                          width: '100%',
                          border: 0,
                          padding: '3px 4px',
                          fontSize: '0.62rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          background: isPrimary ? '#b6ff00' : 'rgba(0,0,0,.75)',
                          color: isPrimary ? '#000' : '#ccc'
                        }}
                      >
                        {isPrimary ? 'PRIMARY' : 'Set cover'}
                      </button>
                    </div>
                  );
                })}
              </div>
            );
          })()}
          <FormField label="Primary Image" value={productForm.primaryImage} onChange={e => setProductForm({ ...productForm, primaryImage: e.target.value })} />
          <FormField label="Tags (comma-separated)" value={productForm.tags} onChange={e => setProductForm({ ...productForm, tags: e.target.value })} />
          <FormField label="SEO Title" value={productForm.seoTitle} onChange={e => setProductForm({ ...productForm, seoTitle: e.target.value })} />
          <FormField label="SEO Description" type="textarea" value={productForm.seoDescription} onChange={e => setProductForm({ ...productForm, seoDescription: e.target.value })} rows={2} />

          <div style={{ borderTop: '1px solid rgba(255,255,255,.1)', paddingTop: '16px' }}>
            <h4>Variants</h4>
            <p className="muted" style={{ fontSize: '0.85rem' }}>Each variant needs SKU, size, color, price (paise), MRP (paise), stock, reserved</p>
            {(productForm.variants || []).map((v, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr 1fr 1fr auto', gap: '8px', marginBottom: '8px', alignItems: 'end' }}>
                <input value={v.sku || ''} onChange={e => { const vs = [...productForm.variants]; vs[i] = { ...vs[i], sku: e.target.value }; setProductForm({ ...productForm, variants: vs }); }} placeholder="SKU" style={{ padding: '8px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }} />
                <input value={v.size || ''} onChange={e => { const vs = [...productForm.variants]; vs[i] = { ...vs[i], size: e.target.value }; setProductForm({ ...productForm, variants: vs }); }} placeholder="Size" style={{ padding: '8px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }} />
                <input value={v.color || ''} onChange={e => { const vs = [...productForm.variants]; vs[i] = { ...vs[i], color: e.target.value }; setProductForm({ ...productForm, variants: vs }); }} placeholder="Color" style={{ padding: '8px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }} />
                <input type="number" value={v.pricePaise || 0} onChange={e => { const vs = [...productForm.variants]; vs[i] = { ...vs[i], pricePaise: parseInt(e.target.value) || 0 }; setProductForm({ ...productForm, variants: vs }); }} placeholder="Price (paise)" style={{ padding: '8px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }} />
                <input type="number" value={v.mrpPaise || 0} onChange={e => { const vs = [...productForm.variants]; vs[i] = { ...vs[i], mrpPaise: parseInt(e.target.value) || 0 }; setProductForm({ ...productForm, variants: vs }); }} placeholder="MRP (paise)" style={{ padding: '8px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }} />
                <input type="number" value={v.stock || 0} onChange={e => { const vs = [...productForm.variants]; vs[i] = { ...vs[i], stock: parseInt(e.target.value) || 0 }; setProductForm({ ...productForm, variants: vs }); }} placeholder="Stock" style={{ padding: '8px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }} />
                <input type="number" value={v.reserved || 0} onChange={e => { const vs = [...productForm.variants]; vs[i] = { ...vs[i], reserved: parseInt(e.target.value) || 0 }; setProductForm({ ...productForm, variants: vs }); }} placeholder="Reserved" style={{ padding: '8px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }} />
                <button className="btn small" style={{ background: 'rgba(244,67,54,.2)', color: '#f44336' }} onClick={() => { const vs = [...productForm.variants]; vs.splice(i, 1); setProductForm({ ...productForm, variants: vs }); }}>Remove</button>
              </div>
            ))}
            <button className="btn ghost small" onClick={() => { const vs = [...(productForm.variants || []), { sku: '', size: '', color: '', pricePaise: 0, mrpPaise: 0, stock: 0, reserved: 0, lowStockThreshold: 5 }]; setProductForm({ ...productForm, variants: vs }); }}>+ Add Variant</button>
          </div>

          <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', paddingTop: '16px', borderTop: '1px solid rgba(255,255,255,.1)' }}>
            <button className="btn ghost" onClick={() => setProductModal({ open: false, mode: 'create', data: null })}>Cancel</button>
            <button className="btn" onClick={handleProductSubmit} disabled={saving}>{saving ? 'Saving...' : (productModal.mode === 'create' ? 'Create' : 'Save')}</button>
          </div>
        </div>
      </Modal>

      {/* Role Modal */}
      <Modal isOpen={roleModal.open} onClose={() => setRoleModal({ open: false, mode: 'create', data: null })} title={roleModal.mode === 'create' ? 'Create Role' : `Edit: ${roleModal.data?.name}`} size="lg">
        <div style={{ display: 'grid', gap: '16px' }}>
          {roleModal.mode === 'create' && (
            <FormField label="Role Name" value={roleModal.data?.name || ''} onChange={e => setRoleModal({ ...roleModal, data: { ...roleModal.data, name: e.target.value } })} required />
          )}
          <FormField label="Description" type="textarea" value={roleModal.data?.description || ''} onChange={e => setRoleModal({ ...roleModal, data: { ...roleModal.data, description: e.target.value } })} rows={3} />
          <div>
            <span className="muted" style={{ fontSize: '0.85rem' }}>Permissions</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginTop: '8px' }}>
              {ALL_PERMISSIONS.map(perm => (
                <label key={perm} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem' }}>
                  <input
                    type="checkbox"
                    checked={(roleModal.data?.permissions || []).includes(perm)}
                    onChange={e => {
                      const perms = [...(roleModal.data?.permissions || [])];
                      if (e.target.checked) perms.push(perm);
                      else perms.splice(perms.indexOf(perm), 1);
                      setRoleModal({ ...roleModal, data: { ...roleModal.data, permissions: perms } });
                    }}
                  />
                  {perm}
                </label>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', paddingTop: '16px', borderTop: '1px solid rgba(255,255,255,.1)' }}>
            <button className="btn ghost" onClick={() => setRoleModal({ open: false, mode: 'create', data: null })}>Cancel</button>
            <button className="btn" onClick={handleRoleSubmit} disabled={saving}>{saving ? 'Saving...' : (roleModal.mode === 'create' ? 'Create' : 'Save')}</button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={reviewModal.open} onClose={() => setReviewModal({ open: false, data: {} })} title="New Product Review">
        <div style={{ display: 'grid', gap: '16px' }}>
          <div>
            <span className="muted" style={{ fontSize: '0.85rem' }}>Product *</span>
            <select
              value={reviewModal.data?.productId || ''}
              onChange={e => setReviewModal({ ...reviewModal, data: { ...reviewModal.data, productId: e.target.value } })}
              style={{ width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.3)', color: '#fff' }}
            >
              <option value="">Select a product...</option>
              {products.map(p => <option key={p.id} value={p.id}>{escapeHTML(p.name)}</option>)}
            </select>
            <p className="muted" style={{ fontSize: '0.75rem', marginTop: '4px' }}>Only the first 100 products are listed — for others, create the review directly in MongoDB or search the admin products list first.</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
            <FormField label="Rating" type="number" value={reviewModal.data?.rating || 5} onChange={e => setReviewModal({ ...reviewModal, data: { ...reviewModal.data, rating: Math.max(1, Math.min(5, parseInt(e.target.value) || 5)) } })} />
            <FormField label="Reviewer name" value={reviewModal.data?.reviewerName || ''} onChange={e => setReviewModal({ ...reviewModal, data: { ...reviewModal.data, reviewerName: e.target.value } })} placeholder="e.g. Aarav M." />
            <FormField label="Image URL (optional)" value={reviewModal.data?.image || ''} onChange={e => setReviewModal({ ...reviewModal, data: { ...reviewModal.data, image: e.target.value } })} placeholder="/uploads/… or https://…" />
          </div>
          <FormField label="Title (optional)" value={reviewModal.data?.title || ''} onChange={e => setReviewModal({ ...reviewModal, data: { ...reviewModal.data, title: e.target.value } })} placeholder="Short headline" />
          <FormField label="Feedback" type="textarea" value={reviewModal.data?.content || ''} onChange={e => setReviewModal({ ...reviewModal, data: { ...reviewModal.data, content: e.target.value } })} rows={4} placeholder="What did the customer love?" />
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', paddingTop: '16px', borderTop: '1px solid rgba(255,255,255,.1)' }}>
            <button className="btn ghost" onClick={() => setReviewModal({ open: false, data: {} })}>Cancel</button>
            <button className="btn" onClick={handleReviewSubmit} disabled={saving}>{saving ? 'Publishing...' : 'Publish Review'}</button>
          </div>
        </div>
      </Modal>

      {/* Restock Product Dialog */}
      <Modal
        open={restockModal.open}
        onClose={() => setRestockModal({ open: false, product: null, sku: '', mode: 'add', quantity: '10' })}
        title="Restock Inventory"
        size="medium"
      >
        {restockModal.product && (() => {
          const p = restockModal.product;
          const variants = Array.isArray(p.variants) ? p.variants : [];
          const activeVar = variants.length > 0
            ? (variants.find(v => v.sku === restockModal.sku) || variants[0])
            : null;
          const curStock = activeVar ? (Number(activeVar.stock) || 0) : (Number(p.stockQuantity) || 0);
          const curReserved = activeVar ? (Number(activeVar.reserved) || 0) : (Number(p.reservedQuantity) || 0);
          const curAvail = Math.max(0, curStock - curReserved);
          const parsedQty = parseInt(restockModal.quantity, 10);
          const safeQty = Number.isFinite(parsedQty) ? parsedQty : 0;
          const newStock = restockModal.mode === 'set' ? Math.max(0, safeQty) : Math.max(0, curStock + safeQty);
          const newAvail = Math.max(0, newStock - curReserved);
          const img = p.images?.[0] || p.primaryImage || '';

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Product Summary Header */}
              <div style={{ display: 'flex', gap: '14px', alignItems: 'center', padding: '12px', borderRadius: '12px', background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.1)' }}>
                {img ? (
                  <img src={resolveAssetUrl(img)} alt={p.name} style={{ width: '58px', height: '58px', borderRadius: '10px', objectFit: 'cover', flexShrink: 0 }} />
                ) : (
                  <div style={{ width: '58px', height: '58px', borderRadius: '10px', background: '#1c1c24', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: '1.2rem' }}>📦</div>
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong style={{ fontSize: '1.05rem', color: '#fff', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</strong>
                  <div className="muted" style={{ fontSize: '0.8rem', marginTop: '2px' }}>
                    {p.category || 'Uncategorized'}{p.subcategory ? ` / ${p.subcategory}` : ''} · ID: {p.id}
                  </div>
                  {p.price !== undefined && <div style={{ color: '#b6ff00', fontWeight: 700, fontSize: '0.88rem', marginTop: '2px' }}>{money(p.price)}</div>}
                </div>
              </div>

              {/* Current Inventory Metrics */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                <div style={{ padding: '12px', borderRadius: '10px', background: 'rgba(255,255,255,.04)', textAlign: 'center', border: '1px solid rgba(255,255,255,.08)' }}>
                  <div className="muted" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>On Hand</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#fff', marginTop: '2px' }}>{curStock}</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '10px', background: 'rgba(255,152,0,.08)', textAlign: 'center', border: '1px solid rgba(255,152,0,.22)' }}>
                  <div className="muted" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>Reserved</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#FF9800', marginTop: '2px' }}>{curReserved}</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '10px', background: curAvail <= 0 ? 'rgba(244,67,54,.08)' : 'rgba(76,175,80,.08)', textAlign: 'center', border: `1px solid ${curAvail <= 0 ? 'rgba(244,67,54,.25)' : 'rgba(76,175,80,.25)'}` }}>
                  <div className="muted" style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>Available</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, color: curAvail <= 0 ? '#ff6b6b' : '#6ee787', marginTop: '2px' }}>{curAvail}</div>
                </div>
              </div>

              {/* Variant Selector */}
              {variants.length > 0 && (
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.82rem', color: '#cfcfd8', fontWeight: 600 }}>Variant (Size / Color / SKU)</label>
                  <select
                    value={restockModal.sku || variants[0]?.sku || ''}
                    onChange={e => setRestockModal(prev => ({ ...prev, sku: e.target.value }))}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,.2)', background: '#16161d', color: '#fff' }}
                  >
                    {variants.map(v => (
                      <option key={v.sku} value={v.sku}>
                        {[v.size, v.color].filter(Boolean).join(' / ') || v.sku} — On hand: {v.stock || 0} (Reserved: {v.reserved || 0})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Mode Toggle: Add vs Set Exact */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <button
                  type="button"
                  className={`btn small ${restockModal.mode === 'add' ? '' : 'ghost'}`}
                  onClick={() => setRestockModal(prev => ({ ...prev, mode: 'add', quantity: '10' }))}
                >
                  + Add Stock
                </button>
                <button
                  type="button"
                  className={`btn small ${restockModal.mode === 'set' ? '' : 'ghost'}`}
                  onClick={() => setRestockModal(prev => ({ ...prev, mode: 'set', quantity: String(curStock) }))}
                >
                  = Set Exact Stock
                </button>
              </div>

              {/* Quantity Input + Quick Add Chips */}
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '0.82rem', color: '#cfcfd8', fontWeight: 600 }}>
                  {restockModal.mode === 'add' ? 'Quantity to Add' : 'New Total Stock Quantity'}
                </label>
                <input
                  type="number"
                  min={restockModal.mode === 'add' ? 1 : 0}
                  value={restockModal.quantity}
                  onChange={e => setRestockModal(prev => ({ ...prev, quantity: e.target.value }))}
                  style={{ width: '100%', padding: '11px 14px', borderRadius: '8px', border: '1px solid rgba(182,255,0,.45)', background: '#16161d', color: '#fff', fontSize: '1.05rem', fontWeight: 600 }}
                />
                {restockModal.mode === 'add' && (
                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                    {[5, 10, 25, 50].map(n => (
                      <button
                        key={n}
                        type="button"
                        className="btn small ghost"
                        style={{ padding: '4px 10px', minHeight: '30px', fontSize: '0.78rem' }}
                        onClick={() => setRestockModal(prev => ({ ...prev, quantity: String(n) }))}
                      >
                        +{n}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Live Preview */}
              <div style={{ padding: '11px 14px', borderRadius: '10px', background: 'rgba(182,255,0,.08)', border: '1px solid rgba(182,255,0,.28)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.88rem', flexWrap: 'wrap', gap: '8px' }}>
                <span>On Hand: <strong>{curStock}</strong> → <strong style={{ color: '#b6ff00' }}>{newStock}</strong></span>
                <span>Available: <strong>{curAvail}</strong> → <strong style={{ color: '#b6ff00' }}>{newAvail}</strong></span>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,.1)' }}>
                <button type="button" className="btn ghost" onClick={() => setRestockModal({ open: false, product: null, sku: '', mode: 'add', quantity: '10' })}>
                  Cancel
                </button>
                <button type="button" className="btn" onClick={handleRestockSubmit} disabled={saving}>
                  {saving ? 'Updating...' : 'Save Stock'}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

        {/* Lower Dashboard Logout Footer */}
        <footer className="admin-dashboard-footer">
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            Signed in as <strong style={{ color: '#fff' }}>{user.name || user.email}</strong>
          </span>
          <button
            type="button"
            className="btn ghost"
            style={{ color: '#ff7b72', borderColor: 'rgba(255,123,114,.4)' }}
            onClick={handleLogout}
          >
            Logout
          </button>
        </footer>
      </main>
    </div>
  );
}

// Helper components
function MetricCard({ title, value, icon, color = '#b6ff00' }) {
  return (
    <div style={{
      background: 'rgba(255,255,255,.03)',
      border: '1px solid rgba(255,255,255,.1)',
      borderRadius: '12px',
      padding: '20px',
      textAlign: 'center'
    }}>
      <div style={{ fontSize: '2rem', marginBottom: '8px' }}>{icon}</div>
      <div style={{ fontSize: '1.5rem', fontWeight: '700', color }}>{value}</div>
      <div className="muted" style={{ fontSize: '0.85rem', marginTop: '4px' }}>{title}</div>
    </div>
  );
}

function RecentOrders() {
  const [orders, setOrders] = useState([]);
  useEffect(() => {
    api('/api/admin/orders?status=New&limit=5')
      .then(r => setOrders(Array.isArray(r.orders) ? r.orders.slice(0, 5) : []))
      .catch(() => setOrders([]));
  }, []);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {orders.length === 0 ? <p className="muted">No pending orders</p> : orders.map(o => (
        <div key={o.id} style={{ padding: '12px', background: 'rgba(255,255,255,.02)', borderRadius: '8px', border: '1px solid rgba(255,255,255,.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <strong>{o.id}</strong>
            <span style={{ color: '#2196F3' }}>{money(o.total)}</span>
          </div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            {o.customer?.name} • {new Date(o.createdAt).toLocaleDateString()}
          </div>
        </div>
      ))}
    </div>
  );
}

function RecentActivity({ logs }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {logs.length === 0 ? <p className="muted">No recent activity</p> : logs.map((l, i) => (
        <div key={i} style={{ padding: '12px', background: 'rgba(255,255,255,.02)', borderRadius: '8px', border: '1px solid rgba(255,255,255,.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{l.action.replace(/_/g, ' ')}</span>
            <span className="muted" style={{ fontSize: '0.8rem' }}>{new Date(l.timestamp).toLocaleDateString()}</span>
          </div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            {l.userEmail} • {l.entity} #{l.entityId}
          </div>
        </div>
      ))}
    </div>
  );
}