import { useState, useEffect, useCallback, useRef } from 'react';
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
  const [tableGroups, setTableGroups] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState('All');

  // Table Group modal state
  const [tgModalOpen, setTgModalOpen] = useState(false);
  const [tgEditing, setTgEditing] = useState(null);
  const [tgForm, setTgForm] = useState({ name: '', slug: '', description: '', image: '', order: 0, active: true });
  const [tgUploading, setTgUploading] = useState(false);
  const [tgSaving, setTgSaving] = useState(false);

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

  const onCategoriesChangeRef = useRef(onCategoriesChange);
  useEffect(() => {
    onCategoriesChangeRef.current = onCategoriesChange;
  }, [onCategoriesChange]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tgRes, catRes] = await Promise.all([
        api('/api/admin/table-groups').catch(() => ({ tableGroups: [] })),
        api('/api/admin/categories')
      ]);
      const tgList = tgRes.tableGroups || [];
      const catList = catRes.categories || [];
      setTableGroups(tgList);
      setCategories(catList);
      onCategoriesChangeRef.current?.(catList);
    } catch (e) {
      toast(e.message || 'Could not load table groups & categories');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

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

  // Build effective Table Group names (saved DB groups + Men/Women defaults)
  const groupNames = Array.from(new Set([
    ...tableGroups.map(g => g.name),
    'Men',
    'Women',
    ...categories.map(c => c.gender).filter(g => g && g !== 'All')
  ]));

  // Table Group CRUD
  const openTgCreate = () => {
    setTgEditing(null);
    setTgForm({ name: '', slug: '', description: '', image: '', order: tableGroups.length, active: true });
    setTgModalOpen(true);
  };

  const openTgEdit = (tg) => {
    setTgEditing(tg);
    setTgForm({
      name: tg.name || '',
      slug: tg.slug || '',
      description: tg.description || '',
      image: tg.image || '',
      order: tg.order ?? 0,
      active: tg.active !== false
    });
    setTgModalOpen(true);
  };

  const handleTgSave = async () => {
    if (!tgForm.name.trim()) {
      toast('Table group name is required');
      return;
    }
    setTgSaving(true);
    try {
      if (tgEditing?._id) {
        await api(`/api/admin/table-groups/${tgEditing._id}`, { method: 'PATCH', body: JSON.stringify(tgForm) });
        toast('Table group updated');
      } else {
        await api('/api/admin/table-groups', { method: 'POST', body: JSON.stringify(tgForm) });
        toast('Table group created');
      }
      setTgModalOpen(false);
      loadAll();
    } catch (e) {
      toast(e.message || 'Failed to save table group');
    } finally {
      setTgSaving(false);
    }
  };

  const handleTgDelete = async (tg) => {
    if (!window.confirm(`Delete table group "${tg.name}"? Categories and products inside won't be deleted.`)) return;
    try {
      await api(`/api/admin/table-groups/${tg._id}`, { method: 'DELETE' });
      toast('Table group deleted');
      if (selectedGroup === tg.name) setSelectedGroup('All');
      loadAll();
    } catch (e) {
      toast(e.message || 'Failed to delete table group');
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
      gender: selectedGroup === 'All' ? (groupNames[0] || 'Men') : selectedGroup,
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
      loadAll();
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
      loadAll();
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
      loadAll();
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
      loadAll();
    } catch (e) {
      toast(e.message || 'Failed to delete subcategory');
    }
  };

  const visibleCategories = selectedGroup === 'All'
    ? categories
    : categories.filter(c => String(c.gender || '').toLowerCase() === selectedGroup.toLowerCase() || c.gender === 'All');

  const handleSyncFromProducts = async () => {
    setSyncing(true);
    try {
      const res = await api('/api/admin/categories/sync-from-products', { method: 'POST' });
      toast(res.message || 'Synced from products');
      await loadAll();
    } catch (e) {
      toast(e.message || 'Could not sync from products');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="admin-tab">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, color: '#fff' }}>Table Group → Category → Subcategory</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
            Manage Table Groups (e.g. Men, Women), Categories inside them (Clothing, Accessories), and Subcategories (Tee, Shirt, Jeans, Ring, Chain).
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button className="btn ghost" disabled={syncing} onClick={handleSyncFromProducts}>
            {syncing ? 'Syncing...' : 'Sync from Products'}
          </button>
          <button className="btn ghost" onClick={openTgCreate}>+ Add Table Group</button>
          <button className="btn" onClick={openCreate}>+ Add Category</button>
          <button
            className="btn ghost"
            onClick={() => {
              const target = visibleCategories[0] || categories[0];
              if (!target) {
                toast('Create a Category first before adding a Subcategory');
                return;
              }
              openSubCreate(target);
            }}
          >
            + Add Subcategory
          </button>
        </div>
      </div>

      {/* Saved Table Groups row */}
      {tableGroups.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px', marginBottom: '18px' }}>
          {tableGroups.map(tg => (
            <div key={tg._id} style={{ ...cardStyle, padding: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                {tg.image ? (
                  <img src={resolveAssetUrl(tg.image)} alt="" style={{ width: '40px', height: '40px', borderRadius: '8px', objectFit: 'cover', flexShrink: 0 }} />
                ) : (
                  <div style={{ width: '40px', height: '40px', borderRadius: '8px', background: '#1c1c24', display: 'grid', placeItems: 'center', fontSize: '0.72rem', color: '#888', flexShrink: 0 }}>IMG</div>
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: '#fff', fontSize: '0.95rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tg.name}</div>
                  <div className="muted" style={{ fontSize: '0.74rem' }}>{tg.categoryCount || 0} cat · {tg.productCount || 0} prod</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                <button type="button" className="btn small ghost" style={{ padding: '4px 8px', minHeight: '26px', fontSize: '0.68rem' }} onClick={() => openTgEdit(tg)}>Edit</button>
                <button type="button" className="btn small ghost" style={{ padding: '4px 8px', minHeight: '26px', fontSize: '0.68rem', color: '#ff7b72' }} onClick={() => handleTgDelete(tg)}>×</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Table Group filter pills */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
        {['All', ...groupNames].map(g => (
          <button
            key={g}
            type="button"
            className={`btn small ${selectedGroup === g ? '' : 'ghost'}`}
            onClick={() => setSelectedGroup(g)}
          >
            {g}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="muted" style={{ padding: '32px', textAlign: 'center' }}>Loading...</p>
      ) : visibleCategories.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '40px 20px' }}>
          <p className="muted" style={{ marginBottom: '16px' }}>
            No categories saved for {selectedGroup} yet. Click <strong>Sync from Products</strong> to import existing categories &amp; subcategories from your products.
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="btn" disabled={syncing} onClick={handleSyncFromProducts}>
              {syncing ? 'Syncing...' : 'Sync from Products'}
            </button>
            <button className="btn ghost" onClick={openCreate}>+ Create Category</button>
          </div>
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
                    <p className="muted" style={{ fontSize: '0.78rem', margin: '2px 0' }}>No subcategories yet (e.g. Tee, Shirt, Jeans).</p>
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

      {/* Create / Edit Table Group Modal */}
      {tgModalOpen && (
        <div className="modal-overlay" onClick={() => setTgModalOpen(false)}>
          <div className="modal" style={{ maxWidth: '500px', width: '94%' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <h2 style={{ margin: 0, color: '#fff' }}>{tgEditing ? `Edit Table Group: ${tgEditing.name}` : 'Create Table Group'}</h2>
              <button className="btn ghost small" onClick={() => setTgModalOpen(false)}>Close</button>
            </div>
            <div style={{ display: 'grid', gap: '12px' }}>
              <input type="text" placeholder="Table group name (e.g. Men, Women, Kids)" value={tgForm.name} onChange={e => setTgForm({ ...tgForm, name: e.target.value })} style={inputStyle} />
              <input type="text" placeholder="Slug (auto-generated if empty)" value={tgForm.slug} onChange={e => setTgForm({ ...tgForm, slug: e.target.value })} style={inputStyle} />
              <input type="number" placeholder="Display order (0, 1, 2...)" value={tgForm.order} onChange={e => setTgForm({ ...tgForm, order: parseInt(e.target.value, 10) || 0 })} style={inputStyle} />
              <textarea rows={2} placeholder="Short description (optional)" value={tgForm.description} onChange={e => setTgForm({ ...tgForm, description: e.target.value })} style={inputStyle} />
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <input type="text" placeholder="Cover photo URL" value={tgForm.image} onChange={e => setTgForm({ ...tgForm, image: e.target.value })} style={{ ...inputStyle, flex: 1, minWidth: '180px' }} />
                <label className="btn small ghost" style={{ cursor: 'pointer' }}>
                  {tgUploading ? 'Uploading...' : 'Upload Photo'}
                  <input type="file" accept="image/*" hidden onChange={e => uploadPhoto(e.target.files?.[0], (url) => setTgForm(prev => ({ ...prev, image: url })), setTgUploading)} />
                </label>
              </div>
              {tgForm.image && <img src={resolveAssetUrl(tgForm.image)} alt="Preview" style={{ width: '100%', maxHeight: '140px', objectFit: 'cover', borderRadius: '8px' }} />}
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fff', fontSize: '0.9rem' }}>
                <input type="checkbox" checked={tgForm.active} onChange={e => setTgForm({ ...tgForm, active: e.target.checked })} style={{ width: '18px', height: '18px' }} />
                Active on homepage
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn ghost" onClick={() => setTgModalOpen(false)}>Cancel</button>
                <button type="button" className="btn" disabled={tgSaving} onClick={handleTgSave}>{tgSaving ? 'Saving...' : 'Save Table Group'}</button>
              </div>
            </div>
          </div>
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
                {groupNames.map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
                <option value="All">All Table Groups</option>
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
              {!subEditing && categories.length > 0 && (
                <select
                  value={subParent._id}
                  onChange={e => {
                    const found = categories.find(c => c._id === e.target.value);
                    if (found) setSubParent(found);
                  }}
                  style={inputStyle}
                >
                  {categories.map(c => (
                    <option key={c._id} value={c._id}>
                      {c.gender || 'All'} → {c.name}
                    </option>
                  ))}
                </select>
              )}
              <input type="text" placeholder="Subcategory name (e.g. Tee, Shirt, Jeans, Ring, Chain)" value={subForm.name} onChange={e => setSubForm({ ...subForm, name: e.target.value })} style={inputStyle} />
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
