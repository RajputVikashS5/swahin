const OutboxEvent = require('../models/OutboxEvent');

/**
 * Idempotent outbox enqueue (transactional outbox pattern).
 *
 * - Unique dedupeKey: an event is enqueued at most once per key, so a
 *   retried request or a crash-restart can never double-send an email.
 * - Fire-and-forget safe: enqueue failures are logged, never thrown,
 *   so notification problems can never break the caller's main flow.
 *
 * The outbox processor (services/outboxProcessor.js) polls this
 * collection and delivers the actual emails with retry + dead-letter.
 */
async function enqueueOutboxEvent(eventType, dedupeKey, payload) {
  try {
    await OutboxEvent.updateOne(
      { dedupeKey },
      {
        $setOnInsert: {
          eventType,
          payload,
          dedupeKey,
          status: 'pending'
        }
      },
      { upsert: true }
    );
  } catch (e) {
    console.error(`Outbox enqueue failed (${eventType}, ${dedupeKey}):`, e.message);
  }
}

module.exports = { enqueueOutboxEvent };
