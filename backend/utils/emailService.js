const nodemailer = require('nodemailer');

// ============================================================
// Brevo SMTP transporter
//
// Brevo SMTP settings:
//   Host:  smtp-relay.brevo.com
//   Port:  587 (TLS) or 465 (SSL)
//   User:  your Brevo email (e.g. support@swah.in)
//   Pass:  your SMTP key (Brevo Dashboard -> Transactional Email
//          -> SMTP Keys -> "My SMTP Keys")
//
// The values come from .env:
//   BREVO_SMTP_HOST, BREVO_SMTP_PORT, EMAIL_SMTP_USER,
//   EMAIL_SMTP_PASS, EMAIL_FROM, EMAIL_FROM_NAME
// ============================================================

const smtpConfig = {
  host: process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com',
  port: parseInt(process.env.BREVO_SMTP_PORT || '587', 10),
  secure: parseInt(process.env.BREVO_SMTP_PORT || '587', 10) === 465, // SSL on 465
  auth: {
    user: process.env.EMAIL_SMTP_USER || '',
    pass: process.env.EMAIL_SMTP_PASS || ''
  }
};

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  const user = smtpConfig.auth.user;
  const pass = smtpConfig.auth.pass;

  if (!user || !pass) {
    console.error('[EMAIL] SMTP credentials missing. Set EMAIL_SMTP_USER and EMAIL_SMTP_PASS in .env');
    // Return a noop transporter so we don't crash; sending will just fail clearly.
    transporter = {
      sendMail: async () => {
        throw new Error('SMTP not configured (EMAIL_SMTP_USER / EMAIL_SMTP_PASS missing in .env)');
      }
    };
    return transporter;
  }

  transporter = nodemailer.createTransport({
    host: smtpConfig.host,
    port: smtpConfig.port,
    secure: smtpConfig.secure,
    pool: true,
    maxSocketCount: 1,
    auth: { user, pass }
  });

  console.log(`[EMAIL] SMTP transporter ready -> ${smtpConfig.host}:${smtpConfig.port}`);
  return transporter;
}

function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return String(text || '').replace(/[&<>"']/g, m => map[m]);
}

function formatCurrency(amount) {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount || 0);
}

function getSender() {
  return {
    name: process.env.EMAIL_FROM_NAME || 'SWAH.IN',
    address: process.env.EMAIL_FROM || 'orders@swah.in'
  };
}

/**
 * Build a short, safe diagnostic string for auth failures.
 * Shows what we attempted WITHOUT printing the full SMTP key.
 */
function smtpDiag() {
  const user = process.env.EMAIL_SMTP_USER || '(none)';
  const pass = process.env.EMAIL_SMTP_PASS || '(none)';
  const keyMask = pass ? pass.slice(0, 8) + '...' + pass.slice(-4) + ` (${pass.length} chars)` : '(empty)';
  return `host=${smtpConfig.host}:${smtpConfig.port} user="${user}" key=${keyMask} from="${getSender().address}"`;
}

/**
 * Send order confirmation email
 * @param {Object} order - Order document from MongoDB
 * @returns {Promise<boolean>}
 */
