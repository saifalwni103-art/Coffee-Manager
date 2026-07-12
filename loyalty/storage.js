// Loyalty module - Phase 1 foundation

// This project currently stores everything in a single localStorage DB via app.js.
// This file is a placeholder for future loyalty persistence helpers.

// NOTE: Not imported by app.js yet to avoid changing current business logic.

export function ensureCustomersCollectionInRecord(db) {
  if (!db) return { customers: [] };
  if (!Array.isArray(db.customers)) db.customers = [];
  return db;
}

export function getCustomers(db) {
  return (db && Array.isArray(db.customers)) ? db.customers : [];
}

// Phase 2 note: authentication is implemented in loyalty/auth.js.


