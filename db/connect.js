const mongoose = require('mongoose');

// Connect to MongoDB Atlas (or any MongoDB instance). The URI comes from .env.
async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Set MONGODB_URI in .env (your MongoDB Atlas connection string).');
    process.exit(1);
  }
  try {
    await mongoose.connect(uri, {
      autoIndex: true,
    });
    console.log('MongoDB connected:', mongoose.connection.host);
  } catch (err) {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  }
  // Keep the process alive while waiting for DB events.
  mongoose.connection.on('error', (err) => console.error('MongoDB runtime error:', err.message));
}

module.exports = connect;
