// Test email service with Brevo SMTP
// Usage: node test-email-service.js [recipient@email.com]
//
// If you pass an email address as the first argument, it tests delivery
// to that address (great for verifying SMTP works end-to-end).
require('dotenv').config();

const { sendOrderConfirmation, sendOrderStatusUpdate } = require('./utils/emailService');

// Sample order for testing
const recipient = process.argv[2] || 'swahin247@gmail.com';

const sampleOrder = {
  id: 'TEST' + Date.now().toString().slice(-5),
  customer: {
    name: 'Test User',
    email: recipient,
    phone: '9876543210',
    address: '123 Test Street',
    city: 'Test City',
    state: 'Test State',
    pin: '123456'
  },
  items: [
    { name: 'Test Product A', price: 999, qty: 1, size: 'M', color: 'Black' },
    { name: 'Test Product B', price: 499, qty: 2, size: 'L', color: 'Blue' }
  ],
  subtotal: 1997,
  shipping: 99,
  discount: 0,
  total: 2096,
  paymentMethod: 'COD',
  paymentStatus: 'Pending',
  status: 'New'
};

console.log('===========================================');
console.log('Testing Brevo SMTP Email Service');
console.log('===========================================\n');

// --- Preflight checks ---
const missing = [];
if (!process.env.EMAIL_SMTP_USER) missing.push('EMAIL_SMTP_USER');
if (!process.env.EMAIL_SMTP_PASS) missing.push('EMAIL_SMTP_PASS');
if (!process.env.EMAIL_FROM) missing.push('EMAIL_FROM');

if (missing.length) {
  console.error('❌ Missing required env vars:\n   ' + missing.join('\n   '));
  console.error('\nAdd these to your .env file:');
  console.error(`   BREVO_SMTP_HOST=smtp-relay.brevo.com   (optional, this is the default)`);
  console.error(`   BREVO_SMTP_PORT=587                     (optional, this is the default)`);
  console.error('   EMAIL_SMTP_USER=your-brevo-email@swah.in   (username = your Brevo email)');
  console.error('   EMAIL_SMTP_PASS=paste-your-smtp-key-here   (Brevo -> Transactional Email -> SMTP Keys)');
  console.error(`   EMAIL_FROM=your-brevo-email@swah.in`);
  process.exit(1);
}

async function testEmails() {
  try {
    console.log(`📧 Sending order confirmation email to ${recipient}...`);
    const result1 = await sendOrderConfirmation(sampleOrder);
    if (result1) {
      console.log('✓ Order confirmation email sent!');
      console.log(`  To: ${recipient}`);
      console.log(`  Order: #${sampleOrder.id}`);
    } else {
      console.log('✗ Order confirmation email FAILED');
    }

    console.log('\n📧 Sending status update email...');
    const result2 = await sendOrderStatusUpdate(sampleOrder, 'Shipped', {
      trackingNumber: 'TRACK123456789',
      carrier: 'Blue Dart',
      estimatedDelivery: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
    });
    if (result2) {
      console.log('✓ Status update email sent!');
      console.log(`  To: ${recipient}`);
      console.log(`  Status: Shipped`);
    } else {
      console.log('✗ Status update email FAILED');
    }

    console.log('\nCheck your inbox (and spam folder) for both emails.');
  } catch (error) {
    console.error('❌ Email test failed:', error.message);
    console.error('\nCommon issues:');
    console.error('  - EMAIL_SMTP_USER is not your Brevo account email');
    console.error('  - EMAIL_SMTP_PASS is not a valid SMTP key');
    console.error('  - Port 587 is blocked (try BREVO_SMTP_PORT=465)');
    console.error('  - Your Brevo account has no SMTP-enabled plan');
  }
}

testEmails();