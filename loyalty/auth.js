import { normalizeEmail, normalizePhone, uid, toISODateTime } from './utils.js';

const DB_KEY = 'ok_db_v1';
const SESSION_KEY = 'loyalty_session_v1';

function loadDB(){
  const raw = localStorage.getItem(DB_KEY);
  if(raw) return JSON.parse(raw);
  const init = { inventory: [], movements: [], sales: [], employees: [], products: [], customers: [], meta:{created: new Date().toISOString(), lastReset: new Date().toISOString().slice(0,10)} };
  localStorage.setItem(DB_KEY, JSON.stringify(init));
  return init;
}

function saveDB(db){ localStorage.setItem(DB_KEY, JSON.stringify(db)); }

function ensureCustomers(db){
  if(!Array.isArray(db.customers)) db.customers = [];
  return db;
}

function setFieldError(container, fieldName, msg){
  const el = container.querySelector(`[data-error-for="${fieldName}"]`);
  if(!el) return;
  el.textContent = msg || '';
}

function setFormMessage(container, type, msg){
  const el = container.querySelector('#form-message');
  if(!el) return;
  el.classList.remove('error','success');
  if(type) el.classList.add(type);
  el.textContent = msg || '';
}

async function sha256Hex(str){
  // Using WebCrypto for hashing.
  const enc = new TextEncoder().encode(String(str));
  const digest = await crypto.subtle.digest('SHA-256', enc);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes).map(b => b.toString(16).padStart(2,'0')).join('');
}

async function hashPassword(password){
  // Phase 2: hash only (no salting yet since we are not implementing full security scheme).
  return sha256Hex(password);
}

function findCustomerByEmailOrPhone(db, identifier){
  const email = normalizeEmail(identifier);
  const phone = normalizePhone(identifier);
  return (db.customers || []).find(c => {
    const cEmail = normalizeEmail(c.email);
    const cPhone = normalizePhone(c.phoneNumber);
    return (email && cEmail === email) || (phone && cPhone === phone);
  });
}

function emailOrPhoneExists(db, { email, phoneNumber }){
  const nEmail = normalizeEmail(email);
  const nPhone = normalizePhone(phoneNumber);
  return (db.customers || []).some(c => {
    const cEmail = normalizeEmail(c.email);
    const cPhone = normalizePhone(c.phoneNumber);
    if(nEmail && cEmail === nEmail) return true;
    if(nPhone && cPhone === nPhone) return true;
    return false;
  });
}

function isEmailUnique(db, email){
  const nEmail = normalizeEmail(email);
  return !(db.customers || []).some(c => normalizeEmail(c.email) === nEmail);
}

function isPhoneUnique(db, phoneNumber){
  const nPhone = normalizePhone(phoneNumber);
  return !(db.customers || []).some(c => normalizePhone(c.phoneNumber) === nPhone);
}

function generateCustomerPersonalQRPayload(customerId){
  // QR contents must contain ONLY the unique customerId (no PII).
  return String(customerId);
}

function generateStableQRCodeValue(customerId){
  // For now (Phase 3), we store a stable immutable value in qrCode.
  // QR rendering uses this value and must never change unless account is deleted.
  return generateCustomerPersonalQRPayload(customerId);
}

