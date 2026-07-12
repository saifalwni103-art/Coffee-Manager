import { getSession, logout } from './auth.js';
import { renderOrLoadCustomerQRCode } from './qr.js';

function renderDashboard(){
  const session = getSession();


  if(!session){
    window.location.href = 'loyalty_login.html';
    return;
  }

  document.getElementById('welcome-name').textContent = session.firstName || '';
  document.getElementById('customer-id').textContent = session.customerId || '';

  const target = Number(session.rewardTarget ?? 0);
  const count = Number(session.coffeeCount ?? 0);
  const remaining = Math.max(0, target - count);

  document.getElementById('coffee-progress').textContent = `${count} / ${target}`;

  const remainingEl = document.getElementById('coffee-remaining');
  if(remainingEl) remainingEl.textContent = String(remaining);

  const fill = document.getElementById('coffee-progress-fill');
  const bar = document.querySelector('.progress-bar');
  const pct = target > 0 ? Math.max(0, Math.min(100, (count/target)*100)) : 0;
  if(fill) fill.style.width = pct.toFixed(0) + '%';
  if(bar){
    bar.setAttribute('aria-valuenow', String(count));
    bar.setAttribute('aria-valuemax', String(target));
  }

  document.getElementById('account-status').textContent = session.accountStatus || '';

  // Personal QR Code (Phase 3)
  renderOrLoadCustomerQRCode(session.customerId);
}

function bindLogout(){
  const btn = document.getElementById('logout-btn');
  if(!btn) return;
  btn.addEventListener('click', ()=>{
    logout();
    window.location.href = 'loyalty_login.html';
  });
}

(function boot(){
  // Listen for admin scanner updates so the customer dashboard refreshes automatically.
  window.addEventListener('loyalty-customer-updated', ()=>{


    // Re-render from session storage (admin will update localStorage; session updates on next reload).
    // For now, just reload session by reloading the page state from localStorage.
    // We keep it simple and fully safe: refresh the dashboard values.
    try{
      renderDashboard();
    }catch(e){
      // Ignore rendering errors.
    }
  });

  renderDashboard();
  bindLogout();
})();


