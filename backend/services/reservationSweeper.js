const mongoose = require('mongoose');
const Product = require('../models/Product');
const InventoryReservation = require('../models/InventoryReservation');

// Periodically expires stale reservations and releases their reserved stock.
// This runs in-process; on a multi-instance deployment it should be guarded
// by a distributed lock (out of scope for single-instance Hostinger).
const SWEEP_INTERVAL_MS = 5 * 60 * 1000; // every 5 minutes

async function sweepOnce() {
  if (mongoose.connection.readyState !== 1) return; // DB down, skip

  const now = new Date();
  const expired = await InventoryReservation.find({ status: 'active', expiresAt: { $lt: now } });
  if (!expired.length) return;

  // Mark them expired
  await InventoryReservation.updateMany(
    { _id: { $in: expired.map((r) => r._id) } },
    { $set: { status: 'expired', releasedAt: now } }
  );

  // Release reserved stock for each product
  for (const res of expired) {
    for (const item of res.items || []) {
      await Product.updateOne(
        { id: item.productId, reservedQuantity: { $gte: item.quantity } },
        { $inc: { reservedQuantity: -item.quantity } }
      ).catch(() => {});

      // Log the release
      const InventoryMovement = require('../models/InventoryMovement');
      await InventoryMovement.create({
        productId: item.productId,
        event: 'reservation_expired',
        quantity: item.quantity,
        reference: String(res._id),
        updatedBy: 'system'
      }).catch(() => {});
    }
  }

  console.log(`[sweeper] Released ${expired.length} expired reservation(s)`);
}

function startSweeper() {
  const timer = setInterval(() => {
    sweepOnce().catch((err) => console.error('[sweeper] failed:', err.message));
  }, SWEEP_INTERVAL_MS);
  timer.unref?.(); // allow process to exit cleanly
  return timer;
}

module.exports = { sweepOnce, startSweeper };
