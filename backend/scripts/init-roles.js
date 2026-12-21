#!/usr/bin/env node
/**
 * Initializes system roles in the database.
 * Run: node backend/scripts/init-roles.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const mongoose = require('mongoose');
const Role = require('../models/Role');

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB');

  await Role.initializeSystemRoles();
  const roles = await Role.find().lean();
  console.log(`Initialized ${roles.length} system roles:`, roles.map(r => r.name).join(', '));

  // Verify all roles have permissions
  for (const role of roles) {
    console.log(`  - ${role.name}: ${role.permissions.length} permissions`);
  }

  await mongoose.disconnect();
  console.log('Done. Run `npm start` to initialize sessions with roles.');
}

main().catch(e => {
  console.error('Role initialization failed:', e.message);
  process.exit(1);
});