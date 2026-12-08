let state={products:[],settings:{},coupons:[],reviews:[],orders:[]};
let catalogSearchQuery='',storeCategorySearchQuery='',orderSearchQuery='',clothingSubcategorySearchQuery='',accessoriesSubcategorySearchQuery='';
const $=s=>document.querySelector(s), money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(Number(n)||0), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(url,opts={}){const r=await fetch(url,{...opts,headers:{'Content-Type':'application/json',...(opts.headers||{})}});let d={};try{d=await r.json()}catch{}if(!r.ok)throw Error(d.error||'Something went wrong');return d}
function toast(s){const t=$('#adminToast');t.textContent=s;t.style.display='block';setTimeout(()=>t.style.display='none',2400)}
function showDashboard(){ $('#loginPanel').hidden=true;$('#dashboard').hidden=false;$('#logoutBtn').hidden=false;renderAll() }
async function load(){state=await api('/api/admin/data');showDashboard()}
// Admin is a Google account on the ADMIN_GOOGLE_EMAILS allowlist. Check the session first,
// then either open the dashboard (authorized) or show the Google sign-in button.
async function initAdmin(){
  let user=null;
  try{const r=await fetch('/api/auth/me');user=(await r.json()).user;}catch(e){user=null;}
  if(user&&user.isAdmin){
    try{state=await api('/api/admin/data');showDashboard();return;}catch(x){/* fall through to login */}
  }
  $('#loginPanel').hidden=false;$('#dashboard').hidden=true;$('#logoutBtn').hidden=true;
  const note=$('#adminStatusNote');
  if(user&&!user.isAdmin){
    note.hidden=false;
    note.innerHTML=`Signed in as <strong>${esc(user.email||user.name||'')}</strong>, but this Google account is not on the admin allowlist. Add it to <code>ADMIN_GOOGLE_EMAILS</code> in .env, or <a href="/api/auth/logout" style="color:var(--neon)">switch account</a>.`;
  }else{
    note.hidden=true;
  }
  // Point the Google button back at the admin panel.
  $('#googleAdminBtn').href='/api/auth/google?next=admin.html';
}
$('#logoutBtn').addEventListener('click',async()=>{await api('/api/auth/logout',{method:'POST'});location.reload()});
initAdmin();
$('#adminProductSearch')?.addEventListener('input',applyAdminProductSearch);
$('#catalogSearch')?.addEventListener('input',e=>{catalogSearchQuery=e.target.value.trim().toLowerCase();renderCatalogEditor()});
$('#storeCategorySearch')?.addEventListener('input',e=>{collectStoreCategories();storeCategorySearchQuery=e.target.value.trim().toLowerCase();renderStoreCategories()});
$('#clothingSubcategorySearch')?.addEventListener('input',e=>{collectSubcategories();clothingSubcategorySearchQuery=e.target.value.trim().toLowerCase();renderSubcategoryEditors()});
$('#accessoriesSubcategorySearch')?.addEventListener('input',e=>{collectSubcategories();accessoriesSubcategorySearchQuery=e.target.value.trim().toLowerCase();renderSubcategoryEditors()});
$('#adminOrderSearch')?.addEventListener('input',e=>{orderSearchQuery=e.target.value.trim().toLowerCase();renderOrders()});
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x===b));document.querySelectorAll('.admin-pane').forEach(x=>x.classList.toggle('active',x.id==='pane-'+b.dataset.tab))}));
function renderAll(){state.settings.catalog ||= {Men:{Clothing:["Tee","Shirt","Jeans","Socks","Jacket","Hoodie"],Accessories:["Pendants","Belts","Rings","Bracelets","Jeans Chain"]},Women:{Clothing:["Tees","Tops","Shirts","Jeans","Kurti","Skirt","Scarf","Pants","Socks","Jackets","Sweatshirts","Zipper","Coat"],Accessories:["Earrings","Rings","Bracelets","Pendants","Waistchains","Anklets"],"Under Garments":["Bra","Panties","Sets"]}};renderProducts();renderAppearance();renderShipping();renderCoupons();renderReviews();renderOrders();renderCustomers()}
function applyAdminProductSearch(){const input=$('#adminProductSearch');if(!input)return;const q=input.value.trim().toLowerCase();let shown=0;document.querySelectorAll('#productEditor [data-product]').forEach(card=>{const p=state.products[Number(card.dataset.product)]||{};const hay=[p.name,p.id,p.slug,p.gender,p.category,p.subcategory,p.productType].map(v=>String(v||'')).join(' ').toLowerCase();const match=!q||hay.includes(q);card.hidden=!match;if(match)shown++});const count=$('#adminProductSearchCount');if(count)count.textContent=q?`${shown} of ${state.products.length} products`:`${state.products.length} products`}
function renderProducts(){ $('#productEditor').innerHTML=state.products.map((p,i)=>`<article class="editor-card" data-product="${i}"><div class="admin-section-head"><strong>${esc(p.name||'New product')}</strong><button class="danger" onclick="removeProduct(${i})">Remove</button></div><div class="editor-grid"><div><label>Product name</label><input data-k="name" value="${esc(p.name)}"><label>Product ID</label><input data-k="id" value="${esc(p.id)}"><label>Slug</label><input data-k="slug" value="${esc(p.slug)}"></div><div><label>Selling price (₹)</label><input data-k="price" type="number" min="0" step="0.01" value="${Number(p.price)||0}"><label>Purchase cost (₹) — used for profit reports</label><input data-k="costPrice" type="number" min="0" step="0.01" placeholder="Enter product buying cost" value="${p.costPrice===null||p.costPrice===undefined?'':Number(p.costPrice)}"><label>Quantity in stock</label><input data-k="stockQuantity" type="number" min="0" step="1" value="${Number.isFinite(Number(p.stockQuantity))?Number(p.stockQuantity):0}"><label>Original price (₹)</label><input data-k="originalPrice" type="number" value="${Number(p.originalPrice)||0}"><label>Gender</label><select data-k="gender"><option value="Men" ${p.gender!=='Women'?'selected':''}>Men</option><option value="Women" ${p.gender==='Women'?'selected':''}>Women</option></select><label>Category</label><select data-k="category">${Object.keys(state.settings.catalog?.[p.gender]||{}).map(c=>`<option value="${esc(c)}" ${p.category===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div><div><label>Subcategory</label><select data-k="subcategory">${(state.settings.catalog?.[p.gender]?.[p.category]||[]).map(v=>`<option value="${esc(v)}" ${p.subcategory===v?'selected':''}>${esc(v)}</option>`).join('')}</select><label>Product type</label><select data-k="productType">${(state.settings.catalogTypes?.[p.gender]?.[p.category]?.[p.subcategory]||[]).map(v=>`<option value="${esc(v)}" ${p.productType===v?'selected':''}>${esc(v)}</option>`).join('')}</select><label>Sizes (comma separated)</label><input data-k="sizes" value="${esc((p.sizes||[]).join(', '))}"><label>Colours (comma separated)</label><input data-k="colors" value="${esc((p.colors||[]).join(', '))}"></div></div><label>Gallery image URLs (comma separated)</label><input data-k="images" value="${esc((p.images||[]).join(', '))}"><label>Choose multiple product images</label><input type="file" accept="image/*" multiple onchange="uploadProductImages(${i},this)"><label>Rating (0–5)</label><input data-k="rating" type="number" min="0" max="5" step="0.1" value="${Number(p.rating)||0}"><label>Review count</label><input data-k="reviewCount" type="number" min="0" value="${Number(p.reviewCount)||0}"><label>Description</label><textarea data-k="description">${esc(p.description)}</textarea><label>Badges (comma separated: New Arrival, Bestseller)</label><input data-k="badges" value="${esc((p.badges||[]).join(', '))}"></article>`).join('')||'<p class="muted">No products yet.</p>';applyAdminProductSearch()}
window.removeProduct=i=>{state.products.splice(i,1);renderProducts()};window.uploadProductImages=async(i,input)=>{try{const urls=[];for(const file of input.files){const fd=new FormData();fd.append('image',file);const r=await fetch('/api/admin/upload',{method:'POST',body:fd});const d=await r.json();if(!r.ok)throw Error(d.error);urls.push(d.url)}state.products[i].images=[...(state.products[i].images||[]).filter(Boolean),...urls];const card=document.querySelector(`[data-product="${i}"]`);card.querySelector('[data-k="images"]').value=state.products[i].images.join(', ');toast(`${urls.length} gallery image(s) uploaded`)}catch(e){toast(e.message)}};
document.getElementById('productEditor').addEventListener('change',e=>{const card=e.target.closest('[data-product]');if(!card)return;const i=Number(card.dataset.product),p=state.products[i];card.querySelectorAll('[data-k]').forEach(el=>{if(el===e.target)return;const k=el.dataset.k;let v=el.value;if(['price','originalPrice','stockQuantity','rating','reviewCount'].includes(k))v=Math.max(0,Number(v)||0);else if(k==='costPrice')v=v===''?null:Math.max(0,Number(v)||0);else if(['sizes','colors','badges','images'].includes(k))v=v.split(',').map(x=>x.trim()).filter(Boolean);p[k]=v});if(e.target.dataset.k==='gender'){p.gender=e.target.value;p.category=Object.keys(state.settings.catalog?.[p.gender]||{})[0]||'';p.subcategory=(state.settings.catalog?.[p.gender]?.[p.category]||[])[0]||'';p.productType=(state.settings.catalogTypes?.[p.gender]?.[p.category]?.[p.subcategory]||[])[0]||'';renderProducts()}else if(e.target.dataset.k==='category'){p.category=e.target.value;p.subcategory=(state.settings.catalog?.[p.gender]?.[p.category]||[])[0]||'';p.productType=(state.settings.catalogTypes?.[p.gender]?.[p.category]?.[p.subcategory]||[])[0]||'';renderProducts()}else if(e.target.dataset.k==='subcategory'){p.subcategory=e.target.value;p.productType=(state.settings.catalogTypes?.[p.gender]?.[p.category]?.[p.subcategory]||[])[0]||'';renderProducts()}});
function collectProducts(){document.querySelectorAll('[data-product]').forEach(card=>{const p=state.products[Number(card.dataset.product)];card.querySelectorAll('[data-k]').forEach(el=>{let k=el.dataset.k,v=el.value;if(['price','originalPrice','stockQuantity','rating','reviewCount'].includes(k))v=Math.max(0,Number(v)||0);else if(k==='costPrice')v=v===''?null:Math.max(0,Number(v)||0);else if(['sizes','colors','badges','images'].includes(k))v=v.split(',').map(x=>x.trim()).filter(Boolean);p[k]=v})})}
$('#saveProducts').onclick=async()=>{try{collectProducts();await api('/api/admin/products',{method:'PUT',body:JSON.stringify(state.products)});toast('Products saved successfully')}catch(e){toast(e.message)}};
$('#saveAll').onclick=async()=>{try{collectProducts();document.querySelectorAll('[data-category]').forEach(card=>{const c=state.settings.categories[Number(card.dataset.category)];card.querySelectorAll('[data-c]').forEach(el=>c[el.dataset.c]=el.value)});collectSubcategories();state.settings.heroEyebrow=$('#heroEyebrowInput').value;state.settings.heroTitle=$('#heroTitleInput').value;state.settings.heroDescription=$('#heroDescriptionInput').value;state.settings.freeShippingAbove=Number($('#freeShippingAbove').value||0);document.querySelectorAll('[data-ship]').forEach(card=>{const r=state.settings.shippingRules[Number(card.dataset.ship)];card.querySelectorAll('[data-s]').forEach(el=>r[el.dataset.s]=el.dataset.s==='charge'?Number(el.value):el.value)});document.querySelectorAll('[data-coupon]').forEach(card=>{const c=state.coupons[Number(card.dataset.coupon)];card.querySelectorAll('[data-q]').forEach(el=>{const k=el.dataset.q,v=el.value;c[k]=['value','minOrder'].includes(k)?Number(v):k==='active'?v==='true':v})});document.querySelectorAll('[data-review]').forEach(card=>{const v=state.reviews[Number(card.dataset.review)];card.querySelectorAll('[data-r]').forEach(el=>{const k=el.dataset.r,x=el.value;v[k]=k==='rating'?Number(x):k==='visible'?x==='true':x})});await Promise.all([api('/api/admin/products',{method:'PUT',body:JSON.stringify(state.products)}),api('/api/admin/settings',{method:'PUT',body:JSON.stringify(state.settings)}),api('/api/admin/coupons',{method:'PUT',body:JSON.stringify(state.coupons)}),api('/api/admin/reviews',{method:'PUT',body:JSON.stringify(state.reviews)})]);toast('All store changes saved successfully')}catch(e){toast(e.message)}};
$('#addProduct').onclick=()=>{state.products.unshift({id:'product-'+Date.now(),name:'New product',slug:'new-product',gender:'Men',category:'Accessories',subcategory:'Pendants',price:0,costPrice:null,originalPrice:0,images:[''],sizes:['One Size'],colors:[],badges:['New Arrival'],description:'',rating:0,reviewCount:0,stockStatus:'In stock',stockQuantity:0});renderProducts()};

const defaultSubcategories={
  Clothing:['T-Shirts','Hoodies','Pants','Tops','Jeans','Socks'].map(name=>({name,description:'Discover pieces'})),
  Accessories:['Pendants','Necklaces','Rings','Earrings','Bracelets','Chains'].map(name=>({name,description:'Discover pieces'}))
};
function renderSubcategoryEditors(){
  state.settings.subcategories ||= JSON.parse(JSON.stringify(defaultSubcategories));
  ['Clothing','Accessories'].forEach(group=>{
    const id=group==='Clothing'?'clothingSubcategoryEditor':'accessoriesSubcategoryEditor';
    const key=group==='Clothing'?'clothing':'accessories';
    const query=group==='Clothing'?clothingSubcategorySearchQuery:accessoriesSubcategorySearchQuery;
    const list=state.settings.subcategories[group]||[];
    const shown=list.map((item,i)=>({item,i})).filter(({item})=>!query||[item.name,item.description].some(v=>String(v||'').toLowerCase().includes(query)));
    document.getElementById(id).innerHTML=shown.map(({item,i})=>`
      <div class="editor-card" data-subcategory-group="${key}" data-subcategory-index="${i}">
        <div class="admin-section-head"><strong>${esc(item.name||'New subcategory')}</strong>
        <button type="button" class="danger" onclick="removeSubcategory('${key}',${i})">Remove</button></div>
        <label>Subcategory name</label><input data-sub="name" value="${esc(item.name)}">
        <label>Short description</label><input data-sub="description" value="${esc(item.description||'Discover pieces')}">
      </div>`).join('')||'<p class="muted">No matching subcategories.</p>';
    const search=document.getElementById(group==='Clothing'?'clothingSubcategorySearch':'accessoriesSubcategorySearch');
    const count=document.getElementById(group==='Clothing'?'clothingSubcategorySearchCount':'accessoriesSubcategorySearchCount');
    if(search&&search.value!==query)search.value=query;
    if(count)count.textContent=query?`${shown.length} of ${list.length} subcategories`:`${list.length} subcategories`;
  });
}
function collectSubcategories(){
  state.settings.subcategories ||= JSON.parse(JSON.stringify(defaultSubcategories));
  document.querySelectorAll('[data-subcategory-group]').forEach(card=>{
    const group=card.dataset.subcategoryGroup==='clothing'?'Clothing':'Accessories';
    const item=state.settings.subcategories[group][Number(card.dataset.subcategoryIndex)];
    card.querySelectorAll('[data-sub]').forEach(el=>item[el.dataset.sub]=el.value);
  });
}
window.removeSubcategory=(group,i)=>{
  const key=group==='clothing'?'Clothing':'Accessories';
  state.settings.subcategories[key].splice(i,1);renderSubcategoryEditors();
};
document.getElementById('addClothingSubcategory').onclick=()=>{
  state.settings.subcategories ||= JSON.parse(JSON.stringify(defaultSubcategories));
  state.settings.subcategories.Clothing.push({name:'New subcategory',description:'Discover pieces'});renderSubcategoryEditors();
};
document.getElementById('addAccessoriesSubcategory').onclick=()=>{
  state.settings.subcategories ||= JSON.parse(JSON.stringify(defaultSubcategories));
  state.settings.subcategories.Accessories.push({name:'New subcategory',description:'Discover pieces'});renderSubcategoryEditors();
};

function renderCatalogEditor(){
 const root=$('#catalogEditor');if(!root)return;
 state.settings.catalog ||= {Men:{Clothing:['Tee','Shirt','Jeans','Socks','Jacket','Hoodie'],Accessories:['Pendants','Belts','Rings','Bracelets','Jeans Chain']},Women:{Clothing:['Tees','Tops','Shirts','Jeans','Kurti','Skirt','Scarf','Pants','Socks','Jackets','Sweatshirts','Zipper','Coat'],Accessories:['Earrings','Rings','Bracelets','Pendants','Waistchains','Anklets'],'Under Garments':['Bra','Panties','Sets']}};
 state.settings.catalogImages ||= {};state.settings.catalogTypes ||= {};
 const defaults={Men:{Clothing:{Tee:['Graphic Tees','Oversized Tees','Basic Tees'],Shirt:['Casual Shirts','Printed Shirts','Overshirts'],Jeans:['Straight Fit','Baggy Fit','Slim Fit'],Socks:['Ankle Socks','Crew Socks'],Jacket:['Bomber Jackets','Denim Jackets'],Hoodie:['Pullover Hoodies','Zip Hoodies']},Accessories:{Pendants:['Chain Pendants','Minimal Pendants'],Belts:['Leather Belts','Casual Belts'],Rings:['Statement Rings','Minimal Rings'],Bracelets:['Chain Bracelets','Beaded Bracelets'],'Jeans Chain':['Wallet Chains','Decorative Chains']}},Women:{Clothing:{Tees:['Graphic Tees','Basic Tees','Oversized Tees'],Tops:['Crop Tops','Ribbed Tops','Casual Tops'],Shirts:['Casual Shirts','Printed Shirts'],Jeans:['Wide Leg Jeans','Straight Fit Jeans','Baggy Jeans'],Kurti:['Short Kurtis','Long Kurtis'],Skirt:['Mini Skirts','Midi Skirts'],Scarf:['Printed Scarves','Everyday Scarves'],Pants:['Wide Leg Pants','Cargo Pants'],Socks:['Ankle Socks','Crew Socks'],Jackets:['Denim Jackets','Cropped Jackets'],Sweatshirts:['Oversized Sweatshirts','Classic Sweatshirts'],Zipper:['Zip Sweatshirts','Zip Jackets'],Coat:['Long Coats','Short Coats']},Accessories:{Earrings:['Stud Earrings','Hoop Earrings','Drop Earrings'],Rings:['Statement Rings','Stackable Rings'],Bracelets:['Chain Bracelets','Charm Bracelets'],Pendants:['Pendant Necklaces','Layered Pendants'],Waistchains:['Minimal Waistchains','Statement Waistchains'],Anklets:['Chain Anklets','Charm Anklets']},'Under Garments':{Bra:['Everyday Bras','Sports Bras'],Panties:['Briefs','Seamless Panties'],Sets:['Matching Sets','Everyday Sets']}}};
 for(const [g,groups] of Object.entries(state.settings.catalog)){state.settings.catalogTypes[g] ||= {};for(const [c,subs] of Object.entries(groups)){state.settings.catalogTypes[g][c] ||= {};for(const sub of subs){state.settings.catalogTypes[g][c][sub] ||= defaults[g]?.[c]?.[sub]||['Everyday','Statement'];}}}
 const q=catalogSearchQuery;let categoryCount=0,subcategoryCount=0,typeCount=0;
 const groupHtml=Object.entries(state.settings.catalog).map(([g,groups])=>{
   const genderMatch=!!q&&g.toLowerCase().includes(q);
   const categoryHtml=Object.entries(groups).map(([c,subs])=>{
     const categoryMatch=genderMatch||(!q?false:`${g} ${c}`.toLowerCase().includes(q));
     const visibleSubs=(subs||[]).map((sub,i)=>{
       const types=state.settings.catalogTypes[g][c][sub]||[];
       const subMatch=categoryMatch||(!q?false:`${g} ${c} ${sub}`.toLowerCase().includes(q));
       const visibleTypes=(!q||subMatch)?types:types.filter(t=>`${g} ${c} ${sub} ${t}`.toLowerCase().includes(q));
       const show=!q||subMatch||visibleTypes.length>0;
       if(!show)return '';
       subcategoryCount++;typeCount+=(!q||subMatch)?types.length:visibleTypes.length;
       const typeHtml=visibleTypes.map(t=>{const j=types.indexOf(t);return `<div class="catalog-type-admin"><input value="${esc(t)}" onchange="renameCatalogType('${g}','${c}','${sub}',${j},this.value)"><button class="danger" type="button" onclick="removeCatalogType('${g}','${c}','${sub}',${j})">Remove type</button><label>Type image — Choose File</label><input type="file" accept="image/*" onchange="uploadCatalogImageKey('${g}-${c}-${sub}-${t}',this)"></div>`}).join('');
       return `<div class="editor-card catalog-nested"><div class="admin-section-head"><strong>${esc(sub)}</strong><button class="danger" type="button" onclick="removeCatalogSub('${g}','${c}',${i})">Remove</button></div><label>Subcategory name</label><input value="${esc(sub)}" onchange="renameCatalogSub('${g}','${c}',${i},this.value)"><label>Subcategory image — Choose File</label><input type="file" accept="image/*" onchange="uploadCatalogImageKey('${g}-${c}-${sub}',this)"><div class="catalog-type-grid-admin">${typeHtml}</div><div class="catalog-add"><input id="type-${g}-${c}-${sub}" placeholder="Add product type"><button class="btn small" type="button" onclick="addCatalogType('${g}','${c}','${sub}')">Add product type</button></div></div>`;
     }).join('');
     const showCategory=!q||categoryMatch||visibleSubs.length>0;
     if(!showCategory)return '';
     categoryCount++;
     return `<section class="catalog-group"><div class="admin-section-head"><strong>${esc(c)}</strong><button class="danger" type="button" onclick="removeCatalogGroup('${g}','${c}')">Remove category</button></div><label>${esc(c)} category image</label><input type="file" accept="image/*" onchange="uploadCatalogImageKey('${g}-${c}',this)"><div class="catalog-add"><input id="add-${g}-${c}" placeholder="Add subcategory"><button class="btn small" type="button" onclick="addCatalogSub('${g}','${c}')">Add subcategory</button></div>${visibleSubs}</section>`;
   }).join('');
   if(q&&!genderMatch&&!categoryHtml)return '';
   return `<article class="editor-card"><h3>${esc(g.toUpperCase())}</h3><label>${esc(g)} main image</label><input type="file" accept="image/*" onchange="uploadCatalogImageKey('${g}',this)">${categoryHtml}<div class="catalog-add"><input id="add-group-${g}" placeholder="New category"><button class="btn small" type="button" onclick="addCatalogGroup('${g}')">Add category</button></div></article>`;
 }).join('');
 root.innerHTML=groupHtml||'<p class="muted">No matching categories, subcategories or product types.</p>';
 const search=$('#catalogSearch');if(search&&search.value!==catalogSearchQuery)search.value=catalogSearchQuery;
 const count=$('#catalogSearchCount');if(count)count.textContent=q?`${categoryCount} categories · ${subcategoryCount} subcategories · ${typeCount} product types`:`${categoryCount} categories · ${subcategoryCount} subcategories · ${typeCount} product types`;
}
window.addCatalogSub=(g,c)=>{let v=document.getElementById(`add-${g}-${c}`).value.trim();if(!v)return;state.settings.catalog[g][c].push(v);state.settings.catalogTypes[g][c][v]=['Everyday','Statement'];renderCatalogEditor()};
window.removeCatalogSub=(g,c,i)=>{let sub=state.settings.catalog[g][c][i];state.settings.catalog[g][c].splice(i,1);delete state.settings.catalogTypes[g][c][sub];renderCatalogEditor()};
window.renameCatalogSub=(g,c,i,v)=>{v=v.trim();if(!v)return;let old=state.settings.catalog[g][c][i];if(old===v)return;state.settings.catalog[g][c][i]=v;state.settings.catalogTypes[g][c][v]=state.settings.catalogTypes[g][c][old]||[];delete state.settings.catalogTypes[g][c][old];let oldKey=`${g}-${c}-${old}`,newKey=`${g}-${c}-${v}`;if(state.settings.catalogImages[oldKey])state.settings.catalogImages[newKey]=state.settings.catalogImages[oldKey];renderCatalogEditor()};
window.addCatalogGroup=g=>{let v=document.getElementById(`add-group-${g}`).value.trim();if(!v)return;state.settings.catalog[g][v]=[];state.settings.catalogTypes[g][v]={};renderCatalogEditor()};window.removeCatalogGroup=(g,c)=>{delete state.settings.catalog[g][c];delete state.settings.catalogTypes[g][c];renderCatalogEditor()};
window.addCatalogType=(g,c,s)=>{let v=document.getElementById(`type-${g}-${c}-${s}`).value.trim();if(!v)return;state.settings.catalogTypes[g][c][s].push(v);renderCatalogEditor()};window.removeCatalogType=(g,c,s,i)=>{state.settings.catalogTypes[g][c][s].splice(i,1);renderCatalogEditor()};window.renameCatalogType=(g,c,s,i,v)=>{v=v.trim();if(v)state.settings.catalogTypes[g][c][s][i]=v};
window.uploadCatalogImageKey=async(key,input)=>{if(!input.files[0])return;try{const fd=new FormData();fd.append('image',input.files[0]);const r=await fetch('/api/admin/upload',{method:'POST',body:fd}),d=await r.json();if(!r.ok)throw Error(d.error);state.settings.catalogImages[key]=d.url;toast('Image uploaded — click SAVE ALL CHANGES')}catch(e){toast(e.message)}};
async function renderCustomers(){const el=$('#customersList');if(!el)return;try{const d=await api('/api/admin/customers');el.innerHTML=(d.customers||[]).map(c=>`<div class="editor-card"><strong>${esc(c.name||'Customer')}</strong><p>${esc(c.email||c.phone||'')}</p><small>Joined ${new Date(c.createdAt).toLocaleString()}</small></div>`).join('')||'<p class="muted">No verified customers yet.</p>'}catch(e){el.innerHTML='<p class="muted">Customer list unavailable.</p>'}}
function collectStoreCategories(){
  document.querySelectorAll('#categoryEditor [data-category]').forEach(card=>{
    const item=state.settings.categories[Number(card.dataset.category)];
    if(!item)return;
    card.querySelectorAll('[data-c]').forEach(el=>item[el.dataset.c]=el.value);
  });
}
function renderStoreCategories(){
 const el=$('#categoryEditor');if(!el)return;
 const q=storeCategorySearchQuery;
 const all=state.settings.categories||[];
 const shown=all.map((c,i)=>({c,i})).filter(({c})=>!q||[c.name,c.description,c.url].some(v=>String(v||'').toLowerCase().includes(q)));
 el.innerHTML=shown.map(({c,i})=>`<div class="editor-card" data-category="${i}"><div class="admin-section-head"><strong>${esc(c.name)}</strong><button class="danger" onclick="removeCategory(${i})">Remove</button></div><label>Name</label><input data-c="name" value="${esc(c.name)}"><label>Image URL</label><input data-c="image" value="${esc(c.image)}"><label>Page URL</label><input data-c="url" value="${esc(c.url)}"><label>Description</label><input data-c="description" value="${esc(c.description)}"></div>`).join('')||'<p class="muted">No matching store categories.</p>';
 const search=$('#storeCategorySearch');if(search&&search.value!==q)search.value=q;
 const count=$('#storeCategorySearchCount');if(count)count.textContent=q?`${shown.length} of ${all.length} categories`:`${all.length} categories`;
}
function renderAppearance(){let s=state.settings;renderCatalogEditor();renderSubcategoryEditors();$('#heroEyebrowInput').value=s.heroEyebrow||'';$('#heroTitleInput').value=s.heroTitle||'';$('#heroDescriptionInput').value=s.heroDescription||'';renderStoreCategories()}
window.removeCategory=i=>{state.settings.categories.splice(i,1);renderAppearance()};$('#addCategory').onclick=()=>{state.settings.categories.push({name:'New category',image:'',url:'products.html',description:'Explore collection'});renderAppearance()};
$('#heroUpload').onchange=async e=>{if(!e.target.files[0])return;try{const fd=new FormData();fd.append('image',e.target.files[0]);const r=await fetch('/api/admin/upload',{method:'POST',body:fd}),d=await r.json();if(!r.ok)throw Error(d.error);state.settings.heroImage=d.url;toast('Hero image uploaded')}catch(x){toast(x.message)}};
$('#saveAppearance').onclick=async()=>{try{state.settings.heroEyebrow=$('#heroEyebrowInput').value;state.settings.heroTitle=$('#heroTitleInput').value;state.settings.heroDescription=$('#heroDescriptionInput').value;document.querySelectorAll('[data-category]').forEach(card=>{let c=state.settings.categories[Number(card.dataset.category)];card.querySelectorAll('[data-c]').forEach(el=>c[el.dataset.c]=el.value)});collectSubcategories();await api('/api/admin/settings',{method:'PUT',body:JSON.stringify(state.settings)});toast('Hero and categories saved')}catch(e){toast(e.message)}};
function renderShipping(){const s=state.settings;$('#freeShippingAbove').value=s.freeShippingAbove??1999;$('#shippingEditor').innerHTML=(s.shippingRules||[]).map((r,i)=>`<div class="editor-card" data-ship="${i}"><div class="editor-grid"><div><label>PIN prefix (blank = fallback)</label><input data-s="prefix" value="${esc(r.prefix)}"></div><div><label>Region label</label><input data-s="label" value="${esc(r.label)}"></div><div><label>Shipping charge (₹)</label><input data-s="charge" type="number" value="${Number(r.charge)||0}"></div></div><button class="danger" onclick="removeShipping(${i})">Remove rule</button></div>`).join('')}
window.removeShipping=i=>{state.settings.shippingRules.splice(i,1);renderShipping()};$('#addShipping').onclick=()=>{state.settings.shippingRules.unshift({prefix:'',label:'New region',charge:99});renderShipping()};$('#saveShipping').onclick=async()=>{try{state.settings.freeShippingAbove=Number($('#freeShippingAbove').value);document.querySelectorAll('[data-ship]').forEach(card=>{let r=state.settings.shippingRules[Number(card.dataset.ship)];card.querySelectorAll('[data-s]').forEach(el=>r[el.dataset.s]=el.dataset.s==='charge'?Number(el.value):el.value)});await api('/api/admin/settings',{method:'PUT',body:JSON.stringify(state.settings)});toast('Shipping settings saved')}catch(e){toast(e.message)}};
function renderCoupons(){$('#couponEditor').innerHTML=state.coupons.map((c,i)=>`<div class="editor-card" data-coupon="${i}"><div class="admin-section-head"><strong>${esc(c.code)}</strong><button class="danger" onclick="removeCoupon(${i})">Remove</button></div><div class="editor-grid"><div><label>Code</label><input data-q="code" value="${esc(c.code)}"></div><div><label>Discount type</label><select data-q="type"><option value="percent" ${c.type==='percent'?'selected':''}>Percentage</option><option value="flat" ${c.type==='flat'?'selected':''}>Flat ₹</option></select></div><div><label>Value</label><input data-q="value" type="number" value="${c.value}"></div><div><label>Minimum order ₹</label><input data-q="minOrder" type="number" value="${c.minOrder||0}"></div><div><label>Active</label><select data-q="active"><option value="true" ${c.active?'selected':''}>Yes</option><option value="false" ${!c.active?'selected':''}>No</option></select></div></div></div>`).join('')}
window.removeCoupon=i=>{state.coupons.splice(i,1);renderCoupons()};$('#addCoupon').onclick=()=>{state.coupons.push({code:'NEW10',type:'percent',value:10,minOrder:0,active:true});renderCoupons()};$('#saveCoupons').onclick=async()=>{try{document.querySelectorAll('[data-coupon]').forEach(card=>{let c=state.coupons[Number(card.dataset.coupon)];card.querySelectorAll('[data-q]').forEach(el=>{let k=el.dataset.q,v=el.value;c[k]=['value','minOrder'].includes(k)?Number(v):k==='active'?v==='true':v})});await api('/api/admin/coupons',{method:'PUT',body:JSON.stringify(state.coupons)});toast('Coupons saved')}catch(e){toast(e.message)}};
function renderReviews(){$('#reviewEditor').innerHTML=state.reviews.map((r,i)=>`<div class="editor-card" data-review="${i}"><div class="admin-section-head"><strong>${esc(r.name)}</strong><button class="danger" onclick="removeReview(${i})">Remove</button></div>${r.isSample?'<p class="sample-note">SAMPLE PLACEHOLDER — replace before launch</p>':''}<div class="editor-grid"><div><label>Customer name</label><input data-r="name" value="${esc(r.name)}"></div><div><label>Rating (1–5)</label><input data-r="rating" type="number" min="1" max="5" value="${r.rating}"></div><div><label>Visible</label><select data-r="visible"><option value="true" ${r.visible?'selected':''}>Yes</option><option value="false" ${!r.visible?'selected':''}>No</option></select></div></div><label>Review title</label><input data-r="title" value="${esc(r.title)}"><label>Review text</label><textarea data-r="body">${esc(r.body)}</textarea></div>`).join('')}
window.removeReview=i=>{state.reviews.splice(i,1);renderReviews()};$('#addReview').onclick=()=>{state.reviews.push({id:'review-'+Date.now(),name:'Customer name',rating:5,title:'Review title',body:'Write a genuine customer review here.',visible:false,isSample:false});renderReviews()};$('#saveReviews').onclick=async()=>{try{document.querySelectorAll('[data-review]').forEach(card=>{let r=state.reviews[Number(card.dataset.review)];card.querySelectorAll('[data-r]').forEach(el=>{let k=el.dataset.r,v=el.value;r[k]=k==='rating'?Number(v):k==='visible'?v==='true':v});r.isSample=false});await api('/api/admin/reviews',{method:'PUT',body:JSON.stringify(state.reviews)});toast('Reviews saved')}catch(e){toast(e.message)}};
function orderGrossProfit(order){
 const items=Array.isArray(order.items)?order.items:[];
 if(!items.length||!items.every(x=>x.unitCost!==null&&x.unitCost!==undefined&&x.unitCost!==''&&Number.isFinite(Number(x.unitCost))))return null;
 const cogs=items.reduce((sum,x)=>sum+Math.max(0,Number(x.unitCost))*Math.max(0,Number(x.qty)||0),0);
 const base=Number(order.subtotal??items.reduce((sum,x)=>sum+(Number(x.price)||0)*(Number(x.qty)||0),0));
 return base-Number(order.discount||0)-cogs;
}
function chartDateKey(date){const d=new Date(date);if(Number.isNaN(d.getTime()))return '';return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function compactRupees(value){return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',notation:'compact',maximumFractionDigits:1}).format(Number(value)||0)}
function salesTrendSvg(orders){
 const days=[];const today=new Date();today.setHours(0,0,0,0);
 for(let i=6;i>=0;i--){const d=new Date(today);d.setDate(d.getDate()-i);days.push({date:d,key:chartDateKey(d),sales:0,profit:0,profitCount:0})}
 const lookup=new Map(days.map(d=>[d.key,d]));
 for(const order of orders){const day=lookup.get(chartDateKey(order.createdAt));if(!day)continue;day.sales+=Number(order.total)||0;const profit=orderGrossProfit(order);if(profit!==null){day.profit+=profit;day.profitCount++}}
 const values=[...days.map(d=>d.sales),...days.filter(d=>d.profitCount).map(d=>d.profit),0];
 let min=Math.min(0,...values),max=Math.max(100,...values);if(max===min)max=min+100;
 const W=720,H=260,L=58,R=22,T=20,B=46,innerW=W-L-R,innerH=H-T-B;
 const x=i=>L+(days.length===1?innerW/2:i*innerW/(days.length-1));
 const y=v=>T+(max-v)/(max-min)*innerH;
 const salesPoints=days.map((d,i)=>`${x(i)},${y(d.sales)}`).join(' ');
 let profitD='',segment=[];
 days.forEach((d,i)=>{if(d.profitCount){segment.push(`${segment.length?'L':'M'}${x(i)},${y(d.profit)}`)}else if(segment.length){profitD+=segment.join(' ')+' ';segment=[]}});if(segment.length)profitD+=segment.join(' ');
 const grid=[0,.5,1].map(t=>{const value=max-(max-min)*t,yy=T+innerH*t;return `<line x1="${L}" y1="${yy}" x2="${W-R}" y2="${yy}" class="chart-grid-line"/><text x="${L-10}" y="${yy+4}" text-anchor="end" class="chart-axis-label">${compactRupees(value)}</text>`}).join('');
 const labels=days.map((d,i)=>`<text x="${x(i)}" y="${H-14}" text-anchor="middle" class="chart-axis-label">${d.date.toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</text>`).join('');
 const salesDots=days.map((d,i)=>`<circle cx="${x(i)}" cy="${y(d.sales)}" r="4" class="chart-sales-dot"><title>${d.date.toLocaleDateString('en-IN')}: ${money(d.sales)}</title></circle>`).join('');
 const profitDots=days.filter(d=>d.profitCount).map(d=>{const i=days.indexOf(d);return `<circle cx="${x(i)}" cy="${y(d.profit)}" r="4" class="chart-profit-dot"><title>${d.date.toLocaleDateString('en-IN')}: Gross profit ${money(d.profit)}</title></circle>`}).join('');
 const area=`${L},${T+innerH} ${salesPoints} ${W-R},${T+innerH}`;
 return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Seven day sales and gross profit trend">${grid}<polygon points="${area}" class="chart-sales-area"/><polyline points="${salesPoints}" class="chart-sales-line" fill="none"/>${profitD?`<path d="${profitD}" class="chart-profit-line" fill="none"/>`:''}${salesDots}${profitDots}${labels}</svg>`;
}
function paymentMixHtml(orders){
 const paid=orders.filter(o=>String(o.paymentStatus||'').toLowerCase()==='paid');
 const paidValue=paid.reduce((sum,o)=>sum+(Number(o.total)||0),0);
 const allValue=orders.reduce((sum,o)=>sum+(Number(o.total)||0),0);
 const pendingValue=Math.max(0,allValue-paidValue);
 const paidPct=allValue?Math.round(paidValue/allValue*100):0;
 return `<div class="payment-mix-layout"><div class="payment-donut" style="--paid-pct:${paidPct}%"><div><strong>${paidPct}%</strong><span>paid value</span></div></div><div class="payment-legend"><div><span class="payment-dot paid"></span><span>Paid</span><strong>${money(paidValue)}</strong></div><div><span class="payment-dot pending"></span><span>Pending / other</span><strong>${money(pendingValue)}</strong></div><p class="muted">${paid.length} paid of ${orders.length} total orders</p></div></div>`;
}
function renderOrders(){
 const orders=Array.isArray(state.orders)?state.orders:[];
 const totalSales=orders.reduce((sum,o)=>sum+(Number(o.total)||0),0);
 const paidRevenue=orders.filter(o=>String(o.paymentStatus||'').toLowerCase()==='paid').reduce((sum,o)=>sum+(Number(o.total)||0),0);
 const profitOrders=orders.map(o=>({order:o,profit:orderGrossProfit(o)})).filter(x=>x.profit!==null);
 const grossProfit=profitOrders.reduce((sum,x)=>sum+x.profit,0);
 const totalLines=orders.reduce((sum,o)=>sum+(o.items||[]).length,0);
 const costLines=orders.reduce((sum,o)=>sum+(o.items||[]).filter(x=>x.unitCost!==null&&x.unitCost!==undefined&&x.unitCost!=='').length,0);
 const costProducts=(state.products||[]).filter(p=>p.costPrice!==null&&p.costPrice!==undefined&&p.costPrice!=='').length;
 $('#ordersSummary').innerHTML=`<article class="orders-kpi"><span>Total orders</span><strong>${orders.length}</strong><small>All orders received</small></article><article class="orders-kpi"><span>Order value</span><strong>${money(totalSales)}</strong><small>Includes pending COD orders</small></article><article class="orders-kpi"><span>Paid revenue</span><strong>${money(paidRevenue)}</strong><small>Payments marked as paid</small></article><article class="orders-kpi"><span>Gross profit</span><strong>${profitOrders.length?money(grossProfit):'—'}</strong><small>${profitOrders.length} orders with complete cost data</small></article>`;
 $('#ordersSalesChart').innerHTML=orders.length?salesTrendSvg(orders):'<div class="chart-empty">Sales trend will appear when orders arrive.</div>';
 $('#ordersPaymentChart').innerHTML=orders.length?paymentMixHtml(orders):'<div class="chart-empty">Payment mix will appear when orders arrive.</div>';
 const coverage=$('#ordersUpdatedAt');if(coverage)coverage.textContent=`Cost set for ${costProducts}/${(state.products||[]).length} products · cost captured on ${costLines}/${totalLines} order lines`;
 const q=orderSearchQuery;
 const matches=orders.filter(o=>{const hay=[o.id,o.customer?.name,o.customer?.phone,o.customer?.email,o.paymentMethod,o.paymentStatus,o.status,...(o.items||[]).flatMap(x=>[x.name,x.id])].map(v=>String(v||'')).join(' ').toLowerCase();return !q||hay.includes(q)});
 $('#ordersList').innerHTML=matches.length?matches.map(o=>{const profit=orderGrossProfit(o);const itemText=(o.items||[]).map(x=>`${esc(x.name||x.id)} × ${Number(x.qty)||0}`).join(' · ');return `<article class="order-card"><div class="order-card-top"><div><span class="eyebrow">ORDER</span><h3>${esc(o.id)}</h3><small class="muted">${new Date(o.createdAt).toLocaleString('en-IN')}</small></div><div class="order-card-total"><strong>${money(o.total)}</strong><span class="order-status ${String(o.paymentStatus).toLowerCase()==='paid'?'is-paid':'is-pending'}">${esc(o.paymentStatus||'Pending')}</span></div></div><div class="order-card-details"><span><small>Customer</small><strong>${esc(o.customer?.name||'—')}</strong></span><span><small>Phone</small><strong>${esc(o.customer?.phone||'—')}</strong></span><span><small>Payment method</small><strong>${esc(o.paymentMethod||'—')}</strong></span><span><small>Order status</small><strong>${esc(o.status||'New')}</strong></span></div><p class="order-items">${itemText||'No item details'}</p><div class="order-card-bottom"><span class="muted">${money(o.subtotal||0)} subtotal · ${money(o.discount||0)} discount</span><strong class="${profit===null?'muted':profit>=0?'profit-positive':'profit-negative'}">${profit===null?'Profit not tracked':`Gross profit ${money(profit)}`}</strong></div></article>`}).join(''):'<p class="muted">No matching orders found.</p>';
 const count=$('#adminOrderSearchCount');if(count)count.textContent=q?`${matches.length} of ${orders.length} orders`:`${orders.length} orders`;
}
// (Dashboard boot now handled by initAdmin() above, which requires an authorized Google session.)
