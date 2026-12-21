const mongoose = require('mongoose');
const crypto = require('crypto');
const Notification = require('../models/Notification');
const NotificationPreference = require('../models/NotificationPreference');
const { sendOrderConfirmation, sendOrderStatusUpdate, sendInventoryAlertEmail } = require('../utils/emailService');
const OutboxEvent = require('../models/OutboxEvent');
const Order = require('../models/Order');
const User = require('../models/User');

const dbReady = () => mongoose.connection.readyState === 1;

/**
 * Centralized Notification Service
 * Handles all notification logic, template rendering, and provider dispatch
 */

class NotificationService {
  /**
   * Generate a unique notification ID
   */
  static generateNotificationId() {
    return 'NOTIF-' + Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');
  }

  /**
   * Generate a deduplication key for event deduplication
   */
  static generateDedupeKey(eventType, customerId, referenceId) {
    return `${eventType}:${customerId}:${referenceId}`.toLowerCase();
  }

  /**
   * Check if customer has preference enabled for a notification type
   */
  static async checkPreference(customerId, preferenceKey) {
    const prefs = await NotificationPreference.findOne({ customerId }).lean();
    if (!prefs) return true; // Default opt-in for transactional
    return prefs[preferenceKey] !== false;
  }

  /**
   * Create a notification event in the outbox
   */
  static async createNotificationEvent(eventType, customerId, payload = {}, options = {}) {
    if (!dbReady()) {
      throw Object.assign(new Error('Notification service unavailable: database disconnected.'), { statusCode: 503 });
    }

    const {
      channel: requestedChannel = 'email',
      templateId,
      templateVersion = '1',
      language = 'en',
      scheduledAt = new Date(),
      maxAttempts = 3,
      dedupeKey: customDedupeKey = null
    } = options;

    const refId = payload.orderId || payload.shipmentId || payload.referenceId || crypto.randomBytes(4).toString('hex');
    const dedupeKey = customDedupeKey || this.generateDedupeKey(eventType, customerId, refId);

    // Check for existing notification with same dedupeKey
    const existing = await Notification.findOne({ dedupeKey }).lean();
    if (existing) {
      console.log(`[NOTIFICATION] Duplicate event prevented: ${dedupeKey}`);
      return { duplicate: true, notificationId: existing.notificationId };
    }

    // Determine recipient
    const user = await User.findById(customerId).lean();
    if (!user) {
      throw Object.assign(new Error('Customer not found'), { statusCode: 404 });
    }

    const prefs = await NotificationPreference.findOne({ customerId }).lean();

    // Check preferences for marketing channels
    const isMarketing = ['PROMOTION_AVAILABLE', 'CART_ABANDONED', 'PRODUCT_RESTOCKED'].includes(eventType);
    if (isMarketing && prefs) {
      if (eventType === 'PROMOTION_AVAILABLE' && !prefs.promotionOptIn) {
        return { suppressed: true, reason: 'promotion_opt_out' };
      }
      if (eventType === 'CART_ABANDONED' && !prefs.abandonedCartReminderOptIn) {
        return { suppressed: true, reason: 'abandoned_cart_opt_out' };
      }
      if (eventType === 'PRODUCT_RESTOCKED' && !prefs.productRestockOptIn) {
        return { suppressed: true, reason: 'product_restock_opt_out' };
      }
    }

    // Determine channel based on event type and preferences
    let channel = requestedChannel;
    if (['ORDER_PLACED', 'ORDER_CONFIRMED', 'SHIPMENT_OUT_FOR_DELIVERY', 'SHIPMENT_DELIVERED'].includes(eventType)) {
      if (prefs && prefs.transactionalWhatsAppOptIn && prefs.phoneVerifiedAt) {
        channel = 'whatsapp';
      }
    }

    const notificationId = this.generateNotificationId();

    const notification = new Notification({
      notificationId,
      dedupeKey,
      eventType,
      customerId,
      orderId: payload.orderId || options.orderId || null,
      shipmentId: payload.shipmentId || options.shipmentId || null,
      channel,
      templateId: templateId || eventType.toLowerCase().replace(/_/g, '.'),
      templateVersion,
      language,
      recipient: {
        email: user.email,
        phone: payload.phone || payload.phoneNumber || prefs?.phoneNumber || user.phone || '',
        name: user.name
      },
      provider: channel === 'whatsapp' ? 'whatsapp' : 'brevo',
      status: 'pending',
      maxAttempts,
      payload,
      scheduledAt
    });

    await notification.save();
    return { notificationId };
  }

