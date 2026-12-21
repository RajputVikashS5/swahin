// ============================================================
// Meta WhatsApp Cloud API Service (zero external dependencies)
//
// Required .env settings:
//   WHATSAPP_ACCESS_TOKEN       - Permanent/system user token from Meta
//   WHATSAPP_PHONE_NUMBER_ID    - Phone Number ID from WhatsApp Business API
//   ADMIN_WHATSAPP_NUMBER       - Admin phone(s), comma-separated (e.g. 919876543210)
//
// Optional .env settings:
//   WHATSAPP_ENABLED            - 'false' to force-disable (default: auto when creds set)
//   WHATSAPP_API_VERSION        - Default: v20.0
//   WHATSAPP_DEFAULT_COUNTRY_CODE - Default: 91 (India)
//   STOREFRONT_URL              - Default: https://swah.in
// ============================================================

const API_VERSION = () => process.env.WHATSAPP_API_VERSION || 'v20.0';
const DEFAULT_CC = () => String(process.env.WHATSAPP_DEFAULT_COUNTRY_CODE || '91').replace(/\D/g, '') || '91';

function isWhatsAppConfigured() {
  if (String(process.env.WHATSAPP_ENABLED || '').toLowerCase() === 'false') return false;
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

/**
 * Normalize a phone number to international E.164 digits without '+'.
 * E.g. '+91 98765-43210' -> '919876543210', '9876543210' -> '919876543210'.
 */
function normalizePhone(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `${DEFAULT_CC()}${digits}`;
  if (digits.length < 11 || digits.length > 15) return '';
  return digits;
}

function getAdminWhatsAppNumbers() {
  return String(process.env.ADMIN_WHATSAPP_NUMBER || '')
    .split(',')
    .map(normalizePhone)
    .filter(Boolean);
}

function formatCurrency(amount) {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount || 0);
}

/**
 * Send a WhatsApp message via Meta Cloud API.
 * Uses approved template payload if `templateName` is provided, otherwise text.
 * @returns {Promise<{ok: boolean, skipped?: boolean, messageId?: string, error?: string, to?: string}>}
 */
async function sendWhatsAppMessage(rawTo, text, { templateName = '', templateParams = [] } = {}) {
  const to = normalizePhone(rawTo);
  if (!to) {
    return { ok: false, skipped: true, to: String(rawTo || ''), error: 'Invalid or missing phone number' };
  }

  if (!isWhatsAppConfigured()) {
    console.log(`[WHATSAPP:SKIP] Not configured -> to=${to} preview="${String(text || '').slice(0, 80)}"`);
    return { ok: false, skipped: true, to, error: 'WhatsApp not configured (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID missing)' };
  }

  const endpoint = `https://graph.facebook.com/${API_VERSION()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

  const payload = templateName
    ? {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: templateName,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' },
          components: templateParams.length
            ? [{ type: 'body', parameters: templateParams.map((p) => ({ type: 'text', text: String(p ?? '') })) }]
            : []
        }
      }
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body: String(text || '').slice(0, 4096) }
      };

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data?.error?.message || `HTTP ${res.status}`;
      console.error(`✗ [WHATSAPP] Failed to send to ${to}: ${errMsg}`);
      return { ok: false, to, error: errMsg };
    }

    const messageId = data?.messages?.[0]?.id || '';
    console.log(`✓ [WHATSAPP] Sent to ${to} [id: ${messageId}]`);
    return { ok: true, to, messageId };
  } catch (err) {
    console.error(`✗ [WHATSAPP] Request error for ${to}:`, err.message);
    return { ok: false, to, error: err.message };
  }
}

/**
 * Send welcome WhatsApp message to a newly registered customer.
 */
async function sendWelcomeWhatsApp(user) {
  const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';
  const name = user?.name || 'there';
  const text = [
    `Welcome to *SWAH.IN*, ${name}!`,
    `Your account has been created successfully.`,
    ``,
    `Explore our latest drops: ${storeUrl}/products`,
    `Need help? Reply or email support@swah.in`
  ].join('\n');

  return sendWhatsAppMessage(user?.phone, text, {
    templateName: process.env.WHATSAPP_TEMPLATE_WELCOME || '',
    templateParams: [name, `${storeUrl}/products`]
  });
}

/**
 * Send admin WhatsApp alert when a new user registers.
 * @returns {Promise<Array<{ok: boolean, skipped?: boolean, to?: string, messageId?: string, error?: string}>>}
 */
async function sendAdminNewUserWhatsApp(user) {
  const admins = getAdminWhatsAppNumbers();
  if (!admins.length) {
    return [{ ok: false, skipped: true, to: '', error: 'ADMIN_WHATSAPP_NUMBER not set' }];
  }

  const text = [
    `*SWAH.IN — New User Registered*`,
    `Name: ${user?.name || 'N/A'}`,
    `Email: ${user?.email || 'N/A'}`,
    user?.phone ? `Phone: ${user.phone}` : null,
    `Time: ${new Date().toLocaleString('en-IN')}`
  ].filter(Boolean).join('\n');

  return Promise.all(
    admins.map((num) =>
      sendWhatsAppMessage(num, text, {
        templateName: process.env.WHATSAPP_TEMPLATE_ADMIN_NEW_USER || '',
        templateParams: [user?.name || 'N/A', user?.email || 'N/A']
      })
    )
  );
}

/**
 * Send order confirmation WhatsApp message to customer.
 */
async function sendOrderConfirmationWhatsApp(order) {
  const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';
  const name = order?.customer?.name || 'there';
  const itemsText = (order?.items || [])
    .slice(0, 8)
    .map((i) => `• ${i.name} x${i.qty} — ₹${formatCurrency(i.price * i.qty)}`)
    .join('\n');

  const text = [
    `*SWAH.IN — Order Confirmed!*`,
    `Hi ${name}, thank you for your order.`,
    ``,
    `Order ID: *#${order.id}*`,
    `Payment: ${order.paymentMethod || 'N/A'} (${order.paymentStatus || 'Pending'})`,
    `Total: *₹${formatCurrency(order.total)}*`,
    itemsText ? `\n*Items:*\n${itemsText}` : '',
    ``,
    `Track your order: ${storeUrl}/profile`
  ].filter(Boolean).join('\n');

  return sendWhatsAppMessage(order?.customer?.phone, text, {
    templateName: process.env.WHATSAPP_TEMPLATE_ORDER_CONFIRMED || '',
    templateParams: [name, String(order.id), `₹${formatCurrency(order.total)}`, order.paymentMethod || 'N/A']
  });
}

