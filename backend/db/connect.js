const mongoose = require('mongoose');

// Connect to MongoDB Atlas (or any MongoDB instance). The URI comes from .env.
//
// This is intentionally NON-BLOCKING and RETRYING: the server must boot and start
// listening even if the database is not reachable yet (for example before the
// server's IP is added to the Atlas IP allowlist). The storefront catalog is
// file-based, so the site keeps working; only Google sign-in and order
// persistence depend on Mongo, and those fail gracefully until it connects.
async function connectWithRetry(attempt = 1) {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is not set — retrying connection in 10s.');
    setTimeout(() => connectWithRetry(attempt + 1), 10000);
    return;
  }
  try {
    await mongoose.connect(uri, { autoIndex: true });
    console.log('MongoDB connected:', mongoose.connection.host);
    mongoose.connection.on('error', (err) =>
      console.error('MongoDB runtime error:', err.message)
    );
    mongoose.connection.on('disconnected', () => {
      console.log('MongoDB disconnected — reconnecting…');
      connectWithRetry(attempt);
    });
  } catch (err) {
    console.error(`MongoDB connection failed (attempt ${attempt}):`, err.message);
    console.log(
      'Retrying in 10s. The storefront still works; Google login & orders need the DB. ' +
      'Make sure this server\'s IP is on the Atlas IP allowlist: ' +
      'https://www.mongodb.com/docs/atlas/security-whitelist/'
    );
    setTimeout(() => connectWithRetry(attempt + 1), 10000);
  }
}

module.exports = connectWithRetry;
