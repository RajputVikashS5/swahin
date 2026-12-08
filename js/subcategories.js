document.addEventListener('DOMContentLoaded',async()=>{
  const grid=document.querySelector('[data-subcategories]');
  if(!grid)return;
  const group=grid.dataset.subcategories;
  try{
    const response=await fetch('/api/storefront');
    if(!response.ok)throw new Error('Could not load categories');
    const data=await response.json();
    const fallback={
      Clothing:['T-Shirts','Hoodies','Pants','Tops','Jeans','Socks'],
      Accessories:['Pendants','Necklaces','Rings','Earrings','Bracelets','Chains']
    };
    const items=data.settings?.subcategories?.[group]||fallback[group]||[];
    grid.innerHTML=items.map(item=>{
      const name=typeof item==='string'?item:item.name;
      const description=typeof item==='string'?'Discover pieces':(item.description||'Discover pieces');
      const url='products.html?category='+encodeURIComponent(group)+'&subcategory='+encodeURIComponent(name);
      return `<a class="subcat" href="${url}"><span class="eyebrow">Explore edit</span><h3>${String(name).toUpperCase()}</h3><span class="muted">${description} ↗</span></a>`;
    }).join('')||'<p class="muted">New collections coming soon.</p>';
  }catch(error){console.error(error);}
});