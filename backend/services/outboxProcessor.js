const OutboxEvent = require('../models/OutboxEvent');
const EmailLog = require('../models/EmailLog');
const WhatsAppLog = require('../models/WhatsAppLog');
const {
  sendOrderConfirmation,
  sendOrderStatusUpdate,
  sendWelcomeEmail,
  sendPaymentSuccessEmail,
  sendPaymentFailedEmail,
  sendAdminNewUserAlert,
  sendAdminNewOrderAlert
} = require('../utils/emailService');
const {
  sendWelcomeWhatsApp,
  sendAdminNewUserWhatsApp,
  sendOrderConfirmationWhatsApp,
  sendOrderStatusUpdateWhatsApp,
  sendPaymentSuccessWhatsApp,
  sendPaymentFailedWhatsApp,
  sendAdminNewOrderWhatsApp
} = require('../utils/whatsappService');
const Order = require('../models/Order');
const User = require('../models/User');
const Role = require('../models/Role');

/**
 * Resolve email addresses for all non-locked users assigned the Order Manager role.
 * Falls back to ADMIN_ALERT_EMAIL if no Order Manager users exist.
 */
async function getOrderManagerRecipients() {
  try {
    const orderManagerRoles = await Role.find({ slug: 'order-manager' }).select('_id').lean();
    const roleIds = orderManagerRoles.map((r) => r._id);
    if (roleIds.length > 0) {
      const users = await User.find({
        role: { $in: roleIds },
        isLocked: { $ne: true },
        email: { $exists: true, $ne: '' }
      }).select('email').lean();
      const emails = [...new Set(users.map((u) => String(u.email || '').trim().toLowerCase()).filter(Boolean))];
      if (emails.length > 0) return emails;
    }
  } catch (err) {
    console.error('Failed to look up Order Manager recipients:', err.message);
  }
  return process.env.ADMIN_ALERT_EMAIL ? [process.env.ADMIN_ALERT_EMAIL.trim().toLowerCase()] : [];
}

/**
 * Outbox Event Processor
 * Processes pending notification events and delivers both Email (Brevo/Nodemailer)
 * and WhatsApp (Meta Cloud API) notifications for users and admins.
 * Runs on an interval to process queued events.
 */

const PROCESS_INTERVAL_MS = 30 * 1000; // every 30 seconds
const MAX_RETRIES = 3;

async function recordWhatsAppLog(eventType, orderId, preview, result) {
  if (!result) return null;
  const results = Array.isArray(result) ? result : [result];
  let lastLog = null;
  for (const r of results) {
    if (!r || r.skipped) continue;
    try {
      lastLog = await WhatsAppLog.create({
        eventType,
        to: r.to || '',
        orderId: orderId || undefined,
        messagePreview: String(preview || '').slice(0, 140),
        status: r.ok ? 'sent' : 'failed',
        messageId: r.messageId || '',
        error: r.error || '',
        sentAt: r.ok ? new Date() : null
      });
    } catch (logErr) {
      console.warn('Could not persist WhatsAppLog:', logErr.message);
    }
  }
  return lastLog;
}