function createSession(customer){
  const payload = {
    customerId: customer.customerId,
    firstName: customer.firstName,
    accountStatus: customer.accountStatus,
    coffeeCount: customer.coffeeCount,
    rewardTarget: customer.rewardTarget
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
}

function clearSession(){
  localStorage.removeItem(SESSION_KEY);
}

export function getSession(){
  const raw = localStorage.getItem(SESSION_KEY);
  if(!raw) return null;
  try{ return JSON.parse(raw); } catch { return null; }
}

async function handleRegistration(){
  const form = document.querySelector('#register-form');
  if(!form) return;

  const container = document;
  const get = (id) => document.getElementById(id);

  form.addEventListener('submit', async (e)=>{
    e.preventDefault();
    setFormMessage(container, null, '');

    const firstNameEl = get('firstName');
    const lastNameEl = get('lastName');
    const phoneEl = get('phoneNumber');
    const emailEl = get('email');
    const passEl = get('password');
    const confirmEl = get('confirmPassword');

    // Clear field errors
    ['firstName','lastName','phoneNumber','email','password','confirmPassword'].forEach(f => setFieldError(container, f, ''));

    const firstName = (firstNameEl.value || '').trim();
    const lastName = (lastNameEl.value || '').trim();
    const phoneNumber = (phoneEl.value || '').trim();
    const email = (emailEl.value || '').trim();
    const password = passEl.value || '';
    const confirmPassword = confirmEl.value || '';

    let ok = true;

    if(!firstName){ setFieldError(container,'firstName','First name is required'); ok=false; }
    if(!lastName){ setFieldError(container,'lastName','Last name is required'); ok=false; }
    if(!phoneNumber){ setFieldError(container,'phoneNumber','Phone number is required'); ok=false; }
    if(!email){ setFieldError(container,'email','Email is required'); ok=false; }
    if(!password){ setFieldError(container,'password','Password is required'); ok=false; }
    if(!confirmPassword){ setFieldError(container,'confirmPassword','Confirm password is required'); ok=false; }

    // Basic email format check (user-friendly)
    const emailNorm = normalizeEmail(email);
    if(ok && emailNorm && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)){
      setFieldError(container,'email','Enter a valid email address');
      ok=false;
    }

    if(ok && password !== confirmPassword){
      setFieldError(container,'confirmPassword','Passwords do not match');
      ok=false;
    }

    const db = ensureCustomers(loadDB());

    if(ok){
      if(!isEmailUnique(db, email)){
        setFieldError(container,'email','This email is already registered');
        ok=false;
      }
    }

    if(ok){
      if(!isPhoneUnique(db, phoneNumber)){
        setFieldError(container,'phoneNumber','This phone number is already registered');
        ok=false;
      }
    }

    if(!ok) return;

    try{
      const hashedPassword = await hashPassword(password);
      const newCustomerId = uid('cust');
      const customer = {
        customerId: newCustomerId,
        firstName,
        lastName,
        phoneNumber: normalizePhone(phoneNumber),
        email: normalizeEmail(email),
        password: hashedPassword,
        // Stable immutable QR payload stored at account creation.
        // QR contains ONLY the customerId.
        qrCode: generateStableQRCodeValue(newCustomerId),
        coffeeCount: 0,
        rewardTarget: 6,
        lastScan: '',
        accountStatus: 'Active',
        createdDate: toISODateTime(new Date())
      };

      db.customers.push(customer);
      saveDB(db);

      createSession(customer);
      setFormMessage(container,'success','Registration successful. Redirecting to login...');
      setTimeout(()=>{
        window.location.href = 'loyalty_login.html';
      }, 600);
    } catch (err){
      console.error(err);
      setFormMessage(container,'error','Registration failed. Please try again.');
    }
  });
}

async function handleLogin(){
  const form = document.querySelector('#login-form');
  if(!form) return;

  const container = document;
  const get = (id) => document.getElementById(id);

  form.addEventListener('submit', async (e)=>{
    e.preventDefault();
    setFormMessage(container, null, '');

    ['loginIdentifier','loginPassword'].forEach(f => setFieldError(container, f, ''));

    const identifierEl = get('loginIdentifier');
    const passwordEl = get('loginPassword');

    const identifier = (identifierEl.value || '').trim();
    const password = passwordEl.value || '';

    let ok = true;
    if(!identifier){ setFieldError(container,'loginIdentifier','Email or phone number is required'); ok=false; }
    if(!password){ setFieldError(container,'loginPassword','Password is required'); ok=false; }
    if(!ok) return;

    const db = ensureCustomers(loadDB());
    const customer = findCustomerByEmailOrPhone(db, identifier);

    if(!customer){
      setFieldError(container,'loginIdentifier','No account found for this email/phone');
      return;
    }

    try{
      const hashed = await hashPassword(password);
      if(customer.password !== hashed){
        setFieldError(container,'loginPassword','Incorrect password');
        return;
      }

      if(String(customer.accountStatus || '').toLowerCase() !== 'active'){
        setFormMessage(container,'error','Your account is not active. Please contact support.');
        return;
      }

      createSession(customer);
      setFormMessage(container,'success','Login successful. Redirecting...');
      setTimeout(()=>{
        window.location.href = 'loyalty_dashboard.html';
      }, 450);
    } catch(err){
      console.error(err);
      setFormMessage(container,'error','Login failed. Please try again.');
    }
  });
}

function boot(){
  const page = window.__LOYALTY_PAGE__;
  if(page === 'register'){
    handleRegistration();
  } else if(page === 'login'){
    handleLogin();
  }
}

boot();

export function logout(){
  clearSession();
}

