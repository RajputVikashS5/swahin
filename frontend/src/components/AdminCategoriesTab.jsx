import { useState, useEffect, useCallback } from 'react';
import { api, toast, resolveAssetUrl } from '../utils/index';

const inputStyle = {
  padding: '10px 12px',
  borderRadius: '8px',
  border: '1px solid rgba(255,255,255,.22)',
  background: '#16161d',
  color: '#fff',
  fontFamily: 'inherit',
  width: '100%'
};

const cardStyle = {
  background: '#121218',
  border: '1px solid rgba(255,255,255,.12)',
  borderRadius: '14px',
  padding: '16px'
};

export function AdminCategoriesTab({ onOpenProducts, onCategoriesChange }) {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', slug: '', description: '', image: '', gender: 'All', active: true });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api('/api/admin/categories');
      const list = res.categories || [];
      setCategories(list);
      onCategoriesChange?.(list);
    } catch (e) {
      toast(e.message || 'Could not load categories');
    } finally {
      setLoading(false);
    }
  }, [onCategoriesChange]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', slug: '', description: '', image: '', gender: 'All', active: true });
    setModalOpen(true);
  };

  const openEdit = (cat) => {
    setEditing(cat);
    setForm({
      name: cat.name || '',
      slug: cat.slug || '',
      description: cat.description || '',
      image: cat.image || '',
      gender: cat.gender || 'All',
      active: cat.active !== false
    });
    setModalOpen(true);
  };

  const handlePhotoUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await fetch('/api/admin/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setForm(prev => ({ ...prev, image: data.url }));
      toast(`Category photo uploaded (${data.storage === 'imagekit' ? 'ImageKit' : 'local'})`);
    } catch (e) {
      toast(e.message || 'Photo upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast('Category name is required');
      return;
    }
    setSaving(true);
    try {
      if (editing?._id) {
        await api(`/api/admin/categories/${editing._id}`, {
          method: 'PATCH',
          body: JSON.stringify(form)
        });
        toast('Category updated');
      } else {
        await api('/api/admin/categories', {
          method: 'POST',
          body: JSON.stringify(form)
        });
        toast('Category created');
      }
      setModalOpen(false);
      loadCategories();
    } catch (e) {
      toast(e.message || 'Failed to save category');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat) => {
    if (!window.confirm(`Delete category "${cat.name}"? Products in this category won't be deleted.`)) return;
    try {
      await api(`/api/admin/categories/${cat._id}`, { method: 'DELETE' });
      toast('Category deleted');
      loadCategories();
    } catch (e) {
      toast(e.message || 'Failed to delete category');
    }
  };

  return (
    <div className="admin-tab">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, color: '#fff' }}>Category Management</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
            Create categories with photos, then click "Manage Products" to add products directly to that category.
          </p>
        </div>
        <button className="btn" onClick={openCreate}>+ Add Category</button>
      </div>

      {loading ? (
        <p className="muted" style={{ padding: '32px', textAlign: 'center' }}>Loading categories...</p>
      ) : categories.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '40px 20px' }}>
          <p className="muted" style={{ marginBottom: '16px' }}>No categories yet. Create your first category to organize products.</p>
          <button className="btn" onClick={openCreate}>+ Create First Category</button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '16px' }}>
          {categories.map((cat) => (
            <div key={cat._id} style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ width: '100%', height: '150px', borderRadius: '10px', overflow: 'hidden', background: '#1c1c24', display: 'grid', placeItems: 'center' }}>
                {cat.image ? (
                  <img
                    src={resolveAssetUrl(cat.image)}
                    alt={cat.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <span className="muted" style={{ fontSize: '0.82rem' }}>No photo</span>
                )}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <strong style={{ fontSize: '1.05rem', color: '#fff' }}>{cat.name}</strong>
                  <span style={{
                    background: cat.active ? 'rgba(76,175,80,.2)' : 'rgba(244,67,54,.2)',
                    color: cat.active ? '#6ee787' : '#ff7b72',
                    padding: '3px 8px',
                    borderRadius: '10px',
                    fontSize: '0.7rem',
                    fontWeight: 700
                  }}>
                    {cat.active ? 'ACTIVE' : 'HIDDEN'}
                  </span>
                </div>
                <div className="muted" style={{ fontSize: '0.82rem', marginTop: '4px' }}>
                  {cat.productCount || 0} product(s) · {cat.gender || 'All'}
                </div>
                {cat.description && (
                  <p className="muted" style={{ fontSize: '0.82rem', margin: '6px 0 0', lineHeight: 1.4 }}>{cat.description}</p>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn small"
                  style={{ flex: 1 }}
                  onClick={() => onOpenProducts?.(cat.name)}
                >
                  Manage Products →
                </button>
                <button type="button" className="btn small ghost" onClick={() => openEdit(cat)}>Edit</button>
                <button
                  type="button"
                  className="btn small ghost"
                  style={{ color: '#ff7b72', borderColor: 'rgba(255,123,114,.35)' }}
                  onClick={() => handleDelete(cat)}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal" style={{ maxWidth: '540px', width: '94%' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <h2 style={{ margin: 0, color: '#fff' }}>{editing ? `Edit: ${editing.name}` : 'Create Category'}</h2>
              <button className="btn ghost small" onClick={() => setModalOpen(false)}>Close</button>
            </div>

            <div style={{ display: 'grid', gap: '12px' }}>
              <input
                type="text"
                placeholder="Category name (e.g. Pendants, Hoodies)"
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                style={inputStyle}
              />
              <input
                type="text"
                placeholder="Slug (auto-generated if empty)"
                value={form.slug}
                onChange={e => setForm({ ...form, slug: e.target.value })}
                style={inputStyle}
              />
              <textarea
                rows={2}
                placeholder="Short description (optional)"
                value={form.description}
                onChange={e => setForm({ ...form, description: e.target.value })}
                style={inputStyle}
              />
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="text"
                  placeholder="Category photo URL"
                  value={form.image}
                  onChange={e => setForm({ ...form, image: e.target.value })}
                  style={{ ...inputStyle, flex: 1, minWidth: '180px' }}
                />
                <label className="btn small ghost" style={{ cursor: 'pointer' }}>
                  {uploading ? 'Uploading...' : 'Upload Photo'}
                  <input type="file" accept="image/*" hidden onChange={e => handlePhotoUpload(e.target.files?.[0])} />
                </label>
              </div>
              {form.image && (
                <img
                  src={resolveAssetUrl(form.image)}
                  alt="Category preview"
                  style={{ width: '100%', maxHeight: '160px', objectFit: 'cover', borderRadius: '8px', border: '1px solid rgba(255,255,255,.15)' }}
                />
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', alignItems: 'center' }}>
                <select value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })} style={inputStyle}>
                  <option value="All">All Genders</option>
                  <option value="Men">Men</option>
                  <option value="Women">Women</option>
                  <option value="Unisex">Unisex</option>
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fff', fontSize: '0.9rem' }}>
                  <input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} style={{ width: '18px', height: '18px' }} />
                  Active in store
                </label>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button type="button" className="btn ghost" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="button" className="btn" disabled={saving} onClick={handleSave}>
                  {saving ? 'Saving...' : (editing ? 'Save Changes' : 'Create Category')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
