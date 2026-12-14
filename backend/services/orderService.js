const { read, save } = require('../utils/catalog');
const User = require('../models/User');
const Order = require('../models/Order');

// ---- Order quoting (reads catalog JSON) ----
// Pure validation + pricing against the on-disk catalog. Throws a tagged Error
// (statusCode 400) for bad input so routes can map it to the right HTTP code.
function buildOrderQuote(items, customer, coupon) {
  if (!Array.isArray(items) || !items.length || !customer?.name || !/^[0-9]{6}$/.test(String(customer.pin || ''))) throw Object.assign(new Error('Incomplete order details. Please fill your name and 6-digit PIN code.'), { statusCode: 400 });
  const products = read('products.json', []);
  let subtotal = 0;
  const normalized = [];
  for (const item of items) {
    const product = products.find(p => String(p.id) === String(item.id));
    const qty = Math.max(1, Math.min(99, Math.floor(Number(item.qty) || 1)));
    if (!product) throw Object.assign(new Error('A product in your bag is no longer available'), { statusCode: 400 });
    if (Number.isFinite(Number(product.stockQuantity)) && Number(product.stockQuantity) < qty) throw Object.assign(new Error(`Only ${product.stockQuantity} unit(s) left for ${product.name}`), { statusCode: 400 });
    subtotal += Number(product.price) * qty;
    const rawCost = product.costPrice;
    const unitCost = (rawCost === null || rawCost === undefined || rawCost === '') ? null : Number(rawCost);
    normalized.push({ key: String(item.key || ''), id: product.id, name: product.name, price: Number(product.price), unitCost: Number.isFinite(unitCost) && unitCost >= 0 ? unitCost : null, qty, size: String(item.size || ''), color: String(item.color || '') });
  }
  const settings = read('settings.json', {});
  let shipping = 99;
  if (subtotal >= Number(settings.freeShippingAbove || Infinity)) shipping = 0;
  else {
    const pin = String(customer.pin);
    const rule = (settings.shippingRules || []).find(r => r.prefix && pin.startsWith(r.prefix)) || (settings.shippingRules || []).find(r => !r.prefix);
    shipping = Number(rule?.charge ?? 99);
  }
  let discount = 0;
  const couponCode = String(coupon || '').trim().toUpperCase();
  if (couponCode) {
    const c = read('coupons.json', []).find(x => String(x.code || '').toUpperCase() === couponCode && x.active);
    if (!c) throw Object.assign(new Error('Coupon is no longer valid'), { statusCode: 400 });
    if (subtotal < Number(c.minOrder || 0)) throw Object.assign(new Error(`Minimum order value is ₹${c.minOrder}`), { statusCode: 400 });
    discount = Math.min(c.type === 'percent' ? Math.round(subtotal * Number(c.value) / 100) : Number(c.value), subtotal);
  }
  const safeCustomer = { name: String(customer.name || '').trim(), email: String(customer.email || '').trim(), phone: String(customer.phone || '').trim(), address: String(customer.address || '').trim(), city: String(customer.city || '').trim(), state: String(customer.state || '').trim(), pin: String(customer.pin || '').trim() };
  return { items: normalized, customer: safeCustomer, subtotal, shipping, discount, coupon: couponCode, total: Math.max(0, subtotal + shipping - discount) };
}

// Persists the order to MongoDB and decrements catalog stock in products.json.
async function commitOrder(quote, { paymentMethod = 'COD', paymentStatus = 'Pending', status = 'New', razorpayOrderId = null, razorpayPaymentId = null, allowOversell = false, orderId = '', userId = null } = {}) {
  const products = read('products.json', []);
  let inventoryWarning = false;
  const id = orderId || 'SW' + Date.now().toString().slice(-8);
  for (const item of quote.items) {
    const product = products.find(p => String(p.id) === String(item.id));
    if (!product) throw Object.assign(new Error(`${item.name} is no longer available`), { statusCode: 409 });
    if (Number.isFinite(Number(product.stockQuantity)) && Number(product.stockQuantity) < item.qty) {
      if (!allowOversell) throw Object.assign(new Error(`Only ${product.stockQuantity} unit(s) left for ${product.name}`), { statusCode: 409 });
      inventoryWarning = true;
    }
    if (Number.isFinite(Number(product.stockQuantity))) product.stockQuantity = Math.max(0, Number(product.stockQuantity) - item.qty);
    // Keep stockStatus in sync and log an inventory event (capped history)
    if (Number.isFinite(Number(product.stockQuantity))) {
      product.stockStatus = product.stockQuantity <= 0 ? 'Out of stock' : (product.stockQuantity < 5 ? 'Low stock' : 'In stock');
      product.inventoryHistory = product.inventoryHistory || [];
      product.inventoryHistory.push({ event: 'sale', quantity: item.qty, timestamp: new Date().toISOString(), reference: id });
      if (product.inventoryHistory.length > 20) product.inventoryHistory = product.inventoryHistory.slice(-20);
    }
    product.salesCount = (Number(product.salesCount) || 0) + item.qty;
    if (product.salesCount >= 5) product.badges = [...new Set([...(product.badges || []).filter(x => x !== 'Bestseller'), 'Bestseller'])];
  }
  save('products.json', products);
  const costComplete = quote.items.length > 0 && quote.items.every(item => item.unitCost !== null && Number.isFinite(Number(item.unitCost)));
  const costOfGoods = costComplete ? quote.items.reduce((sum, item) => sum + Number(item.unitCost) * Number(item.qty), 0) : null;
  const grossProfit = costComplete ? Number((Number(quote.subtotal) - Number(quote.discount || 0) - costOfGoods).toFixed(2)) : null;
  const order = await Order.create({ id, userId: userId || null, items: quote.items, customer: quote.customer, subtotal: quote.subtotal, shipping: quote.shipping, discount: quote.discount, coupon: quote.coupon, total: quote.total, costOfGoods, grossProfit, costDataComplete: costComplete, paymentMethod, paymentStatus, status, razorpayOrderId, razorpayPaymentId, inventoryWarning, statusHistory: [{ status, timestamp: new Date(), note: 'Order placed', updatedBy: 'system' }] });
  return order;
}

// After checkout, refresh the signed-in user's stored contact details so they pre-fill next time.
async function persistUserContact(userId, customer) {
  if (!userId) return;
  const updates = {};
  for (const k of ['phone', 'address', 'city', 'state', 'pin']) { if (customer[k]) updates[k] = customer[k]; }
  if (Object.keys(updates).length) await User.findByIdAndUpdate(userId, updates).catch(() => {});
}

module.exports = { buildOrderQuote, commitOrder, persistUserContact };