async function sendOrderConfirmation(order) {
  try {
    const { customer, items, subtotal, shipping, discount, total, id, paymentMethod, paymentStatus } = order;

    if (!customer || !customer.email) {
      console.warn(`[EMAIL] No customer email for order #${id}; skipping confirmation`);
      return false;
    }

    const itemsHTML = items.map(item => `
      <tr style="border-bottom: 1px solid #e0e0e0;">
        <td style="padding: 12px 8px; text-align: left;">${escapeHtml(item.name)}</td>
        <td style="padding: 12px 8px; text-align: center;">${item.qty}</td>
        <td style="padding: 12px 8px; text-align: right;">₹${formatCurrency(item.price * item.qty)}</td>
      </tr>
    `).join('');

    const discountRow = discount > 0 ? `
      <tr>
        <td colspan="2" style="padding: 12px 8px; text-align: right; font-weight: 600;">Discount:</td>
        <td style="padding: 12px 8px; text-align: right; color: #2a9d8f;">-₹${formatCurrency(discount)}</td>
      </tr>
    ` : '';

    const codWarning = paymentMethod === 'COD' ? `
      <div style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 15px; margin: 20px 0; border-radius: 4px;">
        <p style="margin: 0; color: #856404;"><strong>⚠️ Cash on Delivery:</strong></p>
        <p style="margin: 8px 0 0; color: #856404;">Please keep ₹${formatCurrency(total)} ready in cash when our delivery partner arrives.</p>
      </div>
    ` : '';

    const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';

    const emailHTML = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="margin:0;padding:0;background:#f9f9f9;font-family:Arial,sans-serif;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;">
          <div style="background:linear-gradient(135deg,#000 0%,#1a1a1a 100%);color:#fff;padding:30px 20px;text-align:center;">
            <h1 style="margin:0;font-size:28px;font-weight:bold;">SWAH.IN</h1>
            <p style="margin:8px 0 0;font-size:14px;opacity:0.9;">Order Confirmation</p>
          </div>

          <div style="padding:30px 20px;color:#333;line-height:1.6;">
            <p style="font-size:18px;margin-bottom:20px;">Thank you for your order, <strong>${escapeHtml(customer.name)}</strong>!</p>

            <p>Your order has been received and is being processed. We'll keep you updated on the status.</p>

            <div style="background:#f0f0f0;padding:15px;border-radius:6px;margin:20px 0;border-left:4px solid #000;">
              <strong style="display:block;font-size:12px;color:#666;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px;">Order Number</strong>
              <span style="font-size:20px;color:#000;font-weight:bold;">#${escapeHtml(id)}</span>
            </div>

            <div style="font-size:16px;font-weight:bold;margin-top:25px;margin-bottom:12px;border-bottom:2px solid #f0f0f0;padding-bottom:8px;">📦 Order Details</div>
            <table style="width:100%;border-collapse:collapse;margin:15px 0;">
              <thead>
                <tr>
                  <th style="background:#f5f5f5;padding:12px 8px;text-align:left;font-weight:600;font-size:13px;color:#666;text-transform:uppercase;">Item</th>
                  <th style="background:#f5f5f5;padding:12px 8px;text-align:center;width:60px;font-weight:600;font-size:13px;color:#666;">Qty</th>
                  <th style="background:#f5f5f5;padding:12px 8px;text-align:right;width:100px;font-weight:600;font-size:13px;color:#666;">Price</th>
                </tr>
              </thead>
              <tbody>
                ${itemsHTML}
                <tr>
                  <td colspan="2" style="padding:12px 8px;text-align:right;font-weight:600;">Subtotal:</td>
                  <td style="padding:12px 8px;text-align:right;">₹${formatCurrency(subtotal)}</td>
                </tr>
                <tr>
                  <td colspan="2" style="padding:12px 8px;text-align:right;font-weight:600;">Shipping:</td>
                  <td style="padding:12px 8px;text-align:right;">₹${shipping === 0 ? 'FREE' : formatCurrency(shipping)}</td>
                </tr>
                ${discountRow}
                <tr>
                  <td colspan="2" style="padding:15px 8px;text-align:right;font-weight:bold;font-size:16px;border-top:2px solid #000;border-bottom:2px solid #000;">Total Amount:</td>
                  <td style="padding:15px 8px;text-align:right;font-weight:bold;font-size:16px;border-top:2px solid #000;border-bottom:2px solid #000;">₹${formatCurrency(total)}</td>
                </tr>
              </tbody>
            </table>

            <div style="font-size:16px;font-weight:bold;margin-top:25px;margin-bottom:12px;border-bottom:2px solid #f0f0f0;padding-bottom:8px;">📍 Delivery Address</div>
            <div style="background:#f5f5f5;padding:15px;border-radius:6px;font-size:14px;line-height:1.8;margin:15px 0;">
              <strong>${escapeHtml(customer.name)}</strong><br>
              ${escapeHtml(customer.address)}<br>
              ${escapeHtml(customer.city)}, ${escapeHtml(customer.state)} ${escapeHtml(customer.pin)}<br>
              <strong>Phone:</strong> ${escapeHtml(customer.phone)}
            </div>

            <div style="font-size:16px;font-weight:bold;margin-top:25px;margin-bottom:12px;border-bottom:2px solid #f0f0f0;padding-bottom:8px;">💳 Payment Information</div>
            <div style="background:#f5f5f5;padding:15px;border-radius:6px;margin:15px 0;">
              <p style="margin:0 0 8px;"><strong>Payment Method:</strong> ${paymentMethod === 'COD' ? 'Cash on Delivery' : 'Online Payment'}</p>
              <p style="margin:0;"><strong>Payment Status:</strong> ${escapeHtml(paymentStatus)}</p>
            </div>

            ${codWarning}

            <p style="margin-top:25px;color:#666;font-size:14px;">
              <strong>What happens next?</strong><br>
              Our team will review and confirm your order within a few hours. You'll receive an email notification once your order is confirmed and ready for dispatch.
            </p>

            <div style="text-align:center;margin:20px 0;">
              <a href="${storeUrl}/profile" style="display:inline-block;background:#000;color:#fff;padding:12px 24px;border-radius:4px;text-decoration:none;font-weight:600;">Track Your Order</a>
            </div>

            <p style="margin-top:25px;color:#999;font-size:13px;">
              If you have any questions, please reply to this email or contact us at <a href="mailto:support@swah.in" style="color:#000;">support@swah.in</a>
            </p>
          </div>

          <div style="background:#f5f5f5;padding:20px;text-align:center;font-size:12px;color:#666;border-top:1px solid #e0e0e0;">
            <p style="margin:0 0 10px;">
              © 2026 SWAH.IN. All rights reserved.<br>
              <a href="${storeUrl}" style="color:#000;text-decoration:none;">Visit our store</a> |
              <a href="${storeUrl}/return-refund" style="color:#000;text-decoration:none;">Returns &amp; Refunds</a>
            </p>
          </div>
        </div>
      </body>
      </html>
    `;

    const info = await getTransporter().sendMail({
      from: `"${getSender().name}" <${getSender().address}>`,
      to: customer.email,
      replyTo: `support@swah.in`,
      subject: `Order Confirmation #${id} - SWAH.IN`,
      html: emailHTML
    });

    console.log(`✓ Order confirmation email sent to ${customer.email} (Order #${id}) [id: ${info.messageId}]`);
    return true;
  } catch (error) {
    console.error('✗ Failed to send order confirmation email:', error.message);
    console.error('  SMTP attempt →', smtpDiag());
    if (/535|auth|login/i.test(error.message)) {
      console.error('  ↳ 535 Authentication failed: Brevo rejected the username/key.');
      console.error('    1. EMAIL_SMTP_USER must be an email VERIFIED in Brevo (Campaigns → Senders & Domains).');
      console.error('    2. EMAIL_SMTP_PASS must be an SMTP key (Brevo → Transactional Email → SMTP Keys), not the API key.');
      console.error('    3. If support@swah.in is "To verify" (not green), log in with your Brevo account email instead.');
    }
    return false;
  }
}