async function processEvent(event) {
  try {
    event.status = 'processing';
    event.retryCount = (event.retryCount || 0) + 1;
    await event.save();

    const { eventType, payload } = event;
    let emailLogEntry = null;
    let whatsAppLog = null;

    switch (eventType) {
      case 'order.placed':
      case 'order.confirmed': {
        const order = await Order.findOne({ id: payload.orderId }).lean();
        if (order) {
          const customer = { ...(order.customer || {}), ...(payload.customer || {}) };
          const enrichedOrder = { ...order, customer };

          // 1. Customer Email
          const to = customer.email;
          if (to) {
            const sent = await sendOrderConfirmation(enrichedOrder);
            emailLogEntry = {
              eventType,
              to,
              orderId: order.id,
              subject: `Order ${order.id} Confirmation`,
              status: sent ? 'sent' : 'failed',
              sentAt: new Date()
            };
          } else {
            console.warn(`Outbox ${eventType} ${event.dedupeKey}: no customer email; skipping email`);
          }

          // 2. Customer WhatsApp
          const waRes = await sendOrderConfirmationWhatsApp(enrichedOrder);
          whatsAppLog = await recordWhatsAppLog(eventType, order.id, `Order #${order.id} confirmed`, waRes);
        }
        break;
      }

      case 'order.shipped':
      case 'order.delivered':
      case 'order.cancelled': {
        const order = await Order.findOne({ id: payload.orderId }).lean();
        if (order) {
          const customer = { ...(order.customer || {}), ...(payload.customer || {}) };
          const enrichedOrder = { ...order, customer };
          const status = eventType === 'order.shipped' ? 'Shipped'
            : eventType === 'order.delivered' ? 'Delivered'
              : 'Cancelled';
          const trackingInfo = {
            trackingNumber: payload.trackingNumber || order.trackingNumber || '',
            carrier: payload.carrier || order.carrier || '',
            estimatedDelivery: payload.estimatedDelivery || order.estimatedDelivery || null
          };

          // 1. Customer Email
          const to = customer.email;
          if (to) {
            const sent = await sendOrderStatusUpdate(enrichedOrder, status, trackingInfo);
            emailLogEntry = {
              eventType,
              to,
              orderId: order.id,
              subject: `Order ${order.id} - ${status}`,
              status: sent ? 'sent' : 'failed',
              sentAt: new Date()
            };
          } else {
            console.warn(`Outbox ${eventType} ${event.dedupeKey}: no customer email; skipping email`);
          }

          // 2. Customer WhatsApp
          const waRes = await sendOrderStatusUpdateWhatsApp(enrichedOrder, status, trackingInfo);
          whatsAppLog = await recordWhatsAppLog(eventType, order.id, `Order #${order.id} -> ${status}`, waRes);
        }
        break;
      }

      case 'user.registered': {
        const user = payload.userId ? await User.findById(payload.userId).lean() : null;
        const userInfo = {
          name: (user && user.name) || payload.name || '',
          email: (user && user.email) || payload.email || '',
          phone: (user && user.phone) || payload.phone || ''
        };

        // 1. Customer Welcome Email
        if (userInfo.email) {
          const sent = await sendWelcomeEmail(userInfo);
          emailLogEntry = {
            eventType,
            to: userInfo.email,
            subject: 'Welcome to SWAH.IN',
            status: sent ? 'sent' : 'failed',
            sentAt: new Date()
          };
        }

        // 2. Customer Welcome WhatsApp (when phone is available)
        if (userInfo.phone) {
          const waUserRes = await sendWelcomeWhatsApp(userInfo);
          whatsAppLog = await recordWhatsAppLog(eventType, null, `Welcome ${userInfo.name || userInfo.email}`, waUserRes);
        }

        // 3. Admin New User Email Alert (non-blocking)
        if (process.env.ADMIN_ALERT_EMAIL) {
          await sendAdminNewUserAlert(userInfo).catch((err) => {
            console.warn('Admin new-user email alert failed:', err.message);
          });
        }

        // 4. Admin New User WhatsApp Alert (non-blocking)
        const waAdminRes = await sendAdminNewUserWhatsApp(userInfo);
        const adminLog = await recordWhatsAppLog('admin.new_user', null, `New user: ${userInfo.email}`, waAdminRes);
        if (!whatsAppLog && adminLog) whatsAppLog = adminLog;
        break;
      }

      case 'payment.success': {
        const order = await Order.findOne({ id: payload.orderId }).lean();
        if (order) {
          const customer = { ...(order.customer || {}), ...(payload.customer || {}) };
          const enrichedOrder = { ...order, customer };

          if (customer.email) {
            const sent = await sendPaymentSuccessEmail(enrichedOrder);
            emailLogEntry = {
              eventType,
              to: customer.email,
              orderId: order.id,
              subject: `Payment Successful - Order ${order.id}`,
              status: sent ? 'sent' : 'failed',
              sentAt: new Date()
            };
          }

          const waRes = await sendPaymentSuccessWhatsApp(enrichedOrder);
          whatsAppLog = await recordWhatsAppLog(eventType, order.id, `Payment received #${order.id}`, waRes);
        }
        break;
      }

      case 'payment.failed': {
        const userDoc = payload.userId ? await User.findById(payload.userId).lean() : null;
        const info = {
          name: payload.customer?.name || userDoc?.name || '',
          email: payload.customer?.email || userDoc?.email || '',
          phone: payload.customer?.phone || userDoc?.phone || '',
          amount: payload.amount,
          reason: payload.reason,
          razorpayOrderId: payload.razorpayOrderId || ''
        };

        if (info.email) {
          const sent = await sendPaymentFailedEmail(info);
          emailLogEntry = {
            eventType,
            to: info.email,
            subject: 'Payment Failed - No Order Created',
            status: sent ? 'sent' : 'failed',
            sentAt: new Date()
          };
        }

        if (info.phone) {
          const waRes = await sendPaymentFailedWhatsApp(info);
          whatsAppLog = await recordWhatsAppLog(eventType, null, `Payment failed ₹${info.amount || 0}`, waRes);
        }
        break;
      }

      case 'admin.new_order': {
        const order = await Order.findOne({ id: payload.orderId }).lean();
        if (order) {
          const recipients = await getOrderManagerRecipients();
          if (recipients.length > 0) {
            const sent = await sendAdminNewOrderAlert(order, recipients);
            emailLogEntry = {
              eventType,
              to: recipients.join(', '),
              orderId: order.id,
              subject: `New Order ${order.id}`,
              status: sent ? 'sent' : 'failed',
              sentAt: new Date()
            };
          } else {
            console.warn(`[EMAIL] No Order Manager recipients found for Order #${order.id}`);
          }

          const waRes = await sendAdminNewOrderWhatsApp(order);
          whatsAppLog = await recordWhatsAppLog(eventType, order.id, `Admin alert: New order #${order.id}`, waRes);
        }
        break;
      }

      default:
        break;
    }

    if (whatsAppLog) {
      event.whatsappLogId = whatsAppLog._id;
    }

    // Log the email
    if (emailLogEntry) {
      const log = await EmailLog.create(emailLogEntry);
      event.emailLogId = log._id;

      if (emailLogEntry.status === 'failed') {
        await event.save();
        throw new Error(`Email delivery failed for ${emailLogEntry.to}`);
      }
    }

    event.status = 'sent';
    event.processedAt = new Date();
    await event.save();

  } catch (error) {
    event.status = 'failed';
    event.lastError = error.message;

    if (event.retryCount >= MAX_RETRIES) {
      event.status = 'dead';
      console.error(`Outbox event ${event._id} marked as dead after ${MAX_RETRIES} retries:`, error.message);
    } else {
      event.scheduledAt = new Date(Date.now() + event.retryCount * 60 * 1000);
      console.warn(`Outbox event ${event._id} failed, retrying in ${event.retryCount} min:`, error.message);
    }

    await event.save();
  }
}

async function processPendingEvents() {
  try {
    const pendingEvents = await OutboxEvent.find({
      status: { $in: ['pending', 'failed'] },
      scheduledAt: { $lte: new Date() }
    }).limit(10);

    for (const event of pendingEvents) {
      await processEvent(event);
    }
  } catch (error) {
    console.error('Outbox processor error:', error.message);
  }
}

function startOutboxProcessor() {
  const timer = setInterval(() => {
    processPendingEvents().catch(error => {
      console.error('Outbox processor interval error:', error.message);
    });
  }, PROCESS_INTERVAL_MS);

  processPendingEvents().catch(error => {
    console.error('Outbox processor startup error:', error.message);
  });

  timer.unref?.();
  console.log('Outbox event processor started (every 30s)');
  return timer;
}

module.exports = {
  startOutboxProcessor,
  processPendingEvents,
  processEvent
};