  /**
   * Process a notification from the outbox
   */
  static async processNotification(notificationId) {
    const notification = await Notification.findById(notificationId);
    if (!notification) return { error: 'Notification not found' };

    if (!notification.isPending) {
      return { skipped: true, reason: 'Not in pending state' };
    }

    notification.status = 'processing';
    notification.attemptCount = (notification.attemptCount || 0) + 1;
    await notification.save();

    try {
      // Build template data
      const templateData = await this.buildTemplateData(notification.eventType, notification.payload);

      // Send via appropriate channel
      let result;
      if (notification.channel === 'email') {
        result = await this.sendEmail(notification, templateData);
      } else if (notification.channel === 'whatsapp') {
        result = await this.sendWhatsApp(notification, templateData);
      } else {
        throw new Error(`Unsupported channel: ${notification.channel}`);
      }

      // Update notification status
      notification.status = result.success ? 'delivered' : 'failed';
      notification.providerMessageId = result.messageId;
      notification.deliveredAt = result.success ? new Date() : null;
      notification.failedAt = result.success ? null : new Date();
      notification.processedAt = new Date();

      if (!result.success) {
        notification.lastErrorCategory = result.errorCategory || 'provider_error';
        notification.sanitizedLastError = result.errorMessage?.substring(0, 500);

        if (notification.attemptCount >= (notification.maxAttempts || 3)) {
          notification.status = 'permanently_failed';
        } else {
          notification.status = 'retry_scheduled';
          notification.nextRetryAt = new Date(Date.now() + Math.pow(2, notification.attemptCount) * 60 * 1000);
        }
      }

      await notification.save();
      return { success: result.success };
    } catch (error) {
      notification.status = 'failed';
      notification.lastErrorCategory = 'network';
      notification.sanitizedLastError = error.message.substring(0, 500);
      notification.failedAt = new Date();
      await notification.save();
      throw error;
    }
  }

  /**
   * Build template data for different event types
   */
  static async buildTemplateData(eventType, payload) {
    const baseData = {
      timestamp: new Date().toISOString(),
      language: 'en',
      storeUrl: process.env.STOREFRONT_URL || 'https://swah.in'
    };

    const eventData = { ...baseData, ...payload };

    switch (eventType) {
      case 'ORDER_PLACED':
      case 'ORDER_CONFIRMED':
        if (payload.orderId) {
          const order = await Order.findOne({ id: payload.orderId }).lean();
          if (order) {
            return {
              ...baseData,
              orderId: order.id,
              customerName: order.customer?.name,
              customerEmail: order.customer?.email,
              orderTotal: order.total,
              items: order.items,
              shippingAddress: order.customer?.address,
              estimatedDelivery: order.estimatedDelivery
            };
          }
        }
        break;
      case 'SHIPMENT_DISPATCHED':
      case 'SHIPMENT_DELIVERED':
      case 'SHIPMENT_OUT_FOR_DELIVERY':
        if (payload.shipmentId) {
          const Shipping = require('../models/Shipping');
          const shipment = await Shipping.findOne({ shipmentId: payload.shipmentId }).lean();
          if (shipment) {
            return {
              ...baseData,
              shipmentId: shipment.shipmentId,
              trackingNumber: shipment.trackingNumber,
              carrier: shipment.carrier,
              trackingUrl: shipment.trackingUrl,
              estimatedDelivery: shipment.estimatedDelivery,
              orderId: shipment.orderId
            };
          }
        }
        break;
      case 'PAYMENT_SUCCESSFUL':
        if (payload.orderId) {
          const order = await Order.findOne({ id: payload.orderId }).lean();
          if (order) {
            return {
              ...baseData,
              orderId: order.id,
              amount: order.total,
              paymentMethod: order.paymentMethod
            };
          }
        }
        break;
    }

    return { ...baseData, ...payload };
  }

