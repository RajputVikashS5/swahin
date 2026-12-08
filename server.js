require('dotenv').config();
const express=require('express');
const session=require('express-session');
const helmet=require('helmet');
const rateLimit=require('express-rate-limit');
const multer=require('multer');
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const passport=require('passport');

const connect=require('./db/connect');
const configPassport=require('./config/passport');
const {requireUser,requireAdmin}=require('./middleware/auth');
const User=require('./models/User');
const Order=require('./models/Order');

const app=express(),ROOT=__dirname,DATA=path.join(ROOT,'data');
// Catalog + store config stay in local JSON (admin-managed). User accounts and orders live in MongoDB.
const read=(f,d)=>{try{return JSON.parse(fs.readFileSync(path.join(DATA,f),'utf8'))}catch{return d}};
const save=(f,v)=>fs.writeFileSync(path.join(DATA,f),JSON.stringify(v,null,2));

// ---- Startup validation (Google auth + MongoDB) ----
function requireEnv(name,minLen=1){
  const v=process.env[name];
  if(!v||v.length<minLen){console.error(`Missing or too short: ${name} (minimum ${minLen} chars). Set it in .env.`);process.exit(1);}
}
requireEnv('SESSION_SECRET',24);
requireEnv('MONGODB_URI',10);
requireEnv('GOOGLE_CLIENT_ID',5);
requireEnv('GOOGLE_CLIENT_SECRET',5);
if(!process.env.ADMIN_GOOGLE_EMAILS||!process.env.ADMIN_GOOGLE_EMAILS.trim()){console.error('Set ADMIN_GOOGLE_EMAILS (comma-separated Google email(s) that get admin access) in .env.');process.exit(1);}

app.disable('x-powered-by');
app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:false}));
app.use(express.json({limit:'2mb'}));
app.use(session({name:'swah_session',secret:process.env.SESSION_SECRET,resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:process.env.NODE_ENV==='production'?'strict':'lax',secure:process.env.NODE_ENV==='production',maxAge:1000*60*60*8}}));
app.use(passport.initialize());
app.use(passport.session());
configPassport();

const getClientIp=(req)=>req.headers['x-forwarded-for']?.split(',')[0]||req.socket.remoteAddress;
const loginLimit=rateLimit({windowMs:15*60*1000,limit:20,standardHeaders:true,legacyHeaders:false,keyGenerator:getClientIp});
const authLog=(type,ok,detail='')=>console.log(`[${new Date().toISOString()}] ${ok?'✓':'✗'} ${type}: ${detail}`);

const upload=multer({storage:multer.diskStorage({destination:(req,file,cb)=>cb(null,path.join(ROOT,'uploads')),filename:(req,file,cb)=>cb(null,Date.now()+'-'+file.originalname.replace(/[^a-zA-Z0-9._-]/g,'_'))}),limits:{fileSize:5*1024*1024},fileFilter:(req,file,cb)=>cb(null,/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype))});
fs.mkdirSync(path.join(ROOT,'uploads'),{recursive:true});
app.use('/uploads',express.static(path.join(ROOT,'uploads')));

// ---- Public storefront data (file-based catalog) ----
app.get('/js/products.js',(req,res)=>{const products=read('products.json',[]).map(p=>({...p,images:(p.images||[]).filter(Boolean)}));const settings=read('settings.json',{});res.type('application/javascript').send('window.SWAH_PRODUCTS = '+JSON.stringify(products)+'; window.SWAH_CATALOG = '+JSON.stringify(settings.catalog||{})+'; window.SWAH_CATALOG_IMAGES = '+JSON.stringify(settings.catalogImages||{})+'; window.SWAH_CATALOG_TYPES = '+JSON.stringify(settings.catalogTypes||{})+';');});
app.get('/api/storefront',(req,res)=>{const s=read('settings.json',{});res.json({settings:s,reviews:read('reviews.json',[]).filter(x=>x.visible)})});

