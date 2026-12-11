const mongoose = require('mongoose');

// Connects to MongoDB using the connection string from the .env file.
async function connectDB() {
  const { MONGO_URI: uri } = require('./env');

  // Fail after 10 seconds instead of hanging forever if Atlas cannot be reached.
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  require('../utils/logger').logger.info({ database: mongoose.connection.name }, 'MongoDB connected');
}

module.exports = connectDB;