  /**
   * Send email via Brevo (uses existing emailService)
   */
  static async sendEmail(notification, templateData) {
    const { sendOrderConfirmation, sendOrderStatusUpdate } = require('../utils/emailService');

    const recipient = notification.recipient;
    if (!recipient?.email) {
      return { success: false, errorCategory: 'invalid_recipient', errorMessage: 'No email address' };
    }

    try {
      // Use existing email service based on event type
      if (notification.eventType === 'ORDER_PLACED' || notification.eventType === 'ORDER_CONFIRMED') {
        // Need to construct a mock order object for the email service
        const mockOrder = {
          id: notification.payload.orderId,
          customer: notification.payload.customer,
          items: notification.payload.items,
          subtotal: notification.payload.subtotal,
          shipping: notification.payload.shipping,
          discount: notification.payload.discount,
          total: notification.payload.total,
          paymentMethod: notification.payload.paymentMethod || 'COD',
          paymentStatus: 'Pending'
        };
        const sent = await sendOrderConfirmation(mockOrder);
        return { success: sent, messageId: `email-${Date.now()}` };
      } else if (notification.eventType.startsWith('SHIPMENT_') || notification.eventType.startsWith('ORDER_')) {
        const mockOrder = {
          id: notification.payload.orderId || notification.payload.shipmentId,
          customer: { email: notification.recipient.email, name: notification.recipient.name },
          total: notification.payload.total || 0,
          paymentMethod: notification.payload.paymentMethod || 'COD',
          paymentStatus: 'Paid',
          trackingNumber: notification.payload.trackingNumber,
          carrier: notification.payload.carrier,
          estimatedDelivery: notification.payload.estimatedDelivery
        };
        const sent = await sendOrderStatusUpdate(mockOrder, notification.eventType.replace('SHIPMENT_', '').replace('ORDER_', ''), {});
        return { success: sent, messageId: `email-${Date.now()}` };
      }

      return { success: false, errorCategory: 'validation', errorMessage: 'No email handler for event type' };
    } catch (error) {
      return { success: false, errorCategory: 'provider_error', errorMessage: error.message };
    }
  }

  /**
   * Build a short WhatsApp text for the event type.
   */
  static buildWhatsAppText(notification, templateData = {}) {
    const name = notification.recipient?.name || 'there';
    const orderId = notification.orderId || templateData.orderId || '';
    const tracking = templateData.trackingNumber || '';
    const carrier = templateData.carrier || '';

    switch (notification.eventType) {
      case 'ORDER_PLACED':
      case 'ORDER_CONFIRMED':
        return `Hi ${name}! Your SWAH.IN order ${orderId ? '#' + orderId : ''} has been placed and confirmed. You'll get a message here once it ships.`;

      case 'PAYMENT_SUCCESSFUL':
        return `Hi ${name}! Payment of ₹${Number(templateData.amount) || 0} received for order ${orderId ? '#' + orderId : ''}. We're on it — thank you!`;

      case 'PAYMENT_FAILED':
        return `Hi ${name}, your payment attempt didn't complete, so no order was placed. If you were charged, it will be auto-reversed. You can retry from the app or website.`;

      case 'SHIPMENT_DISPATCHED':
      case 'SHIPMENT_OUT_FOR_DELIVERY':
        return `Hi ${name}! Your SWAH.IN order ${orderId ? '#' + orderId : ''} is ${notification.eventType === 'SHIPMENT_DELIVERED' ? 'being delivered today' : 'on its way'}${carrier ? ` via ${carrier}` : ''}${tracking ? ` (tracking: ${tracking})` : ''}.`;

      case 'SHIPMENT_DELIVERED':
        return `Hi ${name}! Your SWAH.IN order ${orderId ? '#' + orderId : ''} has been delivered. We hope you love it — thank you for shopping with us!`;

      case 'CUSTOMER_PHONE_VERIFIED':
      case 'AUTH_PHONE_VERIFICATION_OTP':
        return `Your SWAH.IN OTP is ${templateData.otp}. Valid for 5 minutes.`;

      default:
        return `SWAH.IN update for ${name}: ${String(notification.eventType || 'notification').replace(/_/g, ' ').toLowerCase()}. Reply STOP to opt out of marketing messages.`;
    }
  }

