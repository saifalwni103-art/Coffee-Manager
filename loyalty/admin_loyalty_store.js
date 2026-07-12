// Admin Loyalty scanner data adapter (Phase 4)
// Operates on the same localStorage DB as the admin app (DB_KEY = ok_db_v1).

const DB_KEY = 'ok_db_v1';

export function loadDB() {
  const raw = localStorage.getItem(DB_KEY);
  if (!raw) {
    // Keep consistent with existing admin app's init fallback (without touching admin logic)
    return { inventory: [], movements: [], sales: [], employees: [], products: [], customers: [], meta: {} };
  }
  try {
    return JSON.parse(raw);
  } catch {
    return { inventory: [], movements: [], sales: [], employees: [], products: [], customers: [], meta: {} };
  }
}

export function saveDB(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

export function getCustomers(db) {
  return (db && Array.isArray(db.customers)) ? db.customers : [];
}

export function getCustomerById(customerId, customers) {
  return (customers || []).find(c => String(c.customerId) === String(customerId));
}

export function validateCustomerForScanning(customer) {
  if (!customer) return { ok: false, message: 'Invalid customer.' };

  const status = String(customer.accountStatus || '').toLowerCase();
  if (status === 'deleted') return { ok: false, message: 'This customer was deleted.' };
  if (status === 'disabled' || status === 'inactive') return { ok: false, message: 'This customer account is disabled.' };

  // Require essentials
  if (!customer.customerId) return { ok: false, message: 'Invalid customer data.' };

  return { ok: true };
}

export function decodeCustomerIdFromQrPayload(payload) {
  // QR payload stores ONLY the customerId
  const str = String(payload || '').trim();
  if (!str) return null;
  return str;
}

export class LoyaltyAdminStorage {
  getDB() { return loadDB(); }
  saveDB(db) { saveDB(db); }
}

