'use strict';
const mongoose = require('mongoose');
const config = require('../config');

async function connectDB() {
  await mongoose.connect(config.mongoUri);
  console.log('[DB] MongoDB connected:', config.mongoUri);
}

module.exports = { connectDB };