/**
 * Send order status update WhatsApp message to customer.
 */
async function sendOrderStatusUpdateWhatsApp(order, status, trackingInfo = {}) {
  const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';
  const name = order?.customer?.name || 'there';
  const lines = [
    `*SWAH.IN — Order Update*`,
    `Hi ${name}, your order *#${order.id}* is now *${status}*.`
  ];
  if (trackingInfo.trackingNumber) lines.push(`Tracking #: ${trackingInfo.trackingNumber}`);
  if (trackingInfo.carrier) lines.push(`Carrier: ${trackingInfo.carrier}`);
  if (trackingInfo.estimatedDelivery) {
    lines.push(`Est. Delivery: ${new Date(trackingInfo.estimatedDelivery).toLocaleDateString('en-IN')}`);
  }
  lines.push(``, `Track your order: ${storeUrl}/profile`);

  return sendWhatsAppMessage(order?.customer?.phone, lines.join('\n'), {
    templateName: process.env.WHATSAPP_TEMPLATE_ORDER_STATUS || '',
    templateParams: [name, String(order.id), String(status), trackingInfo.trackingNumber || 'N/A']
  });
}

/**
 * Send payment success WhatsApp message to customer.
 */
async function sendPaymentSuccessWhatsApp(order) {
  const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';
  const name = order?.customer?.name || 'there';
  const text = [
    `*SWAH.IN — Payment Received*`,
    `Hi ${name}, we received *₹${formatCurrency(order.total)}* for order *#${order.id}*.`,
    `Track your order: ${storeUrl}/profile`
  ].join('\n');

  return sendWhatsAppMessage(order?.customer?.phone, text, {
    templateName: process.env.WHATSAPP_TEMPLATE_PAYMENT_SUCCESS || '',
    templateParams: [name, String(order.id), `₹${formatCurrency(order.total)}`]
  });
}

/**
 * Send payment failed WhatsApp message to customer.
 */
async function sendPaymentFailedWhatsApp(data) {
  const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';
  const name = data?.name || 'there';
  const text = [
    `*SWAH.IN — Payment Failed*`,
    `Hi ${name}, your payment of *₹${formatCurrency(data?.amount)}* was not completed, so no order was placed.`,
    data?.reason ? `Reason: ${data.reason}` : null,
    `Try again: ${storeUrl}/checkout`
  ].filter(Boolean).join('\n');

  return sendWhatsAppMessage(data?.phone, text, {
    templateName: process.env.WHATSAPP_TEMPLATE_PAYMENT_FAILED || '',
    templateParams: [name, `₹${formatCurrency(data?.amount)}`, data?.reason || 'Payment incomplete']
  });
}

/**
 * Send admin WhatsApp alert when a new order is placed.
 * @returns {Promise<Array<{ok: boolean, skipped?: boolean, to?: string, messageId?: string, error?: string}>>}
 */
async function sendAdminNewOrderWhatsApp(order) {
  const admins = getAdminWhatsAppNumbers();
  if (!admins.length) {
    return [{ ok: false, skipped: true, to: '', error: 'ADMIN_WHATSAPP_NUMBER not set' }];
  }

  const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';
  const c = order?.customer || {};
  const itemSummary = (order?.items || [])
    .slice(0, 6)
    .map((i) => `• ${i.name} x${i.qty}`)
    .join('\n');

  const text = [
    `*SWAH.IN — NEW ORDER #${order.id}*`,
    `Customer: ${c.name || 'N/A'}`,
    `Phone: ${c.phone || 'N/A'}`,
    `Email: ${c.email || 'N/A'}`,
    `City: ${[c.city, c.state, c.pin].filter(Boolean).join(', ') || 'N/A'}`,
    `Payment: ${order.paymentMethod || 'N/A'} (${order.paymentStatus || 'Pending'})`,
    `Total: *₹${formatCurrency(order.total)}*`,
    itemSummary ? `\n*Items:*\n${itemSummary}` : '',
    `\nAdmin: ${storeUrl}/admin`
  ].filter(Boolean).join('\n');

  return Promise.all(
    admins.map((num) =>
      sendWhatsAppMessage(num, text, {
        templateName: process.env.WHATSAPP_TEMPLATE_ADMIN_NEW_ORDER || '',
        templateParams: [
          String(order.id),
          c.name || 'Customer',
          `₹${formatCurrency(order.total)}`,
          order.paymentMethod || 'N/A'
        ]
      })
    )
  );
}

module.exports = {
  isWhatsAppConfigured,
  normalizePhone,
  getAdminWhatsAppNumbers,
  sendWhatsAppMessage,
  sendWelcomeWhatsApp,
  sendAdminNewUserWhatsApp,
  sendOrderConfirmationWhatsApp,
  sendOrderStatusUpdateWhatsApp,
  sendPaymentSuccessWhatsApp,
  sendPaymentFailedWhatsApp,
  sendAdminNewOrderWhatsApp
};