// ---- Google authentication (replaces OTP) ----
app.get('/api/auth/google',(req,res,next)=>{
  req.session.returnTo=req.query.next||'/';
  next();
},passport.authenticate('google',{scope:['profile','email']}));
app.get('/api/auth/google/callback',
  passport.authenticate('google',{failureRedirect:'/login.html',session:true}),
  (req,res)=>{
    authLog('GOOGLE_LOGIN','✓',`${req.user?.email||'?'} -> ${req.session.returnTo||'/'}`);
    const to=req.session.returnTo||'/';
    delete req.session.returnTo;
    res.redirect(to);
  }
);
// Returns the signed-in user (from MongoDB) or null. isAdmin tells the admin panel who can get in.
app.get('/api/auth/me',(req,res)=>{
  const u=req.user;
  res.json({user:u?{id:u.id,googleId:u.googleId,email:u.email,name:u.name,avatar:u.avatar,phone:u.phone,address:u.address,city:u.city,state:u.state,pin:u.pin,isAdmin:!!u.isAdmin,createdAt:u.createdAt}:null});
});
app.post('/api/auth/logout',(req,res)=>{
  req.logout(()=>{
    req.session.destroy(()=>res.json({ok:true}));
  });
});
// A signed-in user's own order history, straight from MongoDB.
app.get('/api/user/orders',requireUser,async(req,res)=>{
  try{
    const orders=await Order.find({userId:req.user.id}).sort({createdAt:-1});
    res.json({orders});
  }catch(e){res.status(500).json({error:'Could not load your orders.'});}
});

// ---- Admin (Google accounts on the allowlist) ----
app.post('/api/admin/logout',requireAdmin,(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/admin/data',requireAdmin,async(req,res)=>{
  try{
    const orders=await Order.find().sort({createdAt:-1});
    res.json({products:read('products.json',[]),settings:read('settings.json',{}),coupons:read('coupons.json',[]),reviews:read('reviews.json',[]),orders});
  }catch(e){res.status(500).json({error:'Could not load admin data.'});}
});
app.get('/api/admin/customers',requireAdmin,async(req,res)=>{
  try{
    const customers=await User.find().sort({createdAt:-1});
    res.json({customers});
  }catch(e){res.status(500).json({error:'Could not load customers.'});}
});
app.put('/api/admin/products',requireAdmin,(req,res)=>{if(!Array.isArray(req.body))return res.status(400).json({error:'Expected product list'});save('products.json',req.body);res.json({ok:true})});
app.put('/api/admin/settings',requireAdmin,(req,res)=>{const old=read('settings.json',{});const next={...old,...req.body};save('settings.json',next);res.json({ok:true,settings:next})});
app.put('/api/admin/coupons',requireAdmin,(req,res)=>{if(!Array.isArray(req.body))return res.status(400).json({error:'Expected coupon list'});save('coupons.json',req.body);res.json({ok:true})});
app.put('/api/admin/reviews',requireAdmin,(req,res)=>{if(!Array.isArray(req.body))return res.status(400).json({error:'Expected review list'});save('reviews.json',req.body);res.json({ok:true})});
app.post('/api/admin/upload',requireAdmin,upload.single('image'),(req,res)=>{if(!req.file)return res.status(400).json({error:'Choose a JPG, PNG, WEBP or GIF image (max 5MB)'});res.json({url:'/uploads/'+req.file.filename})});

// ---- Shipping & coupons (file-based config) ----
app.post('/api/shipping/quote',(req,res)=>{const pin=String(req.body.pin||'').trim(),subtotal=Number(req.body.subtotal||0);if(!/^\d{6}$/.test(pin))return res.status(400).json({error:'Enter a valid 6-digit PIN code'});const s=read('settings.json',{});if(subtotal>=Number(s.freeShippingAbove||Infinity))return res.json({charge:0,label:'Free shipping'});const rule=(s.shippingRules||[]).find(r=>r.prefix&&pin.startsWith(r.prefix))||(s.shippingRules||[]).find(r=>!r.prefix);res.json({charge:Number(rule?.charge??99),label:rule?.label||'Standard shipping'})});
app.post('/api/coupon/validate',(req,res)=>{const code=String(req.body.code||'').trim().toUpperCase(),subtotal=Number(req.body.subtotal||0),c=read('coupons.json',[]).find(x=>String(x.code||'').toUpperCase()===code&&x.active);if(!c)return res.status(404).json({error:'Invalid or inactive coupon'});if(subtotal<Number(c.minOrder||0))return res.status(400).json({error:`Minimum order value is ₹${c.minOrder}`});const discount=c.type==='percent'?Math.round(subtotal*c.value/100):Number(c.value);res.json({code,discount:Math.min(discount,subtotal)})});

