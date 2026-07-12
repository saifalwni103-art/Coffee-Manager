// Admin Loyalty storage/events adapter (refactored for main app)
// Phase 5+ will store:
// - event log
// - notifications
// while keeping existing customers fields untouched.

const DB_KEY = 'ok_db_v1';

export function loadDB() {
  const raw = localStorage.getItem(DB_KEY);
  if (!raw) {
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

  if (!customer.customerId) return { ok: false, message: 'Invalid customer data.' };

  return { ok: true };
}

export function decodeCustomerIdFromQrPayload(payload) {
  const str = String(payload || '').trim();
  if (!str) return null;
  return str;
}

// --- Phase 5: Loyalty event log + notifications ---

export const LOYALTY_EVENT_LOG_KEY = 'loyalty_event_log_v1';
export const LOYALTY_NOTIFICATIONS_KEY = 'loyalty_notifications_v1';

export function loadEventLog() {
  const raw = localStorage.getItem(LOYALTY_EVENT_LOG_KEY);
  if (!raw) return [];
  try { return JSON.parse(raw) || []; } catch { return []; }
}

export function saveEventLog(events) {
  localStorage.setItem(LOYALTY_EVENT_LOG_KEY, JSON.stringify(Array.isArray(events) ? events : []));
}

export function appendEvent({ type, payload = {}, cashier = '', customerId = null }) {
  const events = loadEventLog();
  const evt = {
    id: 'evt_' + Math.random().toString(36).slice(2),
    type,
    customerId: customerId != null ? String(customerId) : null,
    cashier: cashier || '',
    payload,
    ts: new Date().toISOString()
  };
  events.push(evt);
  saveEventLog(events);
  return evt;
}

export function loadNotifications() {
  const raw = localStorage.getItem(LOYALTY_NOTIFICATIONS_KEY);
  if (!raw) return [];
  try { return JSON.parse(raw) || []; } catch { return []; }
}

export function saveNotifications(items) {
  localStorage.setItem(LOYALTY_NOTIFICATIONS_KEY, JSON.stringify(Array.isArray(items) ? items : []));
}

export function pushNotification({ kind, message, relatedCustomerId = null }) {
  const items = loadNotifications();
  const n = {
    id: 'n_' + Math.random().toString(36).slice(2),
    kind: kind || '',
    message: message || '',
    relatedCustomerId: relatedCustomerId != null ? String(relatedCustomerId) : null,
    ts: new Date().toISOString()
  };
  items.push(n);
  saveNotifications(items);
  return n;
}

export function getRewardTarget(customer) {
  const t = Number(customer?.rewardTarget ?? 6);
  return Number.isFinite(t) && t > 0 ? t : 6;
}

export class LoyaltyAdminStorage {
  getDB() { return loadDB(); }
  saveDB(db) { saveDB(db); }

  // Phase 5
  appendEvent(args) { return appendEvent(args); }
  pushNotification(args) { return pushNotification(args); }
  loadEventLog() { return loadEventLog(); }
  loadNotifications() { return loadNotifications(); }
}