/**
 * Send order status update email
 * @param {Object} order - Order document from MongoDB
 * @param {string} newStatus - New order status
 * @param {Object} trackingInfo - Optional { trackingNumber, carrier, estimatedDelivery }
 * @returns {Promise<boolean>}
 */
async function sendOrderStatusUpdate(order, newStatus, trackingInfo = {}) {
  try {
    const { customer, id, total } = order;
    const { trackingNumber, carrier, estimatedDelivery } = trackingInfo;

    if (!customer || !customer.email) {
      console.warn(`[EMAIL] No customer email for order #${id}; skipping status update`);
      return false;
    }

    const statusMessages = {
      'Confirmed': 'Your order has been confirmed and will be processed soon.',
      'Processing': 'Your order is being packed and prepared for shipment.',
      'Shipped': `Your order has been shipped and is on its way! ${trackingNumber ? `You can track it using: ${trackingNumber}` : ''}`,
      'Delivered': 'Your order has been delivered successfully. Thank you for shopping with us!',
      'Cancelled': 'Your order has been cancelled. If you have any questions, please contact our support team.',
      'Refund Requested': 'We have received your refund request and will process it shortly.',
      'Refunded': 'Your refund has been processed and will reflect in your account within 5-7 business days.'
    };

    const statusEmojis = {
      'Confirmed': '✓',
      'Processing': '📦',
      'Shipped': '🚚',
      'Delivered': '✓',
      'Cancelled': '✗',
      'Refund Requested': '⟳',
      'Refunded': '✓'
    };

    const statusColors = {
      'Confirmed': '#4CAF50',
      'Processing': '#2196F3',
      'Shipped': '#FF9800',
      'Delivered': '#2a9d8f',
      'Cancelled': '#f44336',
      'Refund Requested': '#FF9800',
      'Refunded': '#2a9d8f'
    };

    const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';

    const trackingHTML = trackingNumber ? `
      <div style="background:#e3f2fd;border-left:4px solid #2196F3;padding:15px;margin:15px 0;border-radius:4px;">
        <p style="margin:0 0 8px;"><strong>📍 Tracking Information</strong></p>
        <p style="margin:0;"><strong>Tracking Number:</strong> ${escapeHtml(trackingNumber)}</p>
        ${carrier ? `<p style="margin:8px 0 0;"><strong>Carrier:</strong> ${escapeHtml(carrier)}</p>` : ''}
        ${estimatedDelivery ? `<p style="margin:8px 0 0;"><strong>Est. Delivery:</strong> ${new Date(estimatedDelivery).toLocaleDateString('en-IN')}</p>` : ''}
      </div>
    ` : '';

    const emailHTML = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="margin:0;padding:0;background:#f9f9f9;font-family:Arial,sans-serif;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;">
          <div style="background:linear-gradient(135deg,#000 0%,#1a1a1a 100%);color:#fff;padding:30px 20px;text-align:center;">
            <h1 style="margin:0;font-size:28px;font-weight:bold;">SWAH.IN</h1>
            <p style="margin:8px 0 0;font-size:14px;opacity:0.9;">Order Status Update</p>
          </div>

          <div style="padding:30px 20px;color:#333;line-height:1.6;">
            <p>Hi ${escapeHtml(customer.name)},</p>

            <div style="background:${statusColors[newStatus] || '#000'};color:#fff;padding:20px;border-radius:8px;text-align:center;margin:20px 0;">
              <span style="font-size:36px;display:block;margin-bottom:10px;">${statusEmojis[newStatus] || '📦'}</span>
              <h2 style="margin:0;font-size:24px;">${escapeHtml(newStatus)}</h2>
              <p style="margin:8px 0 0;opacity:0.95;font-size:14px;">${statusMessages[newStatus] || ''}</p>
            </div>

            <div style="background:#f5f5f5;padding:15px;border-radius:6px;margin:15px 0;">
              <p style="margin:8px 0;font-size:14px;"><strong>Order #:</strong> ${escapeHtml(id)}</p>
              <p style="margin:8px 0;font-size:14px;"><strong>Amount:</strong> ₹${formatCurrency(total)}</p>
              <p style="margin:8px 0;font-size:14px;"><strong>Updated:</strong> ${new Date().toLocaleString('en-IN')}</p>
            </div>

            ${trackingHTML}

            <div style="text-align:center;margin:15px 0;">
              <a href="${storeUrl}/profile" style="display:inline-block;background:#000;color:#fff;padding:12px 24px;border-radius:4px;text-decoration:none;font-weight:600;">View Full Order Details</a>
            </div>

            <p style="margin-top:20px;color:#666;font-size:14px;">
              If you have any questions about your order, please <a href="mailto:support@swah.in" style="color:#000;">contact us</a>.
            </p>
          </div>

          <div style="background:#f5f5f5;padding:20px;text-align:center;font-size:12px;color:#666;border-top:1px solid #e0e0e0;">
            <p style="margin:0;">© 2026 SWAH.IN. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const info = await getTransporter().sendMail({
      from: `"${getSender().name}" <${getSender().address}>`,
      to: customer.email,
      replyTo: `support@swah.in`,
      subject: `Order #${id} - ${newStatus}`,
      html: emailHTML
    });

    console.log(`✓ Status update email sent to ${customer.email} (Status: ${newStatus}) [id: ${info.messageId}]`);
    return true;
  } catch (error) {
    console.error('✗ Failed to send status update email:', error.message);
    console.error('  SMTP attempt →', smtpDiag());
    if (/535|auth|login/i.test(error.message)) {
      console.error('  ↳ 535 Authentication failed: see the order-confirmation fix above (verified sender + correct SMTP key).');
    }
    return false;
  }
}