// ---- Order quoting (reads catalog JSON) ----
function buildOrderQuote(items,customer,coupon){
  if(!Array.isArray(items)||!items.length||!customer?.name||!/^[0-9]{6}$/.test(String(customer.pin||'')))throw Object.assign(new Error('Incomplete order details. Please fill your name and 6-digit PIN code.'),{statusCode:400});
  const products=read('products.json',[]);let subtotal=0;const normalized=[];
  for(const item of items){
    const product=products.find(p=>String(p.id)===String(item.id));
    const qty=Math.max(1,Math.min(99,Math.floor(Number(item.qty)||1)));
    if(!product)throw Object.assign(new Error('A product in your bag is no longer available'),{statusCode:400});
    if(Number.isFinite(Number(product.stockQuantity))&&Number(product.stockQuantity)<qty)throw Object.assign(new Error(`Only ${product.stockQuantity} unit(s) left for ${product.name}`),{statusCode:400});
    subtotal+=Number(product.price)*qty;
    const rawCost=product.costPrice;const unitCost=(rawCost===null||rawCost===undefined||rawCost==='')?null:Number(rawCost);normalized.push({key:String(item.key||''),id:product.id,name:product.name,price:Number(product.price),unitCost:Number.isFinite(unitCost)&&unitCost>=0?unitCost:null,qty,size:String(item.size||''),color:String(item.color||'')});
  }
  const settings=read('settings.json',{});let shipping=99;
  if(subtotal>=Number(settings.freeShippingAbove||Infinity))shipping=0;
  else{const pin=String(customer.pin);const rule=(settings.shippingRules||[]).find(r=>r.prefix&&pin.startsWith(r.prefix))||(settings.shippingRules||[]).find(r=>!r.prefix);shipping=Number(rule?.charge??99);}
  let discount=0;const couponCode=String(coupon||'').trim().toUpperCase();
  if(couponCode){const c=read('coupons.json',[]).find(x=>String(x.code||'').toUpperCase()===couponCode&&x.active);if(!c)throw Object.assign(new Error('Coupon is no longer valid'),{statusCode:400});if(subtotal<Number(c.minOrder||0))throw Object.assign(new Error(`Minimum order value is ₹${c.minOrder}`),{statusCode:400});discount=Math.min(c.type==='percent'?Math.round(subtotal*Number(c.value)/100):Number(c.value),subtotal);}
  const safeCustomer={name:String(customer.name||'').trim(),email:String(customer.email||'').trim(),phone:String(customer.phone||'').trim(),address:String(customer.address||'').trim(),city:String(customer.city||'').trim(),state:String(customer.state||'').trim(),pin:String(customer.pin||'').trim()};
  return {items:normalized,customer:safeCustomer,subtotal,shipping,discount,coupon:couponCode,total:Math.max(0,subtotal+shipping-discount)};
}
// Persists the order to MongoDB and decrements catalog stock in products.json.
async function commitOrder(quote,{paymentMethod='COD',paymentStatus='Pending',status='New',razorpayOrderId=null,razorpayPaymentId=null,allowOversell=false,orderId='',userId=null}={}){
  const products=read('products.json',[]);let inventoryWarning=false;
  for(const item of quote.items){
    const product=products.find(p=>String(p.id)===String(item.id));
    if(!product)throw Object.assign(new Error(`${item.name} is no longer available`),{statusCode:409});
    if(Number.isFinite(Number(product.stockQuantity))&&Number(product.stockQuantity)<item.qty){
      if(!allowOversell)throw Object.assign(new Error(`Only ${product.stockQuantity} unit(s) left for ${product.name}`),{statusCode:409});
      inventoryWarning=true;
    }
    if(Number.isFinite(Number(product.stockQuantity)))product.stockQuantity=Math.max(0,Number(product.stockQuantity)-item.qty);
    product.salesCount=(Number(product.salesCount)||0)+item.qty;
    if(product.salesCount>=5)product.badges=[...new Set([...(product.badges||[]).filter(x=>x!=='Bestseller'),'Bestseller'])];
  }
  save('products.json',products);
  const id=orderId||'SW'+Date.now().toString().slice(-8);
  const costComplete=quote.items.length>0&&quote.items.every(item=>item.unitCost!==null&&Number.isFinite(Number(item.unitCost)));
  const costOfGoods=costComplete?quote.items.reduce((sum,item)=>sum+Number(item.unitCost)*Number(item.qty),0):null;
  const grossProfit=costComplete?Number((Number(quote.subtotal)-Number(quote.discount||0)-costOfGoods).toFixed(2)):null;
  const order=await Order.create({id,userId:userId||null,items:quote.items,customer:quote.customer,subtotal:quote.subtotal,shipping:quote.shipping,discount:quote.discount,coupon:quote.coupon,total:quote.total,costOfGoods,grossProfit,costDataComplete:costComplete,paymentMethod,paymentStatus,status,razorpayOrderId,razorpayPaymentId,inventoryWarning});
  return order;
}
// After checkout, refresh the signed-in user's stored contact details so they pre-fill next time.
async function persistUserContact(userId,customer){
  if(!userId)return;
  const updates={};
  for(const k of ['phone','address','city','state','pin']){if(customer[k])updates[k]=customer[k];}
  if(Object.keys(updates).length)await User.findByIdAndUpdate(userId,updates).catch(()=>{});
}

