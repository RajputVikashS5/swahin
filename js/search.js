
document.addEventListener('DOMContentLoaded',()=>{let f=document.getElementById('searchForm'),i=document.getElementById('searchInput');if(f)f.addEventListener('submit',e=>{e.preventDefault();location.href='search.html?q='+encodeURIComponent(i.value.trim())})});
