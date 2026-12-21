// Test WhatsApp notification via Meta WhatsApp Cloud API
// Usage: node test-whatsapp.js [phone]
//   phone: 10-digit Indian number (9358435957) or E.164 (+919358435957)
//
// Requires in backend/.env:
//   WHATSAPP_ACCESS_TOKEN      (Meta Cloud API token)
//   WHATSAPP_PHONE_NUMBER_ID  (your WhatsApp business phone number ID)
require('dotenv').config();
const NotificationService = require('./services/notificationService');

const raw = process.argv[2] || '9358435957';
const digits = raw.replace(/\D/g, '');
const phone = digits.length === 10 ? '+91' + digits : raw.startsWith('+') ? raw : '+' + digits;

console.log('===========================================');
console.log('Testing WhatsApp Cloud API notification');
console.log('===========================================\n');

// --- Preflight checks ---
const missing = [];
if (!process.env.WHATSAPP_ACCESS_TOKEN) missing.push('WHATSAPP_ACCESS_TOKEN');
if (!process.env.WHATSAPP_PHONE_NUMBER_ID) missing.push('WHATSAPP_PHONE_NUMBER_ID');

if (missing.length) {
  console.error('❌ Missing required env vars:\n   ' + missing.join('\n   '));
  console.error('\nAdd these to your .env file and retry.');
  process.exit(1);
}

async function testWhatsApp() {
  const notification = {
    eventType: 'SHIPMENT_OUT_FOR_DELIVERY',
    recipient: { phone, name: 'Vikash', email: '' },
    orderId: 'TEST' + Date.now().toString().slice(-5),
    payload: {}
  };
  const templateData = {
    trackingNumber: 'TRACK' + Date.now().toString().slice(-8),
    carrier: 'Blue Dart',
    estimatedDelivery: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
    storeUrl: process.env.STOREFRONT_URL || 'https://swah.in'
  };

  console.log(`📱 Sending WhatsApp test to ${phone}...`);
  console.log('   Event: SHIPMENT_OUT_FOR_DELIVERY');
  console.log('   Text preview:', NotificationService.buildWhatsAppText(notification, templateData));
  console.log('');

  const result = await NotificationService.sendWhatsApp(notification, templateData);

  if (result.success) {
    console.log(`✓ WhatsApp message sent! Message ID: ${result.messageId}`);
    console.log('\nCheck your phone — the message comes from your SWAH.IN business number.');
  } else {
    console.log(`✗ WhatsApp send FAILED: ${result.errorMessage}`);
    console.log('   Category:', result.errorCategory);
    console.log('\nCommon issues:');
    console.log('  - WHATSAPP_ACCESS_TOKEN expired or wrong (Meta → System Users → Tokens, or the app token of your WhatsApp Business account)');
    console.log('  - WHATSAPP_PHONE_NUMBER_ID must be the phone number ID of a number linked to that token');
    console.log('  - The business phone number must be registered/verified in Meta Business Manager');
    console.log('  - "unsupported recipient" means the number isn\'t a valid WhatsApp user');
  }
}

testWhatsApp();
