import { useSearchParams, Link } from 'react-router-dom';
import { useStore } from '../context/StoreContext.jsx';
import { money, toast, resolveAssetUrl } from '../utils/index';

export default function ProductsPage() {
  const { products: allItems, loading, addToCart: storeAddToCart } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const category = searchParams.get('category');
  const subcategory = searchParams.get('subcategory');
  const gender = searchParams.get('gender');
  const type = searchParams.get('type');
  const q = searchParams.get('q');
  const sort = searchParams.get('sort') || 'featured';

  // Derive the filtered/sorted list from allItems + current query params.
  let items = allItems.filter((p) => {
    if (category && String(p.category).toLowerCase() !== category.toLowerCase()) return false;
    if (subcategory && String(p.subcategory).toLowerCase() !== subcategory.toLowerCase()) return false;
    if (gender && String(p.gender).toLowerCase() !== gender.toLowerCase()) return false;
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

  const setSort = (value) => {
    const params = new URLSearchParams(searchParams);
    if (value === 'featured') params.delete('sort');
    else params.set('sort', value);
    setSearchParams(params, { replace: true });
  };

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
        <div className="breadcrumbs">
          <Link to="/">Home</Link> / Shop
        </div>
        <span className="eyebrow">The full collection</span>
        <h1 id="listingTitle">{title}</h1>
        <p className="muted" id="listingSubtitle">{subtitle}</p>
      </section>

      <div className="toolbar">
        <span className="muted" id="resultCount">{items.length} products</span>
        <select
          id="sortSelect"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="featured">Featured</option>
          <option value="newest">Newest</option>
          <option value="best">Best Selling</option>
          <option value="low">Price: Low to High</option>
          <option value="high">Price: High to Low</option>
        </select>
      </div>

      <div className="listing-layout">
        <aside className="filters" id="filters">
          <h3>FILTERS</h3>
          <div className="filter-group">
            <strong>Category</strong>
            {['Clothing', 'Accessories'].map((c) => (
              <label key={c}>
                <input
                  type="checkbox"
                  checked={category?.toLowerCase() === c.toLowerCase()}
                  onChange={(e) => {
                    const params = new URLSearchParams(searchParams);
                    if (e.target.checked) params.set('category', c);
                    else params.delete('category');
                    setSearchParams(params);
                  }}
                />{' '}
                {c}
              </label>
            ))}
          </div>
        </aside>

        <div className="product-grid" id="listingProducts">
          {items.length === 0 && <div className="empty">No products found. Try changing your filters.</div>}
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