  /**
   * Send WhatsApp message via the Meta (WhatsApp) Cloud API.
   * Requires WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in .env.
   */
  static async sendWhatsApp(notification, templateData) {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

    if (!token || !phoneId) {
      return {
        success: false,
        errorCategory: 'config',
        errorMessage: 'WhatsApp not configured (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID missing in .env)'
      };
    }

    // Meta expects international digits without the '+' (e.g. 919876543210)
    const to = String(notification.recipient?.phone || '').replace(/[^0-9]/g, '');
    if (to.length < 10) {
      return { success: false, errorCategory: 'invalid_recipient', errorMessage: 'No valid WhatsApp phone number on this notification' };
    }

    const body = this.buildWhatsAppText(notification, templateData || {});

    try {
      const r = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to,
          type: 'text',
          text: { preview_url: false, body }
        })
      });
      const data = await r.json().catch(() => ({}));

      if (!r.ok) {
        const msg = data?.error?.message || `HTTP ${r.status}`;
        console.error(`[WHATSAPP] send failed to ${to}: ${msg}`);
        if (data?.error?.errors) console.error('  details:', JSON.stringify(data.error.errors));
        return { success: false, errorCategory: 'provider_error', errorMessage: msg };
      }

      const messageId = data?.messages?.[0]?.id || '';
      console.log(`✓ WhatsApp message sent to ${to} (${notification.eventType}) [id: ${messageId}]`);
      return { success: true, messageId };
    } catch (error) {
      console.error('[WHATSAPP] network error:', error.message);
      return { success: false, errorCategory: 'network', errorMessage: error.message };
    }
  }

  /**
   * Get customer notifications
   */
  static async getCustomerNotifications(customerId, filters = {}) {
    const filter = { customerId };
    if (filters.status) filter.status = filters.status;
    if (filters.channel) filter.channel = filters.channel;
    if (filters.eventType) filter.eventType = filters.eventType;
    if (filters.from || filters.to) {
      filter.createdAt = {};
      if (filters.from) filter.createdAt.$gte = new Date(filters.from);
      if (filters.to) filter.createdAt.$lte = new Date(filters.to);
    }

    const page = parseInt(filters.page) || 1;
    const limit = parseInt(filters.limit) || 20;
    const skip = (page - 1) * limit;

    const [notifications, total] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Notification.countDocuments(filter)
    ]);

    return { notifications, page, total, pages: Math.ceil(total / limit) };
  }

  /**
   * Get notification preferences
   */
  static async getPreferences(customerId) {
    let prefs = await NotificationPreference.findOne({ customerId }).lean();
    if (!prefs) {
      prefs = await NotificationPreference.create({ customerId });
    }
    return prefs;
  }

  /**
   * Update notification preferences
   */
  static async updatePreferences(customerId, updates) {
    const allowed = [
      'marketingEmailOptIn', 'marketingWhatsAppOptIn',
      'transactionalEmailOptIn', 'transactionalWhatsAppOptIn',
      'abandonedCartReminderOptIn', 'productRestockOptIn', 'promotionOptIn',
      'preferredLanguage', 'quietHours', 'timezone'
    ];

    const updateData = {};
    for (const key of allowed) {
      if (updates[key] !== undefined) updateData[key] = updates[key];
    }

    const prefs = await NotificationPreference.findOneAndUpdate(
      { customerId },
      { $set: updateData },
      { upsert: true, new: true }
    );

    return prefs;
  }

  /**
   * Process phone verification OTP
   */
  static async sendPhoneOTP(customerId, phoneNumber) {
    const user = await User.findById(customerId).lean();
    if (!user) throw Object.assign(new Error('Customer not found'), { statusCode: 404 });

    // Validate phone number format
    const cleanedPhone = phoneNumber.replace(/\D/g, '');
    if (!/^\d{10}$/.test(cleanedPhone)) {
      throw Object.assign(new Error('Invalid phone number format'), { statusCode: 400 });
    }

    const e164Phone = `+91${cleanedPhone}`; // Assuming India

    // Check resend cooldown
    const prefs = await NotificationPreference.findOne({ customerId }).lean();
    if (prefs?.phoneVerificationExpiresAt && prefs.phoneVerificationExpiresAt > new Date()) {
      const remaining = Math.ceil((prefs.phoneVerificationExpiresAt - Date.now()) / 1000);
      throw Object.assign(new Error(`Please wait ${remaining}s before requesting another OTP`), { statusCode: 429 });
    }

    // Check attempts
    if (prefs && prefs.phoneVerificationAttempts >= 5) {
      throw Object.assign(new Error('Maximum verification attempts reached'), { statusCode: 429 });
    }

    // Generate OTP
    const otp = crypto.randomInt(100000, 999999).toString();
    const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    // Update preferences with OTP hash
    await NotificationPreference.findOneAndUpdate(
      { customerId },
      {
        $set: {
          phoneNumber: e164Phone,
          phoneVerificationToken: otpHash,
          phoneVerificationExpiresAt: expiresAt
        },
        $inc: { phoneVerificationAttempts: 1 }
      },
      { upsert: true }
    );

    // Send OTP via WhatsApp (or SMS fallback)
    const payload = { phoneNumber: e164Phone, otp };
    await this.createNotificationEvent('CUSTOMER_PHONE_VERIFIED', customerId, payload, {
      channel: 'whatsapp',
      templateId: 'auth.phone_verification_otp'
    });

    return { sent: true };
  }

  /**
   * Verify phone OTP
   */
  static async verifyPhoneOTP(customerId, otp) {
    const prefs = await NotificationPreference.findOne({ customerId }).lean();
    if (!prefs || !prefs.phoneVerificationToken) {
      throw Object.assign(new Error('No active OTP challenge'), { statusCode: 400 });
    }

    if (prefs.phoneVerificationExpiresAt < new Date()) {
      throw Object.assign(new Error('OTP has expired'), { statusCode: 400 });
    }

    const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
    if (prefs.phoneVerificationToken !== otpHash) {
      throw Object.assign(new Error('Invalid OTP'), { statusCode: 400 });
    }

    // Mark as verified
    await NotificationPreference.findOneAndUpdate(
      { customerId },
      {
        $set: {
          phoneVerifiedAt: new Date()
        },
        $unset: { phoneVerificationToken: 1, phoneVerificationExpiresAt: 1 }
      }
    );

    return { verified: true };
  }

  /**
   * Resend OTP
   */
  static async resendPhoneOTP(customerId) {
    const prefs = await NotificationPreference.findOne({ customerId }).lean();
    if (!prefs?.phoneNumber) {
      throw Object.assign(new Error('No phone number on file'), { statusCode: 400 });
    }

    // Check cooldown
    if (prefs.phoneVerificationExpiresAt && prefs.phoneVerificationExpiresAt > new Date()) {
      const remaining = Math.ceil((prefs.phoneVerificationExpiresAt - Date.now()) / 1000);
      throw Object.assign(new Error(`Please wait ${remaining}s before requesting another OTP`), { statusCode: 429 });
    }

    return this.sendPhoneOTP(customerId, prefs.phoneNumber.replace('+91', ''));
  }

  /**
   * Get phone verification status
   */
  static async getPhoneStatus(customerId) {
    const prefs = await NotificationPreference.findOne({ customerId }).lean();
    if (!prefs) return { verified: false, phoneNumber: null };

    return {
      verified: !!prefs.phoneVerifiedAt,
      phoneNumber: prefs.phoneNumber || null,
      phoneVerifiedAt: prefs.phoneVerifiedAt,
      hasPendingOTP: prefs.phoneVerificationExpiresAt && prefs.phoneVerificationExpiresAt > new Date(),
      expiresAt: prefs.phoneVerificationExpiresAt
    };
  }
}

module.exports = NotificationService;