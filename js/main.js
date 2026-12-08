
const money = n => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n);
const read = (k, fallback=[]) => {try{return JSON.parse(localStorage.getItem(k)) ?? fallback}catch{return fallback}};
const write = (k,v) => localStorage.setItem(k,JSON.stringify(v));
function cart(){return read('swah_cart',[])}
function setCart(v){write('swah_cart',v);updateCartCount()}
function wishlist(){const value=read('swah_wishlist',[]);return Array.isArray(value)?value:[]}
function updateCartCount(){document.querySelectorAll('[data-cart-count]').forEach(e=>e.textContent=cart().reduce((n,x)=>n+x.qty,0))}
function addToCart(id, size='', color=''){const p=window.SWAH_PRODUCTS.find(x=>x.id===id);if(!p)return;if(Number.isFinite(Number(p.stockQuantity))&&Number(p.stockQuantity)<=0){toast('Currently out of stock');return;}let c=cart();let key=id+'|'+size+'|'+color;let item=c.find(x=>x.key===key);if(item){if(Number.isFinite(Number(p.stockQuantity))&&item.qty>=Number(p.stockQuantity)){toast('No more stock available');return;}item.qty++;}else c.push({key,id,size,color,qty:1});setCart(c);toast('Added to your bag')}
function toast(msg){let t=document.getElementById('toast');if(!t){t=document.createElement('div');t.id='toast';t.style.cssText='position:fixed;bottom:22px;left:50%;transform:translateX(-50%);z-index:120;background:#b6ff00;color:#050505;padding:12px 20px;border-radius:30px;font-weight:700;font-size:13px;box-shadow:0 8px 30px #0008';document.body.append(t)}t.textContent=msg;t.hidden=false;clearTimeout(window._toastTimer);window._toastTimer=setTimeout(()=>t.hidden=true,2100)}
function toggleWish(id){
  const key=String(id);let w=wishlist().map(x=>String(x));const removing=w.includes(key);
  w=removing?w.filter(x=>x!==key):[...w,key];write('swah_wishlist',w);renderWishlistButtons();
  if(document.getElementById('wishlistItems')&&typeof renderWishlistPage==='function')renderWishlistPage();
  toast(removing?'Removed from wishlist':'Saved to wishlist');
}
function renderWishlistButtons(){const saved=new Set(wishlist().map(x=>String(x)));document.querySelectorAll('[data-wish]').forEach(b=>{let on=saved.has(String(b.dataset.wish));b.classList.toggle('active',on);b.setAttribute('aria-label',on?'Remove from wishlist':'Add to wishlist');b.setAttribute('aria-pressed',String(on))})}
let swahCarouselObserver=null;
function setupSwipeCarousel(root){
  if(!root||root._swahCarousel)return;
  const viewport=root.querySelector('.swah-carousel-viewport')||root;
  const track=root.querySelector('.swah-carousel-track');
  if(!track)return;
  const slides=[...track.querySelectorAll('.swah-carousel-slide')];
  const count=slides.length;if(count<2)return;
  const dots=[...root.querySelectorAll('[data-carousel-dot]')];
  const counter=root.querySelector('[data-carousel-counter]');
  let index=0,timer=null,start=null,suppressClick=false,isVisible=!('IntersectionObserver' in window);
  const paint=()=>{
    track.style.transform=`translate3d(${-index*100}%,0,0)`;
    dots.forEach((dot,i)=>{const active=i===index;dot.classList.toggle('active',active);dot.setAttribute('aria-current',active?'true':'false')});
    if(counter)counter.textContent=`${index+1} / ${count}`;
    slides.forEach((slide,i)=>slide.setAttribute('aria-hidden',i===index?'false':'true'));
  };
  const goTo=(next)=>{index=(Number(next)%count+count)%count;paint()};
  const step=(direction)=>goTo(index+direction);
  const stop=()=>{if(timer){clearInterval(timer);timer=null}};
  const startTimer=()=>{stop();if(!isVisible||document.visibilityState!=='visible'||root.dataset.carouselAutoplay!=='true'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;timer=setInterval(()=>{if(document.visibilityState==='visible')step(1)},Math.max(2400,Number(root.dataset.carouselInterval)||3800))};
  root.addEventListener('click',e=>{
    const dot=e.target.closest('[data-carousel-dot]');
    if(dot){e.preventDefault();goTo(Number(dot.dataset.carouselDot));startTimer();return}
    const prev=e.target.closest('[data-carousel-prev]');const next=e.target.closest('[data-carousel-next]');
    if(prev||next){e.preventDefault();e.stopPropagation();step(next?1:-1);startTimer()}
  });
  viewport.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;start={x:e.clientX,y:e.clientY};},{passive:true});
  viewport.addEventListener('pointerup',e=>{
    if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;start=null;
    if(Math.abs(dx)>34&&Math.abs(dx)>Math.abs(dy)*1.15){suppressClick=true;step(dx<0?1:-1);startTimer();setTimeout(()=>{suppressClick=false},450)}
  });
  viewport.addEventListener('pointercancel',()=>{start=null});
  viewport.addEventListener('click',e=>{if(suppressClick){e.preventDefault();e.stopImmediatePropagation()}},true);
  root.addEventListener('mouseenter',stop);root.addEventListener('mouseleave',startTimer);
  root.addEventListener('focusin',stop);root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget))startTimer()});
  const visibility=()=>{if(document.visibilityState==='hidden')stop();else startTimer()};
  document.addEventListener('visibilitychange',visibility);
  root._swahCarousel={goTo,startTimer,stop,setVisible(value){isVisible=!!value;if(isVisible)startTimer();else stop()},destroy(){stop();swahCarouselObserver?.unobserve(root);document.removeEventListener('visibilitychange',visibility)}};
  if('IntersectionObserver' in window){swahCarouselObserver ||= new IntersectionObserver(entries=>entries.forEach(entry=>entry.target._swahCarousel?.setVisible(entry.isIntersecting&&entry.intersectionRatio>=.15)),{threshold:[0,.15]});swahCarouselObserver.observe(root)}
  paint();if(isVisible)startTimer();
}
function setupSwipeCarousels(root=document){root.querySelectorAll('[data-swah-carousel]').forEach(setupSwipeCarousel)}
function destroySwipeCarousels(root){root.querySelectorAll('[data-swah-carousel]').forEach(el=>el._swahCarousel?.destroy())}
window.setupSwipeCarousel=setupSwipeCarousel;
function productCard(p){
  const images=(Array.isArray(p.images)?p.images:[]).filter(Boolean);
  if(!images.length)images.push('assets/banners/hero-banner.jpg');
  const productUrl=`product.html?id=${encodeURIComponent(p.id)}`;
  const slides=images.map((src,i)=>`<a class="swah-carousel-slide" href="${productUrl}" aria-label="${escapeHTML(p.name||'Product')} image ${i+1} of ${images.length}"><img loading="lazy" src="${escapeHTML(src)}" alt="${escapeHTML(p.name||'Product')} view ${i+1}"></a>`).join('');
  const controls=images.length>1?`<button type="button" class="carousel-arrow carousel-prev" data-carousel-prev aria-label="Previous product image">‹</button><button type="button" class="carousel-arrow carousel-next" data-carousel-next aria-label="Next product image">›</button><div class="product-carousel-dots">${images.map((_,i)=>`<button type="button" data-carousel-dot="${i}" aria-label="Show image ${i+1}" class="${i===0?'active':''}"></button>`).join('')}</div>`:'';
  return `<article class="product-card"><div class="product-image product-image-carousel" data-swah-carousel data-carousel-autoplay="${images.length>1?'true':'false'}" data-carousel-interval="3900"><div class="swah-carousel-viewport"><div class="swah-carousel-track">${slides}</div></div>${controls}${p.badges?.[0]?`<span class="badge">${escapeHTML(p.badges[0])}</span>`:''}<button class="wish" data-wish="${escapeHTML(p.id)}" aria-label="Add to wishlist" onclick="toggleWish('${escapeHTML(p.id)}')">♡</button><button class="btn small quick-add" onclick="addToCart('${escapeHTML(p.id)}','${escapeHTML(p.sizes?.[0]||'')}','${escapeHTML(p.colors?.[0]||'')}')">Quick add +</button></div><div class="product-info"><a href="${productUrl}"><h3>${escapeHTML(p.name||'Product')}</h3></a><span class="product-rating">${'★'.repeat(Math.max(0,Math.min(5,Math.round(Number(p.rating)||0))))}<small> ${Number(p.rating||0).toFixed(1)} · ${Number(p.reviewCount||0)} reviews</small></span><span class="price">${money(p.price)}</span>${p.originalPrice?`<span class="old-price">${money(p.originalPrice)}</span>`:''}</div></article>`;
}
function renderProducts(target,items){let el=document.querySelector(target);if(el){destroySwipeCarousels(el);el.innerHTML=items.length?items.map(productCard).join(''):'<div class="empty">No products found. Try changing your filters.</div>';setupSwipeCarousels(el);renderWishlistButtons()}}
function header(){const profileIcon='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="3.4"/><path d="M5.2 20a6.8 6.8 0 0 1 13.6 0"/></svg>';const bagIcon='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';return `<header class="navbar"><div class="nav-left"><button class="icon-btn menu-trigger" aria-label="Open menu" onclick="toggleMenu()">☰</button><a class="icon-btn bag-mobile" href="cart.html" aria-label="Shopping bag">${bagIcon}<span class="cart-count" data-cart-count>0</span></a></div><a class="brand" href="index.html" aria-label="SWAH.IN home"><img src="assets/logo/swah-logo-white.png" alt="SWAH.IN"></a><div class="nav-right"><a class="icon-btn wishlist-nav" href="wishlist.html" aria-label="Wishlist" title="Wishlist">♡</a><a class="icon-btn profile-nav" href="login.html" aria-label="Login or profile" title="Login / Profile">${profileIcon}</a><a class="icon-btn search-nav" href="search.html" aria-label="Search">⌕</a><a class="icon-btn bag-desktop" href="cart.html" aria-label="Shopping bag" title="Shopping bag">${bagIcon}<span class="cart-count" data-cart-count>0</span></a></div></header><div class="drawer-backdrop" id="backdrop" onclick="toggleMenu(false)"></div><nav class="drawer" id="drawer"><div class="drawer-top"><span class="brand"><img src="assets/logo/swah-logo-white.png" alt="SWAH.IN"></span><button class="icon-btn" onclick="toggleMenu(false)" aria-label="Close menu">×</button></div><a href="products.html">Shop all</a><a href="wishlist.html">Wishlist ♡</a><div class="drawer-gender"><strong>MEN</strong>${Object.keys(window.SWAH_CATALOG?.Men||{Clothing:[],Accessories:[]}).map(group=>`<details><summary>${group}</summary>${(window.SWAH_CATALOG?.Men?.[group]||[]).map(sub=>`<a class="drawer-sub" href="categories.html?gender=Men">${sub}</a>`).join('')}</details>`).join('')}</div><div class="drawer-gender"><strong>WOMEN</strong>${Object.keys(window.SWAH_CATALOG?.Women||{Clothing:[],Accessories:[],'Under Garments':[]}).map(group=>`<details><summary>${group}</summary>${(window.SWAH_CATALOG?.Women?.[group]||[]).map(sub=>`<a class="drawer-sub" href="categories.html?gender=Women">${sub}</a>`).join('')}</details>`).join('')}</div><div class="drawer-help"><a href="about.html">About us</a><a href="help.html">Help centre</a><a href="complaints.html">Complaints</a><a href="https://www.instagram.com/swah.inn" target="_blank" rel="noopener">Instagram ↗</a></div></nav>`}
function footer(){return `<footer class="footer"><div class="wrap"><div class="footer-grid"><div><div class="brand" style="text-align:left">SWAH.IN</div><p class="muted" style="max-width:290px">Wear your identity. A considered edit of streetwear and everyday essentials.</p><p class="eyebrow">Stay in the loop</p><form class="search-box" onsubmit="event.preventDefault();toast('Thanks for subscribing!')"><input type="email" placeholder="Your email address" required aria-label="Email address"><button class="btn small">Join</button></form></div><div><h4>Explore</h4><a href="category.html">Categories</a><a href="products.html">Shop all</a><a href="wishlist.html">Wishlist</a></div><div><h4>Help</h4><a href="tel:+918218151644">Call us: +91 8218151644 (India)</a><a href="shipping-policy.html">Shipping policy</a><a href="return-refund.html">Returns & refunds</a></div><div><h4>Information</h4><a href="about-swah.html">About SWAH.IN</a><a href="privacy-policy.html">Privacy policy</a><a href="terms.html">Terms & conditions</a><a href="https://www.instagram.com/swah.inn?dmpr=ZXNwZWZvN3R1ZnQ2&amp;utm_source=qr" target="_blank" rel="noopener noreferrer">Instagram ↗</a></div></div><div class="footer-bottom"><span>© ${new Date().getFullYear()} SWAH.IN. All rights reserved.</span><span>Made for those who move differently.</span></div></div></footer>`}
function shell(){document.querySelectorAll('[data-header]').forEach(e=>e.innerHTML=header());document.querySelectorAll('[data-footer]').forEach(e=>e.innerHTML=footer());updateCartCount()}
function toggleMenu(force){let d=document.getElementById('drawer'),b=document.getElementById('backdrop');if(!d)return;let open=force===undefined?!d.classList.contains('open'):force;d.classList.toggle('open',open);b.classList.toggle('open',open);if(open)document.querySelector('.navbar')?.classList.remove('nav-hidden');document.body.style.overflow=open?'hidden':''}
function initScrollAwareNavbar(){
  let ticking=false;
  const update=()=>{
    const nav=document.querySelector('.navbar');
    if(nav){
      nav.classList.remove('nav-hidden');
      nav.classList.toggle('navbar-scrolled',Math.max(0,window.scrollY||0)>18);
    }
  };
  window.addEventListener('scroll',()=>{
    if(ticking)return;
    ticking=true;
    window.requestAnimationFrame(()=>{update();ticking=false});
  },{passive:true});
  document.addEventListener('focusin',e=>{if(e.target.closest('.navbar'))update()});
  window.addEventListener('pageshow',update,{passive:true});
  update();
}
document.addEventListener('DOMContentLoaded',()=>{shell();updateCartCount();initWelcomeLogin();initScrollAwareNavbar();loadCatalogConfig()});
async function loadCatalogConfig(){try{const r=await fetch('/api/storefront');const d=await r.json();window.SWAH_CATALOG=d.settings?.catalog||{};window.SWAH_CATALOG_TYPES=d.settings?.catalogTypes||{};window.SWAH_CATALOG_IMAGES=d.settings?.catalogImages||{};document.querySelectorAll('[data-header]').forEach(e=>e.innerHTML=header());updateCartCount();}catch{}}
function initWelcomeLogin(){const el=document.getElementById('welcomeLogin');if(!el)return;if(!sessionStorage.getItem('swah_login_prompt_seen'))setTimeout(()=>{el.classList.add('show');el.setAttribute('aria-hidden','false');sessionStorage.setItem('swah_login_prompt_seen','1')},850)}
function closeWelcomeLogin(){const el=document.getElementById('welcomeLogin');if(el){el.classList.remove('show');el.setAttribute('aria-hidden','true')}}

