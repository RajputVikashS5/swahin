import { useState, useRef, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useStore } from '../context/StoreContext.jsx';
import { money, toast, resolveAssetUrl } from '../utils/index';
import '../styles/filters.css';

const SORT_OPTIONS = [
  { value: 'featured', label: 'Featured' },
  { value: 'newest', label: 'Newest' },
  { value: 'best', label: 'Best Selling' },
  { value: 'low', label: 'Price: Low to High' },
  { value: 'high', label: 'Price: High to Low' },
];

function SortDropdown({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const current = SORT_OPTIONS.find((o) => o.value === value) || SORT_OPTIONS[0];

  return (
    <div className={`swah-sort${open ? ' open' : ''}`} ref={wrapRef}>
      <button
        type="button"
        className="swah-sort-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="swah-sort-label">Sort:</span>
        <span className="swah-sort-value">{current.label}</span>
        <svg className="swah-sort-chevron" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ul className="swah-sort-menu" role="listbox">
          {SORT_OPTIONS.map((opt) => {
            const active = opt.value === value;
            return (
              <li key={opt.value} role="option" aria-selected={active}>
                <button
                  type="button"
                  className={`swah-sort-option${active ? ' active' : ''}`}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <span>{opt.label}</span>
                  {active && <span className="swah-sort-check" aria-hidden="true">✓</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function ProductsPage() {
  const { products: allItems, loading, addToCart: storeAddToCart } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const category = searchParams.get('category');
  const subcategory = searchParams.get('subcategory');
  const gender = searchParams.get('gender');
  const type = searchParams.get('type');
  const q = searchParams.get('q');
  const sort = searchParams.get('sort') || 'featured';

  // Build real dynamic filter lists from active products
  const dynamicCategories = [...new Set(allItems.map((p) => String(p.category || '').trim()).filter(Boolean))].sort();
  const dynamicSubcategories = [
    ...new Set(
      allItems
        .filter((p) => !category || String(p.category || '').toLowerCase() === category.toLowerCase())
        .map((p) => String(p.subcategory || '').trim())
        .filter(Boolean)
    ),
  ].sort();

  // Derive the filtered/sorted list from allItems + current query params.
  let items = allItems.filter((p) => {
    if (category && String(p.category).toLowerCase() !== category.toLowerCase()) return false;
    if (subcategory && String(p.subcategory).toLowerCase() !== subcategory.toLowerCase()) return false;
    if (gender && gender !== 'All') {
      const pg = String(p.gender || '').toLowerCase();
      if (pg !== gender.toLowerCase() && pg !== 'unisex') return false;
    }
    if (type && String(p.productType || '').toLowerCase() !== type.toLowerCase()) return false;
    if (q) {
      const ql = q.toLowerCase();
      return [p.name, p.category, p.subcategory, p.productType].some((v) =>
        String(v ?? '').toLowerCase().includes(ql),
      );
    }
    return true;
  });

  if (sort === 'low') items = [...items].sort((a, b) => a.price - b.price);
  if (sort === 'high') items = [...items].sort((a, b) => b.price - a.price);
  if (sort === 'newest')
    items = [...items.filter((p) => (p.badges || []).includes('New Arrival')), ...items.filter((p) => !(p.badges || []).includes('New Arrival'))];
  if (sort === 'best')
    items = [...items.filter((p) => (p.badges || []).includes('Bestseller')), ...items.filter((p) => !(p.badges || []).includes('Bestseller'))];

  const updateParam = (key, value) => {
    const params = new URLSearchParams(searchParams);
    if (!value) params.delete(key);
    else params.set(key, value);
    if (key === 'category') params.delete('subcategory');
    setSearchParams(params, { replace: true });
  };

  const clearFilters = () => {
    const params = new URLSearchParams();
    if (sort !== 'featured') params.set('sort', sort);
    setSearchParams(params, { replace: true });
  };

  const setSort = (value) => {
    const params = new URLSearchParams(searchParams);
    if (value === 'featured') params.delete('sort');
    else params.set('sort', value);
    setSearchParams(params, { replace: true });
  };

  const hasFilters = Boolean(category || subcategory || gender || type || q);

  const addToCart = async (p) => {
    try {
      await storeAddToCart(p.id, p.sizes?.[0] || '', p.colors?.[0] || '', 1, p.variants?.[0]?.sku || '');
      toast('Added to bag');
    } catch (e) {
      toast(e.message || 'Could not add to bag');
    }
  };

  const title = type || subcategory || category || gender || (q ? 'SEARCH RESULTS' : 'SHOP ALL');
  const subtitle = q
    ? `Results for “${q}”`
    : type
      ? `Explore ${type}`
      : subcategory
        ? `Explore ${subcategory}`
        : gender
          ? `Explore the ${gender} collection`
          : 'Find your next everyday essential.';

  if (loading) return <div className="loading">Loading products…</div>;

  return (
    <main>
      <section className="page-top">
        <span className="eyebrow">The full collection</span>
        <h1 id="listingTitle">{title}</h1>
        <p className="muted" id="listingSubtitle">{subtitle}</p>
      </section>

      <div className="toolbar swah-toolbar">
        <span className="swah-result-pill" id="resultCount">
          <strong>{items.length}</strong> {items.length === 1 ? 'product' : 'products'}
        </span>
        <SortDropdown value={sort} onChange={setSort} />
      </div>

      <div className="listing-layout">
        <aside className="filters swah-filters-card" id="filters">
          <div className="swah-filters-head">
            <h3>FILTERS</h3>
            {hasFilters && (
              <button type="button" className="swah-filters-clear" onClick={clearFilters}>
                Clear all
              </button>
            )}
          </div>

          <div className="swah-filter-group">
            <span className="swah-filter-title">Gender</span>
            <div className="swah-filter-pills">
              {['All', 'Men', 'Women'].map((g) => {
                const active = g === 'All' ? !gender : String(gender).toLowerCase() === g.toLowerCase();
                return (
                  <button
                    key={g}
                    type="button"
                    className={`swah-filter-pill${active ? ' active' : ''}`}
                    onClick={() => updateParam('gender', g === 'All' ? '' : g)}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>

          {dynamicCategories.length > 0 && (
            <div className="swah-filter-group">
              <span className="swah-filter-title">Category</span>
              <div className="swah-filter-pills">
                {dynamicCategories.map((c) => {
                  const active = Boolean(category && category.toLowerCase() === c.toLowerCase());
                  return (
                    <button
                      key={c}
                      type="button"
                      className={`swah-filter-pill${active ? ' active' : ''}`}
                      onClick={() => updateParam('category', active ? '' : c)}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {dynamicSubcategories.length > 0 && (
            <div className="swah-filter-group">
              <span className="swah-filter-title">Subcategory</span>
              <div className="swah-filter-pills">
                {dynamicSubcategories.map((sub) => {
                  const active = Boolean(subcategory && subcategory.toLowerCase() === sub.toLowerCase());
                  return (
                    <button
                      key={sub}
                      type="button"
                      className={`swah-filter-pill${active ? ' active' : ''}`}
                      onClick={() => updateParam('subcategory', active ? '' : sub)}
                    >
                      {sub}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        <div className="product-grid" id="listingProducts">
          {items.length === 0 && (
            <div className="empty">
              <p style={{ margin: '0 0 12px' }}>No products found matching your filters.</p>
              {hasFilters && (
                <button type="button" className="btn small ghost" onClick={clearFilters}>
                  Reset filters
                </button>
              )}
            </div>
          )}
          {items.map((p) => {
            const images = (Array.isArray(p.images) ? p.images : []).filter(Boolean);
            const src = resolveAssetUrl(images[0]) || '/assets/banners/hero-banner.jpg';
            return (
              <article key={p.id} className="product-card">
                <div className="product-image">
                  <Link to={`/products/${p.id}`}>
                    <img loading="lazy" src={src} alt={p.name || 'Product'} />
                  </Link>
                  {p.badges?.[0] ? <span className="badge">{p.badges[0]}</span> : null}
                  <button className="btn small quick-add" onClick={() => addToCart(p)}>Quick add +</button>
                </div>
                <div className="product-info">
                  <Link to={`/products/${p.id}`}>
                    <h3>{p.name || 'Product'}</h3>
                  </Link>
                  <span className="product-rating">★</span>
                  <span className="price">{money(p.price)}</span>
                  {p.originalPrice ? <span className="old-price">{money(p.originalPrice)}</span> : null}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </main>
  );
}