/**
 * Send a low-stock / out-of-stock alert to the admin.
 * Best-effort: only sends when ADMIN_ALERT_EMAIL is set in .env.
 * @param {Array<{name:string,stockQuantity:number,stockStatus:string}>} products
 * @returns {Promise<boolean>} true if sent, false if skipped/failed
 */
async function sendInventoryAlertEmail(products) {
  const to = process.env.ADMIN_ALERT_EMAIL;
  if (!to) {
    console.warn('[EMAIL] ADMIN_ALERT_EMAIL not set; skipping inventory alert');
    return false;
  }

  const rows = (products || []).map(p => `
    <tr>
      <td style="padding:8px;">${escapeHtml(p.name)}</td>
      <td style="padding:8px;text-align:center;">${Number(p.stockQuantity) || 0}</td>
      <td style="padding:8px;text-align:right;color:${Number(p.stockQuantity) <= 0 ? '#f44336' : '#FF9800'};font-weight:600;">${escapeHtml(p.stockStatus || (Number(p.stockQuantity) <= 0 ? 'Out of stock' : 'Low stock'))}</td>
    </tr>
  `).join('');

  const emailHTML = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="UTF-8"></head>
    <body style="margin:0;padding:0;background:#f9f9f9;font-family:Arial,sans-serif;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;">
        <div style="background:#f44336;color:#fff;padding:20px;text-align:center;">
          <h2 style="margin:0;font-size:20px;">⚠️ Inventory Alert</h2>
          <p style="margin:8px 0 0;font-size:13px;opacity:.9;">Products running low on SWAH.IN</p>
        </div>
        <div style="padding:24px;color:#333;line-height:1.6;">
          <p><strong>${(products || []).length} product(s)</strong> need restocking. Please update stock in the admin panel to avoid failed COD orders.</p>
          <table style="width:100%;border-collapse:collapse;margin:15px 0;">
            <thead>
              <tr style="background:#f5f5f5;">
                <th style="padding:10px 8px;text-align:left;font-size:12px;color:#666;text-transform:uppercase;">Product</th>
                <th style="padding:10px 8px;text-align:center;font-size:12px;color:#666;text-transform:uppercase;">Qty Left</th>
                <th style="padding:10px 8px;text-align:right;font-size:12px;color:#666;text-transform:uppercase;">Status</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <p style="margin-top:16px;"><a href="${process.env.STOREFRONT_URL || 'https://swah.in'}/admin" style="display:inline-block;background:#000;color:#fff;padding:11px 22px;border-radius:4px;text-decoration:none;font-weight:600;">Open Admin Panel</a></p>
        </div>
        <div style="background:#f5f5f5;padding:16px;text-align:center;font-size:11px;color:#666;border-top:1px solid #e0e0e0;">
          Automated inventory alert from SWAH.IN · ${new Date().toLocaleString('en-IN')}
        </div>
      </div>
    </body>
    </html>
  `;

  try {
    const info = await getTransporter().sendMail({
      from: `"${getSender().name}" <${getSender().address}>`,
      to,
      subject: `[SWAH.IN] ${products.length} product(s) low on stock`,
      html: emailHTML
    });
    console.log(`✓ Inventory alert sent to ${to} (${products.length} products) [id: ${info.messageId}]`);
    return true;
  } catch (error) {
    console.error('✗ Failed to send inventory alert:', error.message);
    console.error('  SMTP attempt →', smtpDiag());
    return false;
  }
}

/**
 * Send a welcome email to a newly registered customer.
 * Triggered via outbox event `user.registered` (config/passport.js).
 * @param {Object} user - { name, email }
 * @returns {Promise<boolean>}
 */
async function sendWelcomeEmail(user) {
  try {
    if (!user || !user.email) {
      console.warn('[EMAIL] No recipient email for welcome; skipping');
      return false;
    }

    const name = escapeHtml(user.name || '');
    const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';

    const emailHTML = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="margin:0;padding:0;background:#f9f9f9;font-family:Arial,sans-serif;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;">
          <div style="background:linear-gradient(135deg,#000 0%,#1a1a1a 100%);color:#fff;padding:30px 20px;text-align:center;">
            <h1 style="margin:0;font-size:28px;font-weight:bold;">SWAH.IN</h1>
            <p style="margin:8px 0 0;font-size:14px;opacity:0.9;">Welcome</p>
          </div>

          <div style="padding:30px 20px;color:#333;line-height:1.6;">
            <p style="font-size:18px;margin-bottom:20px;">Hi <strong>${name || 'there'}</strong>,</p>
            <p>Your SWAH.IN account has been created. Sign in with the same Google account to browse the store, track your orders and save your delivery details.</p>

            <div style="background:#f5f5f5;padding:15px;border-radius:6px;font-size:14px;line-height:1.8;margin:20px 0;">
              <p style="margin:0;"><strong>Registered email:</strong> ${escapeHtml(user.email)}</p>
            </div>

            <div style="text-align:center;margin:24px 0;">
              <a href="${storeUrl}" style="display:inline-block;background:#000;color:#fff;padding:12px 24px;border-radius:4px;text-decoration:none;font-weight:600;">Start Shopping</a>
            </div>

            <p style="color:#666;font-size:14px;">Questions? Reply to this email or write to <a href="mailto:support@swah.in" style="color:#000;">support@swah.in</a>.</p>
          </div>

          <div style="background:#f5f5f5;padding:20px;text-align:center;font-size:12px;color:#666;border-top:1px solid #e0e0e0;">
            <p style="margin:0;">© 2026 SWAH.IN. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const info = await getTransporter().sendMail({
      from: `"${getSender().name}" <${getSender().address}>`,
      to: user.email,
      replyTo: 'support@swah.in',
      subject: `Welcome to SWAH.IN${name ? ', ' + name : ''}!`,
      html: emailHTML
    });

    console.log(`✓ Welcome email sent to ${user.email} [id: ${info.messageId}]`);
    return true;
  } catch (error) {
    console.error('✗ Failed to send welcome email:', error.message);
    console.error('  SMTP attempt →', smtpDiag());
    return false;
  }
}

/**
 * Send a payment-success email for a confirmed prepaid order.
 * Triggered via outbox event `payment.success`.
 * @param {Object} order - Order document (must include customer, total, razorpayPaymentId)
 * @returns {Promise<boolean>}
 */
async function sendPaymentSuccessEmail(order) {
  try {
    const { customer, id, total, razorpayPaymentId, paymentMethod } = order;

    if (!customer || !customer.email) {
      console.warn(`[EMAIL] No customer email for order #${id}; skipping payment success`);
      return false;
    }

    const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';

    const emailHTML = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="margin:0;padding:0;background:#f9f9f9;font-family:Arial,sans-serif;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;">
          <div style="background:linear-gradient(135deg,#000 0%,#1a1a1a 100%);color:#fff;padding:30px 20px;text-align:center;">
            <h1 style="margin:0;font-size:28px;font-weight:bold;">SWAH.IN</h1>
            <p style="margin:8px 0 0;font-size:14px;opacity:0.9;">Payment Received</p>
          </div>

          <div style="padding:30px 20px;color:#333;line-height:1.6;">
            <p style="font-size:18px;margin-bottom:20px;">Hi <strong>${escapeHtml(customer.name)}</strong>,</p>

            <div style="background:#2a9d8f;color:#fff;padding:20px;border-radius:8px;text-align:center;margin:20px 0;">
              <span style="font-size:36px;display:block;margin-bottom:10px;">✓</span>
              <h2 style="margin:0;font-size:24px;">Payment Successful</h2>
              <p style="margin:8px 0 0;opacity:0.95;font-size:14px;">Your payment has been received and your order is confirmed.</p>
            </div>

            <div style="background:#f5f5f5;padding:15px;border-radius:6px;margin:15px 0;font-size:14px;line-height:1.8;">
              <p style="margin:0;"><strong>Order Number:</strong> #${escapeHtml(id)}</p>
              <p style="margin:0;"><strong>Amount Paid:</strong> ₹${formatCurrency(total)}</p>
              <p style="margin:0;"><strong>Payment Method:</strong> ${escapeHtml(paymentMethod || 'Online')}</p>
              ${razorpayPaymentId ? `<p style="margin:0;"><strong>Payment Reference:</strong> ${escapeHtml(razorpayPaymentId)}</p>` : ''}
              <p style="margin:0;"><strong>Updated:</strong> ${new Date().toLocaleString('en-IN')}</p>
            </div>

            <p style="color:#666;font-size:14px;">A separate order confirmation email with your full order details and delivery address will follow shortly.</p>

            <div style="text-align:center;margin:20px 0;">
              <a href="${storeUrl}/profile" style="display:inline-block;background:#000;color:#fff;padding:12px 24px;border-radius:4px;text-decoration:none;font-weight:600;">Track Your Order</a>
            </div>

            <p style="color:#999;font-size:13px;">
              If you have any questions, contact us at <a href="mailto:support@swah.in" style="color:#000;">support@swah.in</a>
            </p>
          </div>

          <div style="background:#f5f5f5;padding:20px;text-align:center;font-size:12px;color:#666;border-top:1px solid #e0e0e0;">
            <p style="margin:0;">© 2026 SWAH.IN. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const info = await getTransporter().sendMail({
      from: `"${getSender().name}" <${getSender().address}>`,
      to: customer.email,
      replyTo: 'support@swah.in',
      subject: `Payment Successful - Order #${id} - SWAH.IN`,
      html: emailHTML
    });

    console.log(`✓ Payment success email sent to ${customer.email} (Order #${id}) [id: ${info.messageId}]`);
    return true;
  } catch (error) {
    console.error('✗ Failed to send payment success email:', error.message);
    console.error('  SMTP attempt →', smtpDiag());
    return false;
  }
}

