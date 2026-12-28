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
  const [genderFilter, setGenderFilter] = useState('All');

  // Category modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', slug: '', description: '', image: '', gender: 'Men', active: true });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Subcategory modal state
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subParent, setSubParent] = useState(null);
  const [subEditing, setSubEditing] = useState(null);
  const [subForm, setSubForm] = useState({ name: '', slug: '', description: '', image: '', active: true });
  const [subUploading, setSubUploading] = useState(false);
  const [subSaving, setSubSaving] = useState(false);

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

  const uploadPhoto = async (file, setUrl, setBusy) => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await fetch('/api/admin/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setUrl(data.url);
      toast(`Photo uploaded (${data.storage === 'imagekit' ? 'ImageKit' : 'local'})`);
    } catch (e) {
      toast(e.message || 'Photo upload failed');
    } finally {
      setBusy(false);
    }
  };

  // Category CRUD
  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      slug: '',
      description: '',
      image: '',
      gender: genderFilter === 'All' ? 'Men' : genderFilter,
      active: true
    });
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

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast('Category name is required');
      return;
    }
    setSaving(true);
    try {
      if (editing?._id) {
        await api(`/api/admin/categories/${editing._id}`, { method: 'PATCH', body: JSON.stringify(form) });
        toast('Category updated');
      } else {
        await api('/api/admin/categories', { method: 'POST', body: JSON.stringify(form) });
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
    if (!window.confirm(`Delete category "${cat.name}" (${cat.gender})? Products won't be deleted.`)) return;
    try {
      await api(`/api/admin/categories/${cat._id}`, { method: 'DELETE' });
      toast('Category deleted');
      loadCategories();
    } catch (e) {
      toast(e.message || 'Failed to delete category');
    }
  };

  // Subcategory CRUD
  const openSubCreate = (cat) => {
    setSubParent(cat);
    setSubEditing(null);
    setSubForm({ name: '', slug: '', description: '', image: '', active: true });
    setSubModalOpen(true);
  };

  const openSubEdit = (cat, sub) => {
    setSubParent(cat);
    setSubEditing(sub);
    setSubForm({
      name: sub.name || '',
      slug: sub.slug || '',
      description: sub.description || '',
      image: sub.image || '',
      active: sub.active !== false
    });
    setSubModalOpen(true);
  };

  const handleSubSave = async () => {
    if (!subParent || !subForm.name.trim()) {
      toast('Subcategory name is required');
      return;
    }
    setSubSaving(true);
    try {
      if (subEditing?._id) {
        await api(`/api/admin/categories/${subParent._id}/subcategories/${subEditing._id}`, {
          method: 'PATCH',
          body: JSON.stringify(subForm)
        });
        toast('Subcategory updated');
      } else {
        await api(`/api/admin/categories/${subParent._id}/subcategories`, {
          method: 'POST',
          body: JSON.stringify(subForm)
        });
        toast('Subcategory added');
      }
      setSubModalOpen(false);
      loadCategories();
    } catch (e) {
      toast(e.message || 'Failed to save subcategory');
    } finally {
      setSubSaving(false);
    }
  };

  const handleSubDelete = async (cat, sub) => {
    if (!window.confirm(`Delete subcategory "${sub.name}" from ${cat.name}?`)) return;
    try {
      await api(`/api/admin/categories/${cat._id}/subcategories/${sub._id}`, { method: 'DELETE' });
      toast('Subcategory deleted');
      loadCategories();
    } catch (e) {
      toast(e.message || 'Failed to delete subcategory');
    }
  };

  const visibleCategories = genderFilter === 'All'
    ? categories
    : categories.filter(c => c.gender === genderFilter || c.gender === 'All');

  return (
    <div className="admin-tab">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, color: '#fff' }}>Gender → Category → Subcategory</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
            Create categories under Men / Women (e.g. Clothing, Accessories), add subcategories (e.g. Tee, Jeans, Ring, Chain), and open products directly.
          </p>
        </div>
        <button className="btn" onClick={openCreate}>+ Add Category</button>
      </div>

      {/* Gender filter pills */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
        {['All', 'Men', 'Women', 'Unisex'].map(g => (
          <button
            key={g}
            type="button"
            className={`btn small ${genderFilter === g ? '' : 'ghost'}`}
            onClick={() => setGenderFilter(g)}
          >
            {g === 'Men' ? 'Men (Male)' : g === 'Women' ? 'Women (Female)' : g}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="muted" style={{ padding: '32px', textAlign: 'center' }}>Loading categories...</p>
      ) : visibleCategories.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '40px 20px' }}>
          <p className="muted" style={{ marginBottom: '16px' }}>No categories found for {genderFilter}.</p>
          <button className="btn" onClick={openCreate}>+ Create Category</button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px' }}>
          {visibleCategories.map((cat) => {
            const subs = Array.isArray(cat.subcategoryItems) ? cat.subcategoryItems : [];
            return (
              <div key={cat._id} style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ width: '100%', height: '140px', borderRadius: '10px', overflow: 'hidden', background: '#1c1c24', display: 'grid', placeItems: 'center' }}>
                  {cat.image ? (
                    <img src={resolveAssetUrl(cat.image)} alt={cat.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <span className="muted" style={{ fontSize: '0.82rem' }}>No photo</span>
                  )}
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <strong style={{ fontSize: '1.08rem', color: '#fff' }}>{cat.name}</strong>
                    <span style={{
                      background: 'rgba(182,255,0,.16)',
                      color: '#b6ff00',
                      padding: '3px 8px',
                      borderRadius: '10px',
                      fontSize: '0.7rem',
                      fontWeight: 700
                    }}>
                      {cat.gender || 'All'}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: '0.8rem', marginTop: '4px' }}>
                    {cat.productCount || 0} product(s) · {subs.length} subcategor{subs.length === 1 ? 'y' : 'ies'}
                  </div>
                </div>

                {/* Subcategories list */}
                <div style={{ borderTop: '1px solid rgba(255,255,255,.1)', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.76rem', color: '#b4b4c0', fontWeight: 600, textTransform: 'uppercase' }}>Subcategories</span>
                    <button type="button" className="btn small ghost" style={{ padding: '4px 9px', minHeight: '28px', fontSize: '0.7rem' }} onClick={() => openSubCreate(cat)}>
                      + Subcategory
                    </button>
                  </div>
                  {subs.length === 0 ? (
                    <p className="muted" style={{ fontSize: '0.78rem', margin: '2px 0' }}>No subcategories yet (e.g. Tee, Jeans, Ring, Chain).</p>
                  ) : (
                    subs.map(sub => (
                      <div
                        key={sub._id || sub.name}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
                          padding: '6px 8px', borderRadius: '8px', background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                          {sub.image ? (
                            <img src={resolveAssetUrl(sub.image)} alt="" style={{ width: '28px', height: '28px', borderRadius: '6px', objectFit: 'cover', flexShrink: 0 }} />
                          ) : (
                            <div style={{ width: '28px', height: '28px', borderRadius: '6px', background: '#262630', flexShrink: 0 }} />
                          )}
                          <span style={{ fontSize: '0.84rem', color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub.name}</span>
                        </div>
                        <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                          <button type="button" className="btn small ghost" style={{ padding: '3px 7px', minHeight: '26px', fontSize: '0.68rem' }} onClick={() => onOpenProducts?.(cat.name, sub.name, cat.gender)}>
                            Products →
                          </button>
                          <button type="button" className="btn small ghost" style={{ padding: '3px 7px', minHeight: '26px', fontSize: '0.68rem' }} onClick={() => openSubEdit(cat, sub)}>
                            Edit
                          </button>
                          <button type="button" className="btn small ghost" style={{ padding: '3px 7px', minHeight: '26px', fontSize: '0.68rem', color: '#ff7b72' }} onClick={() => handleSubDelete(cat, sub)}>
                            ×
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '6px' }}>
                  <button type="button" className="btn small" style={{ flex: 1 }} onClick={() => onOpenProducts?.(cat.name, '', cat.gender)}>
                    Manage Products →
                  </button>
                  <button type="button" className="btn small ghost" onClick={() => openEdit(cat)}>Edit</button>
                  <button type="button" className="btn small ghost" style={{ color: '#ff7b72', borderColor: 'rgba(255,123,114,.35)' }} onClick={() => handleDelete(cat)}>
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Category Modal */}
      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal" style={{ maxWidth: '520px', width: '94%' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <h2 style={{ margin: 0, color: '#fff' }}>{editing ? `Edit: ${editing.name}` : 'Create Category'}</h2>
              <button className="btn ghost small" onClick={() => setModalOpen(false)}>Close</button>
            </div>
            <div style={{ display: 'grid', gap: '12px' }}>
              <select value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })} style={inputStyle}>
                <option value="Men">Men (Male)</option>
                <option value="Women">Women (Female)</option>
                <option value="Unisex">Unisex</option>
                <option value="All">All Genders</option>
              </select>
              <input type="text" placeholder="Category name (e.g. Clothing, Accessories)" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} style={inputStyle} />
              <input type="text" placeholder="Slug (auto-generated if empty)" value={form.slug} onChange={e => setForm({ ...form, slug: e.target.value })} style={inputStyle} />
              <textarea rows={2} placeholder="Short description (optional)" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} style={inputStyle} />
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <input type="text" placeholder="Category photo URL" value={form.image} onChange={e => setForm({ ...form, image: e.target.value })} style={{ ...inputStyle, flex: 1, minWidth: '180px' }} />
                <label className="btn small ghost" style={{ cursor: 'pointer' }}>
                  {uploading ? 'Uploading...' : 'Upload Photo'}
                  <input type="file" accept="image/*" hidden onChange={e => uploadPhoto(e.target.files?.[0], (url) => setForm(prev => ({ ...prev, image: url })), setUploading)} />
                </label>
              </div>
              {form.image && <img src={resolveAssetUrl(form.image)} alt="Preview" style={{ width: '100%', maxHeight: '150px', objectFit: 'cover', borderRadius: '8px' }} />}
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fff', fontSize: '0.9rem' }}>
                <input type="checkbox" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} style={{ width: '18px', height: '18px' }} />
                Active in store
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn ghost" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="button" className="btn" disabled={saving} onClick={handleSave}>{saving ? 'Saving...' : 'Save Category'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Subcategory Modal */}
      {subModalOpen && subParent && (
        <div className="modal-overlay" onClick={() => setSubModalOpen(false)}>
          <div className="modal" style={{ maxWidth: '500px', width: '94%' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <h2 style={{ margin: 0, color: '#fff' }}>{subEditing ? `Edit ${subEditing.name}` : `Add Subcategory to ${subParent.name}`}</h2>
              <button className="btn ghost small" onClick={() => setSubModalOpen(false)}>Close</button>
            </div>
            <div style={{ display: 'grid', gap: '12px' }}>
              <input type="text" placeholder="Subcategory name (e.g. Tee, Jeans, Ring, Chain)" value={subForm.name} onChange={e => setSubForm({ ...subForm, name: e.target.value })} style={inputStyle} />
              <textarea rows={2} placeholder="Short description (optional)" value={subForm.description} onChange={e => setSubForm({ ...subForm, description: e.target.value })} style={inputStyle} />
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <input type="text" placeholder="Subcategory photo URL" value={subForm.image} onChange={e => setSubForm({ ...subForm, image: e.target.value })} style={{ ...inputStyle, flex: 1, minWidth: '180px' }} />
                <label className="btn small ghost" style={{ cursor: 'pointer' }}>
                  {subUploading ? 'Uploading...' : 'Upload Photo'}
                  <input type="file" accept="image/*" hidden onChange={e => uploadPhoto(e.target.files?.[0], (url) => setSubForm(prev => ({ ...prev, image: url })), setSubUploading)} />
                </label>
              </div>
              {subForm.image && <img src={resolveAssetUrl(subForm.image)} alt="Preview" style={{ width: '100%', maxHeight: '140px', objectFit: 'cover', borderRadius: '8px' }} />}
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fff', fontSize: '0.9rem' }}>
                <input type="checkbox" checked={subForm.active} onChange={e => setSubForm({ ...subForm, active: e.target.checked })} style={{ width: '18px', height: '18px' }} />
                Active in store
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn ghost" onClick={() => setSubModalOpen(false)}>Cancel</button>
                <button type="button" className="btn" disabled={subSaving} onClick={handleSubSave}>{subSaving ? 'Saving...' : 'Save Subcategory'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