// ---- Orders (require a signed-in Google user; stored in MongoDB) ----
app.post('/api/orders',requireUser,async(req,res)=>{
  try{
    const {items,customer,paymentMethod='COD',coupon}=req.body||{};
    if(paymentMethod!=='COD')return res.status(400).json({error:'Use the secure online payment flow for prepaid orders.'});
    const quote=buildOrderQuote(items,customer,coupon);
    const order=await commitOrder(quote,{paymentMethod:'COD',paymentStatus:'Pending',status:'New',userId:req.user?.id||null});
    await persistUserContact(req.user?.id||null,quote.customer);
    res.json({ok:true,orderId:order.id,subtotal:quote.subtotal,shipping:quote.shipping,discount:quote.discount,total:quote.total,paymentStatus:'Pending'});
  }catch(e){res.status(e.statusCode||500).json({error:e.message||'Could not place order'});}});

// ---- Razorpay (optional prepaid flow; orders land in MongoDB on capture) ----
function secureEqualsHex(a,b){try{const aa=Buffer.from(String(a),'hex'),bb=Buffer.from(String(b),'hex');return aa.length===bb.length&&aa.length>0&&crypto.timingSafeEqual(aa,bb)}catch{return false}}
const razorpayReady=()=>Boolean(process.env.RAZORPAY_KEY_ID&&process.env.RAZORPAY_KEY_SECRET);
app.get('/api/payments/razorpay/config',(req,res)=>res.json({enabled:razorpayReady(),keyId:razorpayReady()?process.env.RAZORPAY_KEY_ID:''}));
app.post('/api/payments/razorpay/order',requireUser,async(req,res)=>{
  if(!razorpayReady())return res.status(503).json({error:'Online payment is not configured. Add Razorpay test/live keys in .env.'});
  try{
    const quote=buildOrderQuote(req.body?.items,req.body?.customer,req.body?.coupon);
    const amount=Math.round(quote.total*100);if(amount<100)return res.status(400).json({error:'Razorpay payments must be at least ₹1.'});
    const receipt='swah_'+Date.now().toString(36)+'_'+crypto.randomBytes(4).toString('hex');
    const auth=Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const rr=await fetch('https://api.razorpay.com/v1/orders',{method:'POST',headers:{Authorization:`Basic ${auth}`,'Content-Type':'application/json'},body:JSON.stringify({amount,currency:'INR',receipt,notes:{store:'SWAH.IN'}})});
    const data=await rr.json().catch(()=>({}));if(!rr.ok)throw new Error(data.error?.description||'Razorpay could not create the payment order. Check your API keys.');
    const pending=read('payment-pending.json',[]);const internalId='SW'+Date.now().toString().slice(-8);
    pending.unshift({id:internalId,razorpayOrderId:data.id,userId:req.user?.id||null,createdAt:new Date().toISOString(),quote});save('payment-pending.json',pending);
    await persistUserContact(req.user?.id||null,quote.customer);
    res.json({ok:true,keyId:process.env.RAZORPAY_KEY_ID,razorpayOrderId:data.id,amount:data.amount,currency:data.currency,storeOrderId:internalId,quote:{subtotal:quote.subtotal,shipping:quote.shipping,discount:quote.discount,total:quote.total}});
  }catch(e){res.status(e.statusCode||502).json({error:e.message||'Could not start Razorpay checkout'});}});