/**
 * Send a payment-failed email. No order exists, so the recipient is the
 * customer email carried in the payload (outbox event `payment.failed`).
 * @param {Object} data - { name, email, amount, reason, razorpayOrderId }
 * @returns {Promise<boolean>}
 */
async function sendPaymentFailedEmail(data) {
  try {
    const { name, email, amount, reason, razorpayOrderId } = data || {};

    if (!email) {
      console.warn('[EMAIL] No recipient email for payment-failed; skipping');
      return false;
    }

    const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';

    const emailHTML = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="margin:0;padding:0;background:#f9f9f9;font-family:Arial,sans-serif;">
        <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;">
          <div style="background:linear-gradient(135deg,#000 0%,#1a1a1a 100%);color:#fff;padding:30px 20px;text-align:center;">
            <h1 style="margin:0;font-size:28px;font-weight:bold;">SWAH.IN</h1>
            <p style="margin:8px 0 0;font-size:14px;opacity:0.9;">Payment Not Completed</p>
          </div>

          <div style="padding:30px 20px;color:#333;line-height:1.6;">
            <p style="font-size:18px;margin-bottom:20px;">Hi ${escapeHtml(name) ? `<strong>${escapeHtml(name)}</strong>` : 'there'}>,</p>

            <div style="background:#f44336;color:#fff;padding:20px;border-radius:8px;text-align:center;margin:20px 0;">
              <span style="font-size:36px;display:block;margin-bottom:10px;">✗</span>
              <h2 style="margin:0;font-size:24px;">Payment Failed</h2>
              <p style="margin:8px 0 0;opacity:0.95;font-size:14px;">We did not receive your payment, so no order has been placed.</p>
            </div>

            <div style="background:#f5f5f5;padding:15px;border-radius:6px;margin:15px 0;font-size:14px;line-height:1.8;">
              <p style="margin:0;"><strong>Amount attempted:</strong> ₹${formatCurrency(amount)}</p>
              ${reason ? `<p style="margin:0;"><strong>Reason:</strong> ${escapeHtml(reason)}</p>` : ''}
              ${razorpayOrderId ? `<p style="margin:0;"><strong>Reference:</strong> ${escapeHtml(razorpayOrderId)}</p>` : ''}
            </div>

            <div style="background:#fff3cd;border-left:4px solid #ffc107;padding:15px;margin:20px 0;border-radius:4px;">
              <p style="margin:0;color:#856404;font-size:14px;"><strong>Please note:</strong> If you were charged, the amount will be automatically reversed to your payment method within a few business days.</p>
            </div>

            <div style="text-align:center;margin:20px 0;">
              <a href="${storeUrl}/checkout" style="display:inline-block;background:#000;color:#fff;padding:12px 24px;border-radius:4px;text-decoration:none;font-weight:600;">Try Again</a>
            </div>

            <p style="color:#999;font-size:13px;">
              Need help? Contact us at <a href="mailto:support@swah.in" style="color:#000;">support@swah.in</a>
            </p>
          </div>

          <div style="background:#f5f5f5;padding:20px;text-align:center;font-size:12px;color:#666;border-top:1px solid #e0e0e0;">
            <p style="margin:0;">© 2026 SWAH.IN. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const info = await getTransporter().sendMail({
      from: `"${getSender().name}" <${getSender().address}>`,
      to: email,
      replyTo: 'support@swah.in',
      subject: 'Payment Failed - No Order Created - SWAH.IN',
      html: emailHTML
    });

    console.log(`✓ Payment failed email sent to ${email} [id: ${info.messageId}]`);
    return true;
  } catch (error) {
    console.error('✗ Failed to send payment failed email:', error.message);
    console.error('  SMTP attempt →', smtpDiag());
    return false;
  }
}

