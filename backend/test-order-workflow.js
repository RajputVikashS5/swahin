/**
 * Order Workflow Test Script
 * Tests: product lookup -> quote -> commitOrder (stock decrement + auto-quarantine)
 *        -> outbox events -> customer email + Order Manager role alert emails
 */

require('dotenv').config({ path: '.env' });
const mongoose = require('mongoose');
const Product = require('./models/Product');
const Order = require('./models/Order');
const User = require('./models/User');
const Role = require('./models/Role');
const OutboxEvent = require('./models/OutboxEvent');
const { buildOrderQuote, commitOrder } = require('./services/orderService');
const { enqueueOutboxEvent } = require('./utils/outboxEvent');
const { sendOrderConfirmation, sendAdminNewOrderAlert } = require('./utils/emailService');

const TEST_USER_EMAIL = 'vikashrajput935843@gmail.com';

async function resolveOrderManagerEmails() {
  const roles = await Role.find({ slug: 'order-manager' }).select('_id name slug').lean();
  const roleIds = roles.map((r) => r._id);
  if (roleIds.length === 0) return [];
  const users = await User.find({
    role: { $in: roleIds },
    isLocked: { $ne: true },
    email: { $exists: true, $ne: '' }
  }).select('email name').lean();
  return [...new Set(users.map((u) => String(u.email || '').trim().toLowerCase()).filter(Boolean))];
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('✓ Connected to MongoDB Atlas\n');

  try {
    // Step 1: Find an active product with stock
    console.log('Step 1: Finding active product with stock...');
    const product = await Product.findOne({ status: 'active', stockQuantity: { $gt: 0 } }).lean();
    if (!product) throw new Error('No active products with stock available');
    console.log(`  Product: ${product.name} (ID: ${product.id})`);
    console.log(`  Price: ₹${product.price}, Stock before: ${product.stockQuantity}, Status before: ${product.status}\n`);

    // Step 2: Find the test user
    console.log(`Step 2: Finding user ${TEST_USER_EMAIL}...`);
    const user = await User.findOne({ email: TEST_USER_EMAIL }).lean();
    if (!user) throw new Error(`User ${TEST_USER_EMAIL} not found`);
    console.log(`  User: ${user.name} (${user.email})\n`);

    // Step 3: Build order quote
    console.log('Step 3: Building order quote (server-side pricing)...');
    const items = [{ id: product.id, qty: 1, size: '', color: '', key: '' }];
    const customer = {
      name: user.name || 'Test Customer',
      email: user.email || '',
      phone: user.phone || '9999999999',
      address: user.address || 'Test Address',
      city: user.city || 'Delhi',
      state: user.state || 'Delhi',
      pin: user.pin && /^[0-9]{6}$/.test(String(user.pin)) ? String(user.pin) : '110001'
    };
    const quote = await buildOrderQuote(items, customer, null);
    console.log(`  Subtotal: ₹${quote.subtotal}`);
    console.log(`  Shipping: ₹${quote.shipping}`);
    console.log(`  GST (${quote.gstRate}%): ₹${quote.gst}`);
    console.log(`  Total: ₹${quote.total}\n`);

    // Step 4: Simulate Razorpay payment success -> commit order
    console.log('Step 4: Simulating payment success and committing order...');
    const razorpayOrderId = 'rzp_test_' + Date.now();
    const razorpayPaymentId = 'pay_test_' + Date.now();
    const orderId = 'SW' + Date.now().toString().slice(-8);

    const order = await commitOrder(quote, {
      paymentMethod: 'Razorpay',
      paymentStatus: 'Paid',
      status: 'Confirmed',
      razorpayOrderId,
      razorpayPaymentId,
      reserved: false,
      orderId,
      userId: user._id.toString(),
      allowOversell: true
    });

    const afterProduct = await Product.findOne({ id: product.id }).lean();
    console.log(`  Order #${order.id} created successfully`);
    console.log(`  Total: ₹${order.total}, Payment Status: ${order.paymentStatus}`);
    console.log(`  Stock after: ${afterProduct?.stockQuantity}, Status after: ${afterProduct?.status}\n`);

    // Step 5: Queue outbox events
    console.log('Step 5: Queuing notification emails...');
    const placedKey = `order.placed:${order.id}:Razorpay`;
    const adminKey = `admin.new_order:${order.id}:Razorpay`;
    await enqueueOutboxEvent('order.placed', placedKey, {
      orderId: order.id,
      userId: order.userId,
      customer: order.customer,
      total: order.total,
      paymentMethod: 'Razorpay'
    });
    await enqueueOutboxEvent('admin.new_order', adminKey, {
      orderId: order.id,
      userId: order.userId,
      customer: order.customer,
      total: order.total,
      paymentMethod: 'Razorpay'
    });
    console.log(`  Queued: ${placedKey}, ${adminKey}\n`);

    // Step 6: Send customer confirmation email
    console.log('Step 6: Sending customer confirmation email...');
    const orderDoc = await Order.findOne({ id: order.id }).lean();
    const customerSent = await sendOrderConfirmation(orderDoc);
    console.log(`  Customer email (${orderDoc.customer.email}): ${customerSent ? 'SENT' : 'FAILED'}\n`);

    // Step 7: Resolve Order Manager recipients & send admin alerts
    console.log('Step 7: Sending admin alerts to all Order Manager users...');
    const orderManagers = await resolveOrderManagerEmails();
    const fallbackAdmin = process.env.ADMIN_ALERT_EMAIL ? [process.env.ADMIN_ALERT_EMAIL.trim().toLowerCase()] : [];
    const recipients = orderManagers.length > 0 ? orderManagers : fallbackAdmin;
    console.log(`  Order Manager users found (${orderManagers.length}): ${orderManagers.length ? orderManagers.join(', ') : 'none (falling back to ADMIN_ALERT_EMAIL)'}`);
    console.log(`  Target recipients: ${recipients.length ? recipients.join(', ') : 'none'}`);
    const adminSent = await sendAdminNewOrderAlert(orderDoc, recipients);
    console.log(`  Admin alert email: ${adminSent ? 'SENT' : 'FAILED'}\n`);

    // Mark outbox events for this test order so they aren't re-sent by the background worker if sent
    if (customerSent) {
      await OutboxEvent.updateOne({ dedupeKey: placedKey }, { $set: { status: 'sent', sentAt: new Date() } }).catch(() => {});
    }
    if (adminSent) {
      await OutboxEvent.updateOne({ dedupeKey: adminKey }, { $set: { status: 'sent', sentAt: new Date() } }).catch(() => {});
    }

    console.log('========================================');
    console.log('ORDER WORKFLOW TEST COMPLETE');
    console.log('========================================');
    console.log(`Order #${order.id}`);
    console.log(`Customer: ${TEST_USER_EMAIL}`);
    console.log(`Product: ${product.name}`);
    console.log(`Stock: ${product.stockQuantity} -> ${afterProduct?.stockQuantity} (${afterProduct?.status})`);
    console.log(`Amount: ₹${order.total}`);
    console.log(`Customer Email: ${customerSent ? 'SENT' : 'FAILED'}`);
    console.log(`Order Manager Alert: ${adminSent ? 'SENT' : 'FAILED'}`);
    console.log('========================================\n');
  } finally {
    await mongoose.disconnect();
    console.log('✓ Disconnected from MongoDB');
  }
}

main().catch(async (err) => {
  console.error('✗ Test failed:', err.message);
  try { await mongoose.disconnect(); } catch { }
  process.exit(1);
});
