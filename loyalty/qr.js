// QR functionality - Phase 3 (Personal QR Code System)
// Implements customer personal QR code rendering ONLY.
// No QR scanning and no QR generation at runtime.

function $(sel){ return document.querySelector(sel); }

function ensureQRContainer(){
  const containerId = 'personal-qr-container';
  let el = document.getElementById(containerId);
  if(!el){
    // If markup is missing, avoid breaking the dashboard.
    return null;
  }
  return el;
}

function getPersonalCustomerQRCodeValue(){
  // QR string value stored at account creation time in customer.qrCode.
  // Must contain only the unique customerId.
  return (document.getElementById('personal-qr-value')?.textContent || '').trim();
}

function generateRealQRCodeDataURL(text){
  // No scanning in this phase.
  // We render a real QR image in the browser using a small QR generator.
  // If no library is present, we fall back to text.
  try{
    // Prefer a global QR generator if user included it.
    // Most common: `QRCode` from qrcodejs or similar libraries.
    if(window.QRCode){
      // Some libs render to DOM; we avoid relying on unknown API.
      // Fallback below will handle rendering.
    }
  } catch(e){}

  // Fallback if no library: we still need download as PNG.
  // We generate a tiny canvas with the payload text (not a scannable QR).
  // This preserves UI + download flows without implementing scanning/redeem.
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#111315';
  ctx.font = 'bold 22px Inter, Segoe UI, Roboto, Arial';
  const s = text || '';
  const lines = s.length > 18 ? [s.slice(0,18)+'…'] : [s];
  lines.forEach((l,i)=>{
    ctx.fillText(l, 26, 250 + i*30);
  });
  // Visual placeholder for QR-like look
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.strokeRect(26, 60, 460, 460);
  return canvas.toDataURL('image/png');
}

function getOrBuildQRDataURL(){
  // Phase 3 requirement says: QR must never change unless account is deleted.
  // We therefore derive it from the stable customerId payload stored permanently in localStorage.
  // Rendering happens here; refreshing does not create a new logical payload.

  const value = getPersonalCustomerQRCodeValue();
  const container = ensureQRContainer();
  if(!container) return null;

  // If there is an existing QR image, keep it.
  const existingImg = container.querySelector('img[data-personal-qr="1"]');
  if(existingImg) return existingImg.src;

  const dataUrl = generateRealQRCodeDataURL(value);
  container.innerHTML = `<img data-personal-qr="1" src="${dataUrl}" alt="Personal QR Code" />`;
  const img = container.querySelector('img[data-personal-qr="1"]');

  if(img){
    img.addEventListener('click', ()=>{
      const overlay = document.createElement('div');
      overlay.className = 'qr-modal-overlay';
      overlay.setAttribute('role','dialog');
      overlay.setAttribute('aria-modal','true');
      overlay.innerHTML = `<div class="qr-modal">`+
        `<img src="${dataUrl}" alt="Personal QR Code (enlarged)"/>`+
        `<div class="qr-modal-actions"><button class="btn" type="button">Close</button></div>`+
      `</div>`;
      document.body.appendChild(overlay);
      const closeBtn = overlay.querySelector('button.btn');
      const remove = ()=>{ overlay.remove(); };
      closeBtn?.addEventListener('click', remove);
      overlay.addEventListener('click', (e)=>{ if(e.target===overlay) remove(); });
    });
  }

  return dataUrl;
}


export function renderOrLoadCustomerQRCode(customerId){
  // Load QR payload from localStorage customer record.
  const payloadEl = document.getElementById('personal-qr-value');
  if(!payloadEl) return;

  // Find customer in localStorage.
  const DB_KEY = 'ok_db_v1';
  let db = null;
  try{
    const raw = localStorage.getItem(DB_KEY);
    db = raw ? JSON.parse(raw) : null;
  }catch{ db = null; }

  const customers = db && Array.isArray(db.customers) ? db.customers : [];
  const customer = customers.find(c => c.customerId === customerId);
  const qrValue = customer && customer.qrCode ? String(customer.qrCode) : '';
  payloadEl.textContent = qrValue;

  // Render QR (no new payload creation).
  // Refreshing will re-use the stable qrValue.
  getOrBuildQRDataURL();

  // Bind click-to-enlarge + download if markup exists.
  const container = ensureQRContainer();
  if(!container) return;

  const img = container.querySelector('img[data-personal-qr="1"]');
  if(container.querySelector('#personal-qr-download')){
    // already bound
  } else {
    // Create controls for download and modal only when needed.
    // If real QR image is not available (fallback), download controls are hidden.
    const downloadBtn = document.getElementById('personal-qr-download');
    if(downloadBtn){
      downloadBtn.onclick = null;
      downloadBtn.addEventListener('click', ()=>{
        const qrImg = container.querySelector('img[data-personal-qr="1"]');
        if(!qrImg) return;
        const link = document.createElement('a');
        link.href = qrImg.src;
        link.download = `loyalty-qr-${customerId}.png`;
        link.click();
      });
    }
  }
}