/**
 * Send admin email alert when a new user registers.
 * @param {Object} user - { name, email, phone }
 * @returns {Promise<boolean>}
 */
async function sendAdminNewUserAlert(user) {
  const to = process.env.ADMIN_ALERT_EMAIL;
  if (!to) return false;
  const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';
  const emailHTML = `
    <!DOCTYPE html>
    <html lang="en">
    <head><meta charset="UTF-8"></head>
    <body style="margin:0;padding:0;background:#f9f9f9;font-family:Arial,sans-serif;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;">
        <div style="background:#000;color:#fff;padding:20px;text-align:center;">
          <h2 style="margin:0;font-size:20px;">New Account Registered</h2>
          <p style="margin:6px 0 0;font-size:13px;opacity:.85;">SWAH.IN Admin Notification</p>
        </div>
        <div style="padding:24px;color:#333;line-height:1.7;">
          <p style="margin:0 0 6px;"><strong>Name:</strong> ${escapeHtml(user?.name || 'N/A')}</p>
          <p style="margin:0 0 6px;"><strong>Email:</strong> ${escapeHtml(user?.email || 'N/A')}</p>
          ${user?.phone ? `<p style="margin:0 0 6px;"><strong>Phone:</strong> ${escapeHtml(user.phone)}</p>` : ''}
          <p style="margin:0 0 16px;"><strong>Registered At:</strong> ${new Date().toLocaleString('en-IN')}</p>
          <a href="${storeUrl}/admin" style="display:inline-block;background:#000;color:#fff;padding:10px 20px;border-radius:4px;text-decoration:none;font-weight:600;">Open Admin Panel</a>
        </div>
      </div>
    </body>
    </html>
  `;
  try {
    const info = await getTransporter().sendMail({
      from: `"${getSender().name}" <${getSender().address}>`,
      to,
      subject: `[SWAH.IN] New User Registered: ${user?.email || user?.name || 'Customer'}`,
      html: emailHTML
    });
    console.log(`✓ Admin new-user alert sent to ${to} [id: ${info.messageId}]`);
    return true;
  } catch (error) {
    console.error('✗ Failed to send admin new-user alert:', error.message);
    console.error('  SMTP attempt →', smtpDiag());
    return false;
  }
}