app.post('/api/payments/razorpay/verify',requireUser,async(req,res)=>{
  if(!razorpayReady())return res.status(503).json({error:'Razorpay is not configured on this server.'});
  try{
    const orderId=String(req.body?.razorpay_order_id||''),paymentId=String(req.body?.razorpay_payment_id||''),signature=String(req.body?.razorpay_signature||'');
    if(!orderId||!paymentId||!signature)return res.status(400).json({error:'Payment verification details are incomplete.'});
    const existing=await Order.findOne({razorpayOrderId:orderId,paymentStatus:'Paid'});
    if(existing)return res.json({ok:true,orderId:existing.id,total:existing.total,paymentStatus:'Paid'});
    const pending=read('payment-pending.json',[]);const draft=pending.find(x=>x.razorpayOrderId===orderId);
    if(!draft)return res.status(404).json({error:'Payment order not found or it has expired. Please contact support before retrying.'});
    const expected=crypto.createHmac('sha256',process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
    if(!secureEqualsHex(expected,signature))return res.status(400).json({error:'Payment signature could not be verified. The order has not been confirmed.'});
    const auth=Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const pr=await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,{headers:{Authorization:`Basic ${auth}`}});
    const payment=await pr.json().catch(()=>({}));
    if(!pr.ok||payment.order_id!==orderId)return res.status(400).json({error:'Payment details could not be confirmed with Razorpay.'});
    if(payment.status!=='captured')return res.status(409).json({error:'Payment is not captured yet. Please do not place the order again; contact support if money was debited.'});
    const order=await commitOrder(draft.quote,{paymentMethod:'Razorpay',paymentStatus:'Paid',status:'New',razorpayOrderId:orderId,razorpayPaymentId:paymentId,allowOversell:true,orderId:draft.id,userId:draft.userId||req.user?.id||null});
    save('payment-pending.json',pending.filter(x=>x.razorpayOrderId!==orderId));
    res.json({ok:true,orderId:order.id,total:order.total,paymentStatus:'Paid'});
  }catch(e){res.status(e.statusCode||502).json({error:e.message||'Payment verification failed'});}});

// ---- Static + fallback ----
app.use('/data',(req,res)=>res.sendStatus(404));
app.use(express.static(ROOT,{extensions:['html','js','css'],dotfiles:'deny'}));
// SPA fallback: any unknown GET that static didn't serve goes to the home page.
app.get('*',async(req,res)=>res.sendFile(path.join(ROOT,'index.html')));
app.use((err,req,res,next)=>{console.error('Unhandled error:',err);res.status(500).json({error:'Something went wrong.'});});

// Start listening IMMEDIATELY. Hostinger's managed Node.js platform expects the
// app to call listen() within a few seconds, so we must NOT gate it on MongoDB:
// the catalog is file-based, so the storefront works even while the DB is still
// connecting or briefly unreachable. Mongo is connected (and retried) in the
// background; only Google sign-in and order persistence depend on it.
app.listen(process.env.PORT||3000,()=>console.log(`SWAH.IN running on port ${process.env.PORT||3000}`));
connect();
