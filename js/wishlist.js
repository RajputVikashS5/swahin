
document.addEventListener('DOMContentLoaded',()=>{let el=document.getElementById('wishlistItems');if(el){let items=SWAH_PRODUCTS.filter(p=>wishlist().includes(p.id));renderProducts('#wishlistItems',items)}});