/**
 * Send admin email alert when a new order is placed.
 * Sends to all provided recipient emails (e.g. users with Order Manager role),
 * falling back to ADMIN_ALERT_EMAIL if no recipients are supplied.
 * @param {Object} order - Order document from MongoDB
 * @param {string|string[]} [recipients] - Email address(es) to notify
 * @returns {Promise<boolean>}
 */
async function sendAdminNewOrderAlert(order, recipients) {
  if (!order) return false;
  const rawList = Array.isArray(recipients)
    ? recipients
    : (recipients ? [recipients] : (process.env.ADMIN_ALERT_EMAIL ? [process.env.ADMIN_ALERT_EMAIL] : []));
  const recipientList = [...new Set(rawList.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean))];
  if (!recipientList.length) return false;

  const storeUrl = process.env.STOREFRONT_URL || 'https://swah.in';
  const c = order.customer || {};
  const rows = (order.items || []).map(item => `
    <tr style="border-bottom:1px solid #e0e0e0;">
      <td style="padding:10px 8px;text-align:left;">${escapeHtml(item.name)}${item.size ? ` (${escapeHtml(item.size)})` : ''}</td>
      <td style="padding:10px 8px;text-align:center;">${item.qty}</td>
      <td style="padding:10px 8px;text-align:right;">₹${formatCurrency(item.price * item.qty)}</td>
    </tr>
  `).join('');

  const emailHTML = `
    <!DOCTYPE html>
    <html lang="en">
    <head><meta charset="UTF-8"></head>
    <body style="margin:0;padding:0;background:#f9f9f9;font-family:Arial,sans-serif;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;">
        <div style="background:#000;color:#fff;padding:20px;text-align:center;">
          <h2 style="margin:0;font-size:20px;">New Order Placed — #${escapeHtml(order.id)}</h2>
          <p style="margin:6px 0 0;font-size:13px;opacity:.85;">${escapeHtml(order.paymentMethod || '')} · ₹${formatCurrency(order.total)}</p>
        </div>
        <div style="padding:24px;color:#333;line-height:1.6;">
          <p style="margin:0 0 6px;"><strong>Customer:</strong> ${escapeHtml(c.name || 'N/A')}</p>
          <p style="margin:0 0 6px;"><strong>Email:</strong> ${escapeHtml(c.email || 'N/A')}</p>
          <p style="margin:0 0 6px;"><strong>Phone:</strong> ${escapeHtml(c.phone || 'N/A')}</p>
          <p style="margin:0 0 12px;"><strong>Address:</strong> ${escapeHtml([c.address, c.city, c.state, c.pin].filter(Boolean).join(', ') || 'N/A')}</p>
          <p style="margin:0 0 12px;"><strong>Payment:</strong> ${escapeHtml(order.paymentMethod || 'N/A')} (${escapeHtml(order.paymentStatus || 'Pending')})</p>
          <table style="width:100%;border-collapse:collapse;margin:15px 0;">
            <thead>
              <tr style="background:#f5f5f5;">
                <th style="padding:10px 8px;text-align:left;font-size:12px;color:#666;">Item</th>
                <th style="padding:10px 8px;text-align:center;font-size:12px;color:#666;">Qty</th>
                <th style="padding:10px 8px;text-align:right;font-size:12px;color:#666;">Amount</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <p style="font-size:16px;font-weight:700;text-align:right;">Total: ₹${formatCurrency(order.total)}</p>
          <p style="margin-top:18px;"><a href="${storeUrl}/admin" style="display:inline-block;background:#000;color:#fff;padding:10px 20px;border-radius:4px;text-decoration:none;font-weight:600;">Manage Order</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const subject = `[SWAH.IN] New Order #${order.id} — ₹${formatCurrency(order.total)} (${order.paymentMethod || 'Order'})`;
  const from = `"${getSender().name}" <${getSender().address}>`;

  const results = await Promise.allSettled(
    recipientList.map((to) =>
      getTransporter().sendMail({ from, to, subject, html: emailHTML }).then((info) => ({ to, info }))
    )
  );

  let sentCount = 0;
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.status === 'fulfilled') {
      sentCount++;
      console.log(`✓ Admin new-order alert sent to ${r.value.to} (Order #${order.id}) [id: ${r.value.info.messageId}]`);
    } else {
      console.error(`✗ Failed to send admin new-order alert to ${recipientList[i]}:`, r.reason?.message || r.reason);
      console.error('  SMTP attempt →', smtpDiag());
    }
  }
  return sentCount > 0;
}

module.exports = {
  sendOrderConfirmation,
  sendOrderStatusUpdate,
  sendInventoryAlertEmail,
  sendWelcomeEmail,
  sendPaymentSuccessEmail,
  sendPaymentFailedEmail,
  sendAdminNewUserAlert,
  sendAdminNewOrderAlert
};