/**
 * Bootstrap the first Administrator account.
 * Usage (PowerShell):
 *   $env:ADMIN_NAME="Platform Admin"; $env:ADMIN_EMAIL="admin@agrichain.local";
 *   $env:ADMIN_PASSWORD="ChangeMe123!"; $env:ADMIN_WALLET="0x...";
 *   node scripts/createAdmin.js
 *
 * If an account with ADMIN_EMAIL already exists, it is promoted to Admin.
 * No secrets are hardcoded; all values come from environment variables.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const connectDB = require('../config/db');
const User = require('../models/User');

const required = ['ADMIN_EMAIL', 'ADMIN_PASSWORD', 'ADMIN_WALLET'];

async function main() {
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) {
    console.error(`Missing required env vars: ${missing.join(', ')}`);
    process.exit(1);
  }

  await connectDB();

  const email = process.env.ADMIN_EMAIL.toLowerCase().trim();
  const walletAddress = process.env.ADMIN_WALLET.toLowerCase().trim();

  let user = await User.findOne({ email }).select('+password');

  if (user) {
    user.role = 'Admin';
    user.isActive = true;
    await user.save();
    console.log(`Promoted existing user ${email} to Admin.`);
  } else {
    user = await User.create({
      name: process.env.ADMIN_NAME || 'Platform Administrator',
      email,
      password: process.env.ADMIN_PASSWORD,
      walletAddress,
      role: 'Admin',
      isActive: true,
    });
    console.log(`Created Administrator ${email}.`);
  }

  await mongoose.connection.close();
  process.exit(0);
}

main().catch(async (error) => {
  console.error('createAdmin error:', error.message);
  try {
    await mongoose.connection.close();
  } catch (e) {
    // ignore
  }
  process.exit(1);
});