// SWAH storefront enhancements: branded intro, editable hero and community reviews.
function slideProducts(id,direction){const el=document.getElementById(id);if(el)el.scrollBy({left:direction*Math.max(240,el.clientWidth*.8),behavior:'smooth'})}
async function loadStorefrontExtras(){
  try{const r=await fetch('/api/storefront');if(!r.ok)return;const {settings,reviews}=await r.json();
    if(settings){const hero=document.getElementById('homeHero');if(hero&&settings.heroImage)hero.style.setProperty('--swah-hero-image',`url("${settings.heroImage}")`);const mobileHeroImage=document.querySelector('.hero-mobile-art');if(mobileHeroImage&&settings.heroImage)mobileHeroImage.src=settings.heroImage;const e=document.getElementById('heroEyebrow'),t=document.getElementById('heroTitle'),d=document.getElementById('heroDescription');if(e&&settings.heroEyebrow)e.textContent=settings.heroEyebrow;if(t&&settings.heroTitle)t.textContent=settings.heroTitle;if(d&&settings.heroDescription)d.textContent=settings.heroDescription;
      const grid=document.getElementById('homeCategories');if(grid&&Array.isArray(settings.categories)&&settings.categories.length)grid.innerHTML=settings.categories.map(c=>{const name=String(c.name||'').trim();const isGender=/^(men|women)$/i.test(name);const gender=name.charAt(0).toUpperCase()+name.slice(1).toLowerCase();return {...c,image:settings.catalogImages?.[c.name]||c.image,url:isGender?`categories.html?gender=${encodeURIComponent(gender)}`:(c.url||'products.html')};}).map(c=>`<a class="category-card" href="${c.url}"><img src="${c.image||'assets/banners/hero-banner.jpg'}" alt="${c.name}"><div class="card-copy"><h3>${String(c.name||'').toUpperCase()}</h3><span class="muted">${c.description||'Explore collection'} ↗</span></div></a>`).join('');}
    const rg=document.getElementById('reviewGrid');if(rg)rg.innerHTML=(reviews||[]).map(x=>`<article class="review-card"><div class="review-stars">${'★'.repeat(Math.max(1,Math.min(5,Number(x.rating)||5)))}</div><h3>${escapeHTML(x.title||'Customer review')}</h3><p>${escapeHTML(x.body||'')}</p><small>${escapeHTML(x.name||'SWAH customer')}${x.isSample?' · SAMPLE':''}</small></article>`).join('');
  }catch(e){console.warn('Storefront settings unavailable; using built-in content.')}
}
function escapeHTML(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
document.addEventListener('DOMContentLoaded',()=>{const loader=document.getElementById('site-loader');if(loader){let done=false;const hide=()=>{if(done)return;done=true;loader.classList.add('loader-hidden');setTimeout(()=>loader.remove(),650)};/* Reveal after a short minimum brand delay instead of waiting for every image to finish — that gate kept mobile users on the splash far too long. The 4s timer is only a safety cap. */const t0=performance.now();setTimeout(hide,Math.max(0,450-(performance.now()-t0)));setTimeout(hide,4000)}});
