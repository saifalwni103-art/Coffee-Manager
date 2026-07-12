/* Lightweight SPA logic for inventory, movements, dashboard, reports, PDF export */


(function(){
  const DB_KEY = 'ok_db_v1';
  const THEME_KEY = 'coffee-theme';

  function pad(n){return n<10? '0'+n:''+n}
  function todayISO(){ const d=new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}` }
  function now(){ return new Date().toISOString() }

  function loadDB(){
    const raw = localStorage.getItem(DB_KEY);
    if(raw) return JSON.parse(raw);
    const init = { inventory: [], movements: [], sales: [], employees: [], products: [], customers: [], meta:{created: now(), lastReset: todayISO()} };
    localStorage.setItem(DB_KEY, JSON.stringify(init));
    return init;
  }

  function saveDB(db){ localStorage.setItem(DB_KEY, JSON.stringify(db)) }

  function getStoredTheme(){
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  }

  function getThemeColor(varName, fallback){
    return getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || fallback;
  }

  function applyTheme(theme){
    const resolved = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', resolved);
    localStorage.setItem(THEME_KEY, resolved);

    const toggle = document.getElementById('theme-toggle');
    if(toggle){
      toggle.textContent = resolved === 'light' ? '☀️ Light' : '🌙 Dark';
      toggle.setAttribute('aria-pressed', String(resolved === 'light'));
    }

    if(document.getElementById('revenueChart')) renderDashboard();
    if(document.getElementById('reportChart')) renderReports('daily');
  }

  function toggleTheme(){
    const current = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    applyTheme(current === 'light' ? 'dark' : 'light');
  }

  let db = loadDB();

  // Midnight reset: ensure day isolation by updating meta.lastReset when date changes
  function checkMidnight(){ const t = todayISO(); if(db.meta.lastReset !== t){ db.meta.lastReset = t; saveDB(db); renderAll(); } }
  setInterval(checkMidnight, 30*1000);
  checkMidnight();

  // Utilities
  function uid(prefix='id'){ return prefix + '_' + Math.random().toString(36).slice(2,9) }
  function $(sel){ return document.querySelector(sel) }

  // Currency formatting helper (used across History + reports)
  function formatCurrency(value) {
    return `${Number(value || 0).toFixed(3)} TND`;
  }


  // Simple category mapping for Daily History grouping
  function getCategoryForName(name){
    const n = name.toLowerCase();
    if(n.includes('coffee')) return 'Coffee';
    if(n.includes('tea')) return 'Tea';
    if(n.includes('water')) return 'Water';
    if(n.includes('cola') || n.includes('drink') || n.includes('soda')) return 'Soft Drinks';
    return 'Misc';
  }



  // Safe DB migration (Phase 1)
  function migrateDB(){
    // Inventory: ensure legacy costing fields exist (non-breaking)
    if(!Array.isArray(db.inventory)) db.inventory = [];
    db.inventory.forEach(i=>{
      if(i && typeof i === 'object'){
        if(i.purchaseCost === undefined) i.purchaseCost = 0;
        if(i.sellingPrice === undefined) i.sellingPrice = 0;
      }
    });



    // Products: keep backward compatibility (selling prices live in products.price)
    if(!Array.isArray(db.products)) db.products = [];
    db.products.forEach(p=>{
      if(p && typeof p === 'object'){
        if(p.price === undefined) p.price = 0;
      }
    });

    // Loyalty customers collection (Phase 1 foundation)
    if(!Array.isArray(db.customers)) db.customers = [];

    saveDB(db);
  }


  // Run migration once on startup
  try{ migrateDB(); } catch(e){ console.warn('Migration failed (safe fallback):', e); }

  // Financial computations (dashboard/reporting)
  function computeInventoryValue(){
    // Without FIFO batches, inventory value uses remaining quantity * purchaseCost (legacy field).
    // If purchaseCost missing, migration sets it to 0.
    return (db.inventory || []).reduce((sum, i)=> sum + Number(i.qty || 0) * Number(i.purchaseCost || 0), 0);
  }

  function computeSalesProfitToday(){
    const revenueToday = (db.sales || []).filter(s=>s.date===todayISO()).reduce((sum, s)=>sum + Number(s.amount || 0), 0);
    const today = todayISO();
    const exits = (db.movements || []).filter(m=>m.type==='Exit' && (m.ts||'').split('T')[0]===today);

    const cogsToday = exits.reduce((sum, m)=>{
      if(m.cost !== undefined && Number.isFinite(Number(m.cost))) return sum + Number(m.cost);
      // If cost is not present, fall back to purchaseAmount
      if(m.purchaseAmount !== undefined) return sum + Number(m.purchaseAmount || 0);
      return sum;
    }, 0);

    const profitToday = revenueToday - cogsToday;
    const marginToday = revenueToday > 0 ? (profitToday / revenueToday) * 100 : 0;
    return { cogsToday, profitToday, marginToday };
  }


  // Inventory operations
  function addItem(name, qty=0, min=1, unit=''){ 

    const item={
      id:uid('item'),
      name,
      unit: unit || '',
      qty: Number(qty),
      minStock: Number(min),
      created: now(),
      category: getCategoryForName(name)
    };

    db.inventory.push(item);
    saveDB(db);
    renderInventory();
    renderInventoryHistory();
  }


  function changeStock(itemId, delta, type='Entry', finance={}){
    const item = db.inventory.find(i=>i.id===itemId);
    if(!item) return;

    item.qty = Number(item.qty) + Number(delta);

    const movement = {
      id: uid('m'),
      itemId,
      name: item.name,
      type,
      qty: Number(delta),
      ts: now(),
      category: item.category,
      // finance fields attached to movements (Entry/Exit)
      purchaseAmount: finance.purchaseAmount !== undefined ? Number(finance.purchaseAmount) : undefined,
      sellingAmount: finance.sellingAmount !== undefined ? Number(finance.sellingAmount) : undefined
    };

    // Keep backward compatibility: don't attach undefined keys everywhere
    if(movement.purchaseAmount === undefined) delete movement.purchaseAmount;
    if(movement.sellingAmount === undefined) delete movement.sellingAmount;

    // Profit metrics (optional for Phase 2/3; computed from amounts when both exist)
    if(type === 'Entry' && movement.purchaseAmount !== undefined){
      movement.cost = movement.purchaseAmount;
      movement.revenue = 0;
      movement.profit = -movement.purchaseAmount;
    }
    if(type === 'Exit' && movement.sellingAmount !== undefined){
      movement.cost = movement.purchaseAmount !== undefined ? movement.purchaseAmount : undefined;
      movement.revenue = movement.sellingAmount;
      movement.profit = movement.cost !== undefined ? movement.revenue - movement.cost : undefined;
    }

    db.movements.push(movement);
    saveDB(db);

    // IMPORTANT: Inventory updates must NOT affect Sales/Revenue.
    // Only refresh Inventory-related UI.
    renderInventory();
    renderRecentMovements();
    renderInventoryHistory();
  }



  // Stock update modal
  function openStockUpdateModal(itemId){
    const modal = $('#update-stock-modal');
    if(!modal) return;
    const hiddenId = $('#update-stock-item-id');
    const qtyInput = $('#update-stock-qty');
    const actionSelect = $('#update-stock-action');
    const financeLabel = $('#update-stock-finance-label');

    if(hiddenId) hiddenId.value = itemId;
    if(qtyInput) qtyInput.value = '1';
    if(actionSelect) actionSelect.value = 'Entry';
    if(financeLabel) financeLabel.textContent = 'Purchase Amount (TND)';

    modal.classList.add('open');
    modal.setAttribute('aria-hidden','false');
    setTimeout(()=>{ qtyInput && qtyInput.focus && qtyInput.focus(); },0);
  }


  function closeStockUpdateModal(){
    const modal = $('#update-stock-modal');
    if(!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden','true');
  }



  // Employee operations

  function addEmployee(name, wage=0){ if(!db.employees) db.employees=[]; const emp = {id:uid('e'), name, wage: Number(wage), joinedDate: todayISO(), attendance: {}}; db.employees.push(emp); saveDB(db); renderStaffTable(); }
  function deleteEmployee(empId){ db.employees = db.employees.filter(e=>e.id!==empId); saveDB(db); renderStaffTable(); }
  function markAttendance(empId, status){ const emp = db.employees.find(e=>e.id===empId); if(emp){ emp.attendance = emp.attendance || {}; emp.attendance[todayISO()] = status; saveDB(db); renderAttendanceTable(); } }

  // Product operations
  function addProduct(name, price, image, type){
    if(!db.products) db.products=[];
    const t = type || getCategoryForName(name);
    db.products.push({id:uid('p'), name, price: Number(price), image, type: t});
    saveDB(db);
    renderProductsTable();
    renderSalesProducts();
    $('#prod-name').value='';
    $('#prod-price').value='0.000';
    $('#prod-image-preview').innerHTML='';
    ($('#prod-image-input')).value='';
  }


  function deleteProduct(prodId){ db.products = db.products.filter(p=>p.id!==prodId); saveDB(db); renderProductsTable(); }
  function renderProductsTable(){ const tbody = $('#products-tbody'); tbody.innerHTML=''; if(!db.products || db.products.length===0) { tbody.innerHTML='<tr><td colspan="5">No products yet.</td></tr>'; return };
    db.products.forEach(prod=>{
      const tr = document.createElement('tr');
      const typeTxt = prod.type || getCategoryForName(prod.name);
      tr.innerHTML = `<td class="img-cell"><div class="prod-img">${prod.image ? '<img src="'+prod.image+'" alt="'+prod.name+'"/>' : '<div class="img-placeholder">No Image</div>'}</div></td><td>${prod.name}</td><td>${typeTxt}</td><td>${prod.price.toFixed(3)} TND</td><td><button class="btn del" data-prod-id="${prod.id}">🗑️</button></td>`;
      tbody.appendChild(tr);
    })

    tbody.querySelectorAll('.btn.del').forEach(btn=>btn.addEventListener('click', ()=>{ if(confirm('Delete product?')) deleteProduct(btn.getAttribute('data-prod-id')); }));
  }

  // Sales products grid
  let cart = { items: [] }; // {productId, qty}

  function getCartLinePrice(productId){ const prod = db.products.find(p=>p.id===productId); return prod ? Number(prod.price) : 0; }
  function getCartTotal(){ return cart.items.reduce((sum, line)=> sum + getCartLinePrice(line.productId) * line.qty, 0); }

  function addToCart(productId, qty=1){
    const existing = cart.items.find(l=>l.productId===productId);
    if(existing) existing.qty += qty;
    else cart.items.push({productId, qty});
    renderCart();
  }

  function setCartQty(productId, qty){
    qty = Number(qty);
    cart.items = cart.items.filter(l=> l.productId!==productId);
    if(qty>0) cart.items.push({productId, qty});
    renderCart();
  }

  function removeFromCart(productId){
    cart.items = cart.items.filter(l=>l.productId!==productId);
    renderCart();
  }

  function renderSalesProducts(){
    const grid = $('#sales-products-grid');
    if(!grid) return;
    grid.innerHTML='';
    if(!db.products || db.products.length===0){
      grid.innerHTML = '<p class="muted">No products yet. Add a product first.</p>';
      return;
    }
    db.products.forEach(prod=>{
      const card = document.createElement('div');
      card.className = 'sales-prod-card';
      card.innerHTML = `
        <div class="sales-prod-img">${prod.image ? '<img src="'+prod.image+'" alt="'+prod.name+'"/>' : ''}</div>
        <div class="sales-prod-name">${prod.name}</div>
        <div class="sales-prod-price">${prod.price.toFixed(3)} TND</div>
        <button class="btn primary sales-add" type="button" data-prod-id="${prod.id}">+ Add</button>
      `;
      grid.appendChild(card);
    })

    grid.querySelectorAll('button.sales-add').forEach(btn=>{
      btn.addEventListener('click', ()=>{
        const id = btn.getAttribute('data-prod-id');
        addToCart(id, 1);
      })
    })
  }

  function renderCart(){
    const el = $('#cart-items');
    const totalEl = $('#cart-total');
    if(!el || !totalEl) return;

    if(cart.items.length===0){
      el.innerHTML='Cart is empty';
      totalEl.textContent = '0.000 TND';
      const completeBtn = $('#complete-sale');
      if(completeBtn) completeBtn.disabled = true;
      return;

    }

    // (no changes below; UI + dashboard logic keeps stock/sales decoupling)


    el.innerHTML='';
    cart.items.forEach(line=>{
      const prod = db.products.find(p=>p.id===line.productId);
      if(!prod) return;
      const lineEl = document.createElement('div');
      lineEl.className = 'cart-line';
      lineEl.innerHTML = `
        <div class="cart-line-name">${prod.name}</div>
        <div class="cart-line-qty">
          <button class="btn small cart-minus" type="button" data-prod-id="${prod.id}">-</button>
          <span class="cart-qty">${line.qty}</span>
          <button class="btn small cart-plus" type="button" data-prod-id="${prod.id}">+</button>
        </div>
        <div class="cart-line-price">${(prod.price*line.qty).toFixed(3)} TND</div>
        <button class="btn del cart-remove" type="button" data-prod-id="${prod.id}">✕</button>
      `;
      el.appendChild(lineEl);
    })

    const total = getCartTotal();
    totalEl.textContent = total.toFixed(3) + ' TND';
    const completeBtn = $('#complete-sale');
    if(completeBtn) completeBtn.disabled = false;

    el.querySelectorAll('button.cart-plus').forEach(b=> b.addEventListener('click', ()=>{
      const id = b.getAttribute('data-prod-id');
      const line = cart.items.find(l=>l.productId===id);
      if(line) setCartQty(id, line.qty + 1);
    }))
    el.querySelectorAll('button.cart-minus').forEach(b=> b.addEventListener('click', ()=>{
      const id = b.getAttribute('data-prod-id');
      const line = cart.items.find(l=>l.productId===id);
      if(line) setCartQty(id, line.qty - 1);
    }))
    el.querySelectorAll('button.cart-remove').forEach(b=> b.addEventListener('click', ()=>{
      removeFromCart(b.getAttribute('data-prod-id'));
    }))
  }

  // Inventory Complete History
  function renderInventoryHistory(){
    const tbody = $('#inventory-history-tbody');
    if(!tbody) return;

    const dateInput = $('#inventory-history-date');
    const target = (dateInput && dateInput.value) ? dateInput.value : todayISO();

    if(!db.movements || db.movements.length===0){
      tbody.innerHTML = '<tr><td colspan="4" class="no-data">No history yet</td></tr>';
      return;
    }

    const rows = db.movements
      .filter(m => (m.ts || '').split('T')[0] === target)
      .slice()
      .sort((a,b)=> (b.ts||'').localeCompare(a.ts||''));

    tbody.innerHTML='';
    if(rows.length===0){
      tbody.innerHTML = '<tr><td colspan="4" class="no-data">No movements for this date</td></tr>';
      return;
    }

    rows.forEach(m=>{
      const tr = document.createElement('tr');
      const isEntry = (m.type === 'Entry');
      const qtyClass = m.type === "Entry"
        ? "text-success"
        : "text-danger";

      const priceClass =
        m.type === "Entry"
          ? "history-price-entry"
          : "history-price-exit";



      tr.innerHTML = `
        <td>${new Date(m.ts).toLocaleString()}</td>
        <td>${m.name || 'Unknown'}</td>
        <td>${m.type}</td>
        <td class="${qtyClass}" style="text-align:right">${m.qty}</td>
        <td class="${priceClass}" style="text-align:right">${formatCurrency(m.type === 'Entry'
          ? (m.purchaseAmount !== undefined ? Number(m.purchaseAmount) : undefined)
          : (m.sellingAmount !== undefined ? Number(m.sellingAmount) : undefined))}</td>
      `;

      tbody.appendChild(tr);
    });
  }


  // UI rendering


  function renderInventory(){ const tbody = $('#inventory-list'); tbody.innerHTML=''; if(db.inventory.length===0) { tbody.innerHTML='<tr><td colspan="5">No items yet.</td></tr>'; return };
    db.inventory.forEach(item=>{
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${item.name}</td>
        <td>${item.qty}</td>
        <td>${item.unit || ''}</td>
        <td>${item.minStock}</td>
        <td class="actions">
          <button class="btn" data-action="view" data-id="${item.id}">👁️</button>
          <button class="btn" data-action="edit" data-id="${item.id}">Edit</button>
          <button class="btn primary" data-action="stock" data-id="${item.id}">Stock</button>
          <button class="btn del" data-action="delete" data-id="${item.id}" title="Delete Item" aria-label="Delete Item">🗑️</button>
        </td>

      `;
      tbody.appendChild(tr);
    })
    // attach actions
    tbody.querySelectorAll('button[data-action]').forEach(btn=> btn.addEventListener('click', async (e)=>{
      const id = btn.getAttribute('data-id'); const action = btn.getAttribute('data-action');
      if(action==='edit'){ openEditInventoryModal(id) }

      if(action==='view'){ showItemHistory(id) }
      if(action==='stock'){ openStockUpdateModal(id) }
      if(action==='delete'){ openDeleteInventoryModal(id) }
    })) }



  // Inventory Edit modal
  function openEditInventoryModal(itemId){
    const modal = $('#edit-inventory-modal');
    if(!modal) return;

    const item = db.inventory.find(i => i.id === itemId);
    if(!item) return;

    const hiddenId = $('#edit-inventory-item-id');
    const nameInput = $('#edit-inventory-name');
    const typeInput = $('#edit-inventory-type');
    const unitInput = $('#edit-inventory-unit');
    const qtyInput = $('#edit-inventory-qty');
    const minInput = $('#edit-inventory-min');
    const priceInput = $('#edit-inventory-price');

    if(hiddenId) hiddenId.value = item.id;
    if(nameInput) nameInput.value = item.name || '';
    if(typeInput) typeInput.value = item.category || 'Misc';
    if(unitInput) unitInput.value = item.unit || '';
    if(qtyInput) qtyInput.value = String(item.qty ?? 0);
    if(minInput) minInput.value = String(item.minStock ?? 0);

    // Try to sync price from matching product by name, fallback to 0
    const prod = (db.products || []).find(p => (p.name || '').toLowerCase() === (item.name || '').toLowerCase());
    if(priceInput) priceInput.value = String(Number(prod?.price ?? 0));

    modal.classList.add('open');
    modal.setAttribute('aria-hidden','false');

    setTimeout(()=>{ nameInput && nameInput.focus && nameInput.focus(); },0);
  }

  function openDeleteInventoryModal(itemId){
    // Build once and reuse
    let modal = document.getElementById('delete-inventory-modal');
    if(!modal){
      modal = document.createElement('div');
      modal.id = 'delete-inventory-modal';
      modal.className = 'modal-overlay';
      modal.setAttribute('aria-hidden','true');
      modal.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="delete-inventory-title">
          <div class="modal-head">
            <div>
              <div class="modal-title" id="delete-inventory-title">Delete Inventory Item</div>
              <div class="modal-sub muted" id="delete-inventory-sub">Are you sure you want to permanently delete this item? This action cannot be undone.</div>
            </div>
            <button class="btn del modal-close" id="delete-inventory-modal-close" type="button">✕</button>
          </div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:14px">
            <div class="muted" style="color:var(--muted);font-size:14px;line-height:1.4">
              This action cannot be undone.
            </div>
            <div style="display:flex;gap:10px;">
              <button class="btn" id="delete-inventory-cancel" type="button" style="flex:1">Cancel</button>
              <button class="btn del" id="delete-inventory-confirm" type="button" style="flex:1">Delete</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      const close = modal.querySelector('#delete-inventory-modal-close');
      const cancel = modal.querySelector('#delete-inventory-cancel');
      close?.addEventListener('click', ()=> closeDeleteInventoryModal());
      cancel?.addEventListener('click', ()=> closeDeleteInventoryModal());
      modal.addEventListener('click', (e)=>{ if(e.target===modal) closeDeleteInventoryModal(); });
      window.addEventListener('keydown', (e)=>{ if(e.key==='Escape' && modal.classList.contains('open')) closeDeleteInventoryModal(); });
    }

    const confirmBtn = document.getElementById('delete-inventory-confirm');
    if(confirmBtn){
      // remove previous click handlers by cloning
      const newConfirm = confirmBtn.cloneNode(true);
      confirmBtn.parentNode.replaceChild(newConfirm, confirmBtn);
      newConfirm.addEventListener('click', ()=>{
        deleteInventoryItem(itemId);
        closeDeleteInventoryModal();
      });
    }

    modal.classList.add('open');
    modal.setAttribute('aria-hidden','false');
  }

  function closeDeleteInventoryModal(){
    const modal = document.getElementById('delete-inventory-modal');
    if(!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden','true');
  }

  function deleteInventoryItem(itemId){
    // Remove inventory item
    const item = (db.inventory || []).find(i=>i.id===itemId);
    if(!item) return;

    const itemName = item.name || '';

    // 1) Remove from inventory
    db.inventory = (db.inventory || []).filter(i=>i.id!==itemId);

    // 2) Remove related movements/history
    db.movements = (db.movements || []).filter(m=>m.itemId!==itemId);

    // 3) Remove related product record associated with this inventory item
    // Existing code matches product<->inventory by product.name == inventory.name.
    if(db.products && Array.isArray(db.products)){
      db.products = db.products.filter(p => String(p.name || '').toLowerCase() !== String(itemName).toLowerCase());
    }

    saveDB(db);

    // Refresh UI (inventory table + inventory history + dashboard inventory status)
    renderInventory();
    renderInventoryHistory();
    renderDashboard();
    renderRecentMovements();
  }

  function showItemHistory(itemId){

    const item = db.inventory.find(i=>i.id===itemId);
    const rows = db.movements.filter(m=>m.itemId===itemId).sort((a,b)=>b.ts.localeCompare(a.ts));


    // Modal (same site) instead of new window
    let modal = document.getElementById('history-modal');
    if(!modal){
      modal = document.createElement('div');
      modal.id = 'history-modal';
      modal.className = 'modal-overlay';
      modal.innerHTML = `
        <div class="modal">
          <div class="modal-head">
            <div>
              <div class="modal-title" id="history-title">Item History</div>
              <div class="modal-sub muted" id="history-sub">&nbsp;</div>
            </div>
            <button class="btn del modal-close" type="button">✕</button>
          </div>
          <div class="modal-body">
            <div class="table-wrap" style="max-height:420px;overflow:auto;">
              <table class="history-table">
                <thead>
                  <tr><th>Date & Time</th><th>Action</th><th style="text-align:right">Qty</th><th style="text-align:right">Price</th></tr>
                </thead>
                <tbody id="history-tbody"></tbody>
              </table>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      modal.querySelector('.modal-close').addEventListener('click', ()=> modal.classList.remove('open'));
      modal.addEventListener('click', (e)=>{ if(e.target===modal) modal.classList.remove('open'); });

      // Esc to close
      window.addEventListener('keydown', (e)=>{
        if(e.key==='Escape' && modal.classList.contains('open')) modal.classList.remove('open');
      });
    }

    modal.querySelector('#history-title').textContent = 'History — ' + (item ? item.name : 'Unknown');
    modal.querySelector('#history-sub').textContent = 'Movements: ' + rows.length;

    const tbody = modal.querySelector('#history-tbody');
        tbody.innerHTML = '';
    if(rows.length===0){
      tbody.innerHTML = '<tr><td colspan="4" class="no-data" style="padding:28px">No history yet</td></tr>';
    } else {
    rows.forEach(r=>{
        const tr = document.createElement('tr');
        const isEntry = r.type === 'Entry';
        tr.className = isEntry ? 'money-entry' : (r.type === 'Exit' ? 'money-exit' : '');


        const qtyClass = r.type === "Entry"
          ? "history-qty-entry"
          : "history-qty-exit";

const priceClass =
        r.type === "Entry"
          ? "history-price-entry"
          : "history-price-exit";


        tr.innerHTML = `
          <td>${new Date(r.ts).toLocaleString()}</td>
          <td>${r.type}</td>
          <td class="${qtyClass}" style="text-align:right">${r.qty}</td>
          <td class="${priceClass}" style="text-align:right">${formatCurrency(r.type === 'Entry' ? (r.purchaseAmount !== undefined ? Number(r.purchaseAmount) : undefined) : (r.sellingAmount !== undefined ? Number(r.sellingAmount) : undefined))}</td>
        `;


        tbody.appendChild(tr);
      });
    }

    modal.classList.add('open');
  }



  // Dashboard
  let revenueChart = null;
  function renderDashboard(){
    const cards = $('#dashboard-cards');
    if(cards) { cards.innerHTML=''; }

    const lowCount = db.inventory.filter(i=>Number(i.qty||0) <= Number(i.minStock||0)).length;

    const today = todayISO();
    const salesToday = (db.sales || []).filter(s=>s.date===today).reduce((s,x)=>s+Number(x.amount||0),0);
    const revenueToday = salesToday;

    // Coffees served = total quantity of all sold items today
    const coffeesServed = (db.sales || [])
      .filter(s=>s.date===today)
      .reduce((sum, sale)=> sum + (sale.items || []).reduce((acc, line)=> acc + (Number(line.qty)||0), 0), 0);

    const { cogsToday, profitToday, marginToday } = computeSalesProfitToday();
    const inventoryValue = computeInventoryValue();

    // Weekly/Monthly/TotalRevenue (reusing existing stored sales.by date) 
    const now = new Date();
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    const startOfWeekISO = startOfWeek.toISOString().split('T')[0];

    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfMonthISO = startOfMonth.toISOString().split('T')[0];

    const weeklyRevenue = (db.sales || []).filter(s=>s.date >= startOfWeekISO && s.date <= today).reduce((sum,s)=>sum+Number(s.amount||0),0);
    const monthlyRevenue = (db.sales || []).filter(s=>s.date >= startOfMonthISO && s.date <= today).reduce((sum,s)=>sum+Number(s.amount||0),0);
    const totalRevenue = (db.sales || []).reduce((sum,s)=>sum+Number(s.amount||0),0);

    const totalCoffeesSold = (db.sales || []).reduce((sum, sale)=>{
      return sum + (sale.items || []).reduce((acc, line)=> acc + (Number(line.qty)||0), 0);
    }, 0);

    // Update hero compact stats cards (must keep existing element IDs/classes)
    const heroRevenue = document.querySelector('#dashboard .hero-right .stat.card.big .value');
    const heroCards = document.querySelectorAll('#dashboard .hero-right .stat.card.big');
    if(heroCards && heroCards.length>=2){
      const revEl = heroCards[0].querySelector('.value');
      const coffeeEl = heroCards[1].querySelector('.value');
      if(revEl) revEl.textContent = Number(revenueToday).toFixed(3) + ' TND';
      if(coffeeEl) coffeeEl.textContent = String(coffeesServed);
    }

    // Premium stats row (4 cards)
    const statsWrap = $('#dashboard-statistics');
    if(statsWrap){

      statsWrap.innerHTML='';
      const mk = (title, val) => {
        const el = document.createElement('div');
        el.className='card';
        el.innerHTML = `<strong>${title}</strong><div class="val">${val}</div>`;
        return el;
      };
      statsWrap.appendChild(mk('Weekly Revenue', weeklyRevenue.toFixed(3) + ' TND'));
      statsWrap.appendChild(mk('Monthly Revenue', monthlyRevenue.toFixed(3) + ' TND'));
      statsWrap.appendChild(mk('Total Revenue', totalRevenue.toFixed(3) + ' TND'));
      statsWrap.appendChild(mk('Coffees Sold', totalCoffeesSold));
    }

    // Chart: revenue trend (simple from sales by date) — keep Daily Revenue logic intact
    const revenueCanvas = document.getElementById('revenueChart');
    if(!revenueCanvas) return;
    const ctx = revenueCanvas.getContext('2d');
    const byDate = {};
    (db.sales || []).forEach(s=>{ byDate[s.date] = (byDate[s.date] || 0) + Number(s.amount||0) })
    const labels = Object.keys(byDate).sort();
    const data = labels.map(l=>byDate[l]);
    if(revenueChart) { revenueChart.destroy(); revenueChart = null; }

    const accent = getThemeColor('--accent', '#f6a623');
    const gridColor = getThemeColor('--border', 'rgba(255,255,255,0.12)');
    const tickColor = getThemeColor('--text-secondary', '#9aa0a6');

    // Ensure we reuse the same canvas and do not let Chart.js influence card height.
    revenueChart = new Chart(ctx, {
      type:'line',
      data:{ labels, datasets:[{label:'Revenue', data, borderColor:accent, backgroundColor:accent + '22'}] },
      options:{
        responsive:true,
        maintainAspectRatio:false,
        animation:false,
        devicePixelRatio: window.devicePixelRatio || 1,
        plugins:{ legend:{ display:false } },
        scales:{
          y:{ beginAtZero:true, ticks:{ color:tickColor }, grid:{ color:gridColor } },
          x:{ ticks:{ color:tickColor }, grid:{ color:gridColor } }
        }
      }
    });


    renderInventoryStatusTable();
    renderStockActivity();
  }


  function renderInventoryStatusTable(){
    const tbody = $('#inventory-status-tbody');
    if(!tbody) return;
    tbody.innerHTML='';

    const inv = db.inventory || [];
    if(inv.length===0){
      const tr = document.createElement('tr');
      tr.innerHTML = `<td colspan="4" class="no-data" style="padding:18px">No inventory items</td>`;
      tbody.appendChild(tr);
      return;
    }

    inv.forEach(item=>{
      const qty = Number(item.qty || 0);
      const min = Number(item.minStock || 0);
      let pillClass = 'status-in';
      let label = 'In Stock';
      if(qty <= 0){
        pillClass = 'status-out';
        label = 'Out of Stock';
      } else if(qty <= min){
        pillClass = 'status-low';
        label = 'Low Stock';
      }

      const tr = document.createElement('tr');
      // Unit must come directly from the persisted inventory record.
      // Some older/legacy data may store it under a different key; keep a safe fallback.
      const unitTxt = (item && typeof item === 'object')
        ? (item.unit ?? item.units ?? item.Unit ?? item.measure ?? item.measurement ?? '')
        : '';

      tr.innerHTML = `
        <td>${item.name || 'Unknown'}</td>
        <td>${qty}</td>
        <td>${unitTxt}</td>
        <td><span class="status-pill ${pillClass}">${label}</span></td>
      `;
      tbody.appendChild(tr);
    });
  }

  function renderStockActivity(){
    const tbody = $('#stock-activity-tbody');
    const empty = $('#stock-activity-empty');
    if(!tbody) return;
    if(!empty) return;

    tbody.innerHTML='';
    empty.hidden = true;

    const today = todayISO();
    const movements = (db.movements || []).filter(m => (m.ts||'').split('T')[0] === today);

    if(movements.length===0){
      empty.hidden = false;
      return;
    }

    movements
      .slice()
      .sort((a,b)=> (b.ts||'').localeCompare(a.ts||''))
      .forEach(m=>{
        const tr = document.createElement('tr');
        const timeTxt = m.ts ? new Date(m.ts).toLocaleTimeString() : '';
        const actionTxt = m.type === 'Entry' ? 'Entry' : 'Exit';
        const qty = Number(m.qty || 0);
        tr.innerHTML = `
          <td>${timeTxt}</td>
          <td>${m.name || 'Unknown'}</td>
          <td>${actionTxt}</td>
          <td style="text-align:right">${qty}</td>
        `;
        tbody.appendChild(tr);
      });
  }

  function renderRecentMovements(){
    const el = document.getElementById('recent-movements');
    if(!el) return;
    el.innerHTML='';
    const recent = (db.movements || []).slice(-20).reverse();
    recent.forEach(m=>{
      const d = document.createElement('div');
      d.className='move';
      d.textContent = `${new Date(m.ts).toLocaleString()} — ${m.name || 'Unknown'} — ${m.type} — ${m.qty}`;
      el.appendChild(d);
    })
  }



  function renderStaffTable(){ const tbody = $('#staff-tbody'); tbody.innerHTML=''; if(!db.employees || db.employees.length===0) { tbody.innerHTML='<tr><td colspan="4">No employees yet.</td></tr>'; return };
    db.employees.forEach(emp=>{
      const tr = document.createElement('tr');
      const joined = new Date(emp.joinedDate).toLocaleDateString('en-GB');
      tr.innerHTML = `<td>${emp.name}</td><td>${emp.wage.toFixed(2)} TND</td><td>${joined}</td><td><button class="btn del" data-emp-id="${emp.id}">🗑️</button></td>`;
      tbody.appendChild(tr);
    })
    tbody.querySelectorAll('.btn.del').forEach(btn=>btn.addEventListener('click', ()=>{ if(confirm('Delete employee?')) deleteEmployee(btn.getAttribute('data-emp-id')); }));
  }

  function renderAttendanceTable(){ const tbody = $('#attendance-tbody'); tbody.innerHTML=''; if(!db.employees || db.employees.length===0) { tbody.innerHTML='<tr><td colspan="4">No employees yet.</td></tr>'; return };
    const today = todayISO(); let presentCount = 0; let totalWages = 0;
    db.employees.forEach(emp=>{
      const att = emp.attendance && emp.attendance[today];
      if(att === 'present') presentCount++; if(att === 'present') totalWages += emp.wage;
      const tr = document.createElement('tr');
      const statusTxt = att === 'present' ? 'Present' : (att === 'absent' ? 'Absent' : 'Not Marked');
      tr.innerHTML = `<td>${emp.name}</td><td>${emp.wage.toFixed(2)} TND</td><td class="status-cell">${statusTxt}</td><td class="att-actions"><button class="att-btn present" data-emp-id="${emp.id}" data-status="present">✓ Present</button><button class="att-btn absent" data-emp-id="${emp.id}" data-status="absent">✗ Absent</button></td>`;
      tbody.appendChild(tr);
    })
    $('#present-today').textContent = presentCount + ' / ' + db.employees.length;
    $('#wages-today').textContent = totalWages.toFixed(2) + ' TND';
    tbody.querySelectorAll('.att-btn').forEach(btn=>btn.addEventListener('click', ()=>{ markAttendance(btn.getAttribute('data-emp-id'), btn.getAttribute('data-status')); }));
  }

  // Daily history grouping + summaries
  function renderDaily(dateStr=null){
    const target = dateStr || todayISO();
    const out = $('#daily-groups');
    if(!out) return;
    out.innerHTML='';

    // A) Present Today
    const employees = db.employees || [];
    let presentCount = 0;
    let totalWages = 0;
    employees.forEach(emp=>{
      const att = emp.attendance && emp.attendance[target];
      if(att === 'present'){
        presentCount++;
        totalWages += Number(emp.wage) || 0;
      }
    });

    const presentNames = employees.filter(emp => emp.attendance && emp.attendance[target] === 'present').map(e=>e.name);
    const secPresent = document.createElement('div');
    secPresent.className='card day-card';
    secPresent.innerHTML = `
      <div class="page-head" style="margin-bottom:10px">
        <div>
          <h2 style="margin:0;color:var(--accent);font-size:18px">👤 Present Today (${presentCount} / ${employees.length})</h2>
          <div class="subtitle" style="margin-top:4px">Daily Wages: ${totalWages.toFixed(2)} TND</div>
        </div>
      </div>
    `;


    // Render Present Today like a table (tablo)
    const presentWrap = document.createElement('div');
    presentWrap.className = 'table-wrap';
    presentWrap.style.marginTop='10px';

    if(presentNames.length){
      const presentRows = employees
        .filter(emp => emp.attendance && emp.attendance[target] === 'present')
        .map(emp => {
          const wage = Number(emp.wage) || 0;
          return `<tr><td>${emp.name}</td><td>${wage.toFixed(2)} TND</td><td>Present</td></tr>`;
        }).join('');

      presentWrap.innerHTML = `
        <table class="history-table daily-table">
          <thead>
            <tr>
              <th style="width:220px">Employee</th>
              <th style="width:160px;text-align:right">Daily Wage</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>${presentRows}</tbody>
        </table>
      `;
    } else {
      presentWrap.innerHTML = `<div class="no-data" style="padding:18px 0">No one marked present</div>`;
    }

    secPresent.appendChild(presentWrap);
    out.appendChild(secPresent);


    // B) Product Breakdown (sales of that day)
    const periodSales = (db.sales || []).filter(s => s.date === target);

    // Group sales by category (same categories/order as Daily movements: Coffee/Water/Tea/Soft Drinks/Misc)
    const totalsByCategory = {};
    periodSales.forEach(sale=>{
      (sale.items || []).forEach(line=>{
        const pid = line.productId;
        const qty = Number(line.qty) || 0;
        if(qty<=0) return;

        const prod = (db.products || []).find(p=>p.id===pid);
        const prodName = prod ? prod.name : 'Unknown';
        const price = prod ? Number(prod.price) : 0;
        // Prefer explicit type saved on product; fallback to guessing from name (legacy data)
        const rawType = prod && prod.type ? String(prod.type) : getCategoryForName(prodName);
        const cat = rawType === 'Soft Drink' ? 'Soft Drinks' : rawType;

        if(!totalsByCategory[cat]) totalsByCategory[cat] = { name: cat, qty: 0, revenue: 0 };

        totalsByCategory[cat].qty += qty;
        totalsByCategory[cat].revenue += qty * price;
      });
    });

    const secProducts = document.createElement('div');
    secProducts.className='day-group';
    secProducts.innerHTML = `<h4>🍽️ Product Breakdown (${periodSales.length} sales)</h4>`;

    const categoriesOrder = ['Coffee','Water','Tea','Soft Drinks','Misc'];
    const entries = categoriesOrder.filter(c => totalsByCategory[c]);


    if(entries.length===0){
      secProducts.innerHTML = `<h4>🍽️ Product Breakdown</h4><div class="no-data" style="padding:18px 0">No sales for this day</div>`;
    } else {
      const wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      wrap.style.marginTop='10px';

      // Match Advanced Reports style: table of products (not categories)
      // We compute totals per productId for the selected day, same as renderProductBreakdown().
          const totalsByProduct = {};
          periodSales.forEach(sale=>{
            (sale.items || []).forEach(line=>{
              const pid = line.productId;
              const qty = Number(line.qty) || 0;
              if(qty<=0) return;
        const prod = (db.products || []).find(p=>p.id===pid);
        const name = prod ? prod.name : 'Unknown';
        const price = prod ? Number(prod.price) : 0;
        const pType = prod && prod.type ? String(prod.type) : getCategoryForName(name);

              if(!totalsByProduct[pid]) totalsByProduct[pid] = { name, type: pType, qty: 0, revenue: 0 };
              totalsByProduct[pid].qty += qty;
              totalsByProduct[pid].revenue += qty * price;
            });
          });


      const productEntries = Object.entries(totalsByProduct);

      const rows = productEntries
        .sort((a,b)=>b[1].revenue - a[1].revenue)
        .map(([pid, data])=>{
          // If product was deleted or products[] missing, still show something meaningful
          // Hide rows where productId can't be resolved (prevents showing 'Product p_xxx')
          if(!data.name || data.name === 'Unknown') return '';
          const qty = Number(data.qty);
          const qtyTxt = (qty % 1 === 0) ? String(Math.trunc(qty)) : qty.toFixed(2);
          const typeTxt = data.type || ((prod && prod.type) ? String(prod.type) : getCategoryForName(data.name));

          return `<tr><td>${data.name}</td><td>${typeTxt}</td><td style="text-align:right">${qtyTxt}</td><td style="text-align:right">${data.revenue.toFixed(3)} TND</td></tr>`;

        }).join('');



      wrap.innerHTML = `
        <table class="history-table daily-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Type</th>
              <th style="text-align:right">Qty</th>
              <th style="text-align:right">Revenue</th>

            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;

      secProducts.appendChild(wrap);
    }

    out.appendChild(secProducts);

    // C) (Removed duplicate) Stock Usage Breakdown (summary table)


    // D) Keep the original movements grouped by category (render as professional cards too)
    const groups = {};
    (db.movements || []).forEach(m=>{
      const day = (m.ts || '').split('T')[0];
      if(day !== target) return;
      const cat = (m.category || 'Misc');
      groups[cat] = groups[cat] || [];
      groups[cat].push(m);
    });

    // Attendance Tracking uses .card + table-wrap style. We mirror that look here.
    const order = ['Coffee','Water','Tea','Soft Drinks','Misc'];
    order.forEach(cat=>{
      if(!groups[cat] || groups[cat].length===0) return;

      const card = document.createElement('div');
      card.className = 'card day-card';

      card.innerHTML = `
        <div class="page-head" style="margin-bottom:10px">
          <div>
            <h2 style="margin:0;color:var(--accent);font-size:18px">${cat === 'Misc' ? '📦 Stock Usage Breakdown' : cat}</h2>
            <div class="subtitle" style="margin-top:4px">Movements: ${groups[cat].length}</div>
          </div>
        </div>
        <div class="table-wrap" style="margin-top:0">
          <table class="history-table daily-table">
            <thead>
              <tr>
                <th style="width:170px">Time</th>
                <th>Item</th>
                <th>Type</th>
                <th style="text-align:right;width:110px">Qty</th>
                <th>Unit</th>
                <th style="text-align:right">Price</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>
      `;

      const tbody = card.querySelector('tbody');
      groups[cat]
        .slice()
        .sort((a,b)=> (b.ts||'').localeCompare(a.ts||''))
        .forEach(r=>{
          const tr = document.createElement('tr');

          // Unit + Price resolution must prefer IDs (no item-name matching when itemId exists)
          const invItem = (r && r.itemId) ? (db.inventory || []).find(i => i.id === r.itemId) : undefined;

          const unitTxt = invItem && invItem.unit !== undefined && invItem.unit !== null && String(invItem.unit).trim() !== ''
            ? String(invItem.unit)
            : '-';

          let priceTxt = '-';

          // Prefer reading Price by inventory item -> product record.
          // To satisfy the requirement (no name matching when itemId exists),
          // we only resolve by name when we cannot resolve the inventory item itself.
          if(invItem){
            // If products are linked by a stable identifier, use that here.
            // Current app stores product price in db.products.price and does not store productId in movements.
            // Therefore, we only set price when we can reliably map to a product by name.
            // (If your dataset keeps a 1:1 mapping and names match, this will work.)
            const invName = String(invItem.name || '').trim();
            if(invName){
              const prod = (db.products || []).find(p => String(p.name || '').trim().toLowerCase() === invName.toLowerCase());
              if(prod && prod.price !== undefined) priceTxt = formatCurrency(Number(prod.price));
            }
          } else {
            // Fallback: only when itemId is missing (or inventory is corrupted/unresolvable)
            if(r && !r.itemId){
              const rName = String(r.name || '').trim();
              if(rName){
                const prodByName = (db.products || []).find(p => String(p.name || '').trim().toLowerCase() === rName.toLowerCase());
                if(prodByName && prodByName.price !== undefined) priceTxt = formatCurrency(Number(prodByName.price));
              }
            }
          }

          tr.innerHTML = `
            <td>${new Date(r.ts).toLocaleTimeString()}</td>
            <td>${r.name || 'Unknown'}</td>
            <td>${r.type}</td>
            <td style="text-align:right">${Number(r.qty).toFixed(2)}</td>
            <td>${unitTxt || '-'}</td>
            <td style="text-align:right">${priceTxt}</td>
          `;
          tbody.appendChild(tr);
        });

      out.appendChild(card);
    });

  }


  // Reports & PDF
  function renderReports(period='daily'){
    const today = todayISO(); let startDate = today; let endDate = today; let label = 'Daily Period';
    if(period==='weekly'){ const d = new Date(); const first = new Date(d.setDate(d.getDate()-d.getDay())); startDate = first.toISOString().split('T')[0]; endDate = today; label = 'Weekly'; }
    else if(period==='monthly'){ const d = new Date(); const first = new Date(d.getFullYear(), d.getMonth(), 1); startDate = first.toISOString().split('T')[0]; endDate = today; label = 'Monthly'; }
    else if(period==='yearly'){ startDate = new Date().getFullYear()+'-01-01'; endDate = today; label = 'Yearly'; }
    $('#report-period-label').textContent = label + ' Period';
    // Filter sales by period
    const periodSales = db.sales.filter(s => s.date >= startDate && s.date <= endDate);
    const totalRev = periodSales.reduce((sum, s) => sum + s.amount, 0);

    // "Coffees Sold" should reflect total units sold (sum of sale.items[].qty)
    // rather than number of sale records.
    const totalCount = periodSales.reduce((sum, sale) => {
      return sum + (sale.items || []).reduce((acc, line) => acc + (Number(line.qty) || 0), 0);
    }, 0);
    // Stock movements in period
    const periodMovements = db.movements.filter(m => m.ts.split('T')[0] >= startDate && m.ts.split('T')[0] <= endDate);
    const stockUsed = periodMovements.filter(m => m.type==='Exit').reduce((sum, m) => sum + m.qty, 0);
    const stockCost = periodMovements.filter(m => m.type==='Entry').reduce((sum, m) => { const item = db.inventory.find(i => i.id === m.itemId); return sum + (m.qty * (item ? item.unitCost || 0 : 0)); }, 0);
    // Update stats
    $('#report-revenue').textContent = totalRev.toFixed(3) + ' TND';
    $('#report-count').textContent = totalCount;
    $('#report-stock-used').textContent = stockUsed.toFixed(2) + ' units';
    $('#report-stock-cost').textContent = stockCost.toFixed(3) + ' TND';
    // Render chart
    renderReportChart(period, startDate, endDate);
  // Render breakdowns
    renderProductBreakdown(periodSales);

      // Keep legacy function name referenced by older builds (no-op here)
      // NOTE: This file previously had a broken reference to renderStockUsageBreakdown()
      // which prevented the theme toggle listener from being registered.
  }






  function renderReportChart(period, startDate, endDate){
    const ctx = document.getElementById('reportChart');
    if(!ctx) return;
    if(window.reportChartInstance){ window.reportChartInstance.destroy(); }
    // Generate dates array based on period
    let dates = []; 
    if(period==='daily'){ dates.push(startDate); }
    else { 
      const start = new Date(startDate); const end = new Date(endDate);
      const dCopy = new Date(start);
      while(dCopy.toISOString().split('T')[0] <= end.toISOString().split('T')[0]) {
        dates.push(dCopy.toISOString().split('T')[0]);
        dCopy.setDate(dCopy.getDate() + 1);
      }
    }
    // Aggregate sales by date
    const data = dates.map(date => {
      const daySum = db.sales.filter(s => s.date === date).reduce((sum, s) => sum + s.amount, 0);
      return daySum;
    });
    const chartCanvas = ctx.getContext('2d');
    const accent = getThemeColor('--accent', '#f6a623');
    const gridColor = getThemeColor('--border', 'rgba(255,255,255,0.12)');
    const tickColor = getThemeColor('--text-secondary', '#9aa0a6');
    window.reportChartInstance = new Chart(chartCanvas, {
      type: 'line',
      data: { labels: dates.map(d => new Date(d).toLocaleDateString('en-GB')), datasets: [{ label: 'Revenue', data, borderColor: accent, backgroundColor: accent + '22', tension: 0.4, fill: true }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { color: tickColor }, grid: { color: gridColor } }, x: { ticks: { color: tickColor }, grid: { color: gridColor } } } }
    });
  }

  function renderProductBreakdown(sales){
    const tbody = $('#product-breakdown-tbody');
    if(!tbody) return;

    if(!sales || sales.length===0){
      tbody.innerHTML='<tr><td colspan="3" class="no-data">No sales data</td></tr>';
      return;
    }


    // sales records store items: [{productId, qty}]
    const totalsByProduct = {};
    sales.forEach(sale=>{
      (sale.items || []).forEach(line=>{
        const pid = line.productId;
        const qty = Number(line.qty) || 0;
        if(qty<=0) return;

        // IMPORTANT: skip legacy/corrupted sale lines where productId doesn't exist
        const prod = db.products.find(p=>p.id===pid);
        if(!prod) return;

        const name = prod.name;
        const price = Number(prod.price) || 0;

        if(!totalsByProduct[pid]) totalsByProduct[pid] = { name, qty: 0, revenue: 0 };
        totalsByProduct[pid].qty += qty;
        totalsByProduct[pid].revenue += qty * price;
      });
    });


    const entries = Object.entries(totalsByProduct);
    if(entries.length===0){
      tbody.innerHTML='<tr><td colspan="3" class="no-data">No sales data</td></tr>';
      return;
    }

    tbody.innerHTML='';
    entries
      .sort((a,b)=>b[1].revenue - a[1].revenue)
      .forEach(([pid, data])=>{
        const tr = document.createElement('tr');
        tr.innerHTML = `<td>${data.name}</td><td>${data.qty.toFixed(2)}</td><td>${data.revenue.toFixed(3)} TND</td>`;
        tbody.appendChild(tr);
      });
  }


  // (Removed Stock Usage Breakdown card from daily history)
  // function renderStockUsageBreakdown(movements){ ... }


  // Legacy screenshot-based PDF export removed. The professional table-based exports are defined below.

  // Navigation
  function showPage(id){
    // hide all pages first (must include loyalty)
    document.querySelectorAll('.page').forEach(p=> p.hidden = true);
    const target = document.getElementById(id);
    if(target) target.hidden = false;
    setActiveNav(id);
    location.hash = '#'+id;
  }
  function setActiveNav(id){ document.querySelectorAll('.side-nav .nav-link').forEach(a=>{ a.classList.toggle('active', a.getAttribute('href') === '#'+id) }) }

  // Bind events
  function bind(){
    try{
      document.querySelectorAll('.side-nav .nav-link').forEach(a=> a.addEventListener('click', e=>{

        e.preventDefault();
        const id = a.getAttribute('href').slice(1);
        showPage(id);
        if(id==='inventory') renderInventory();
        if(id==='dashboard') renderDashboard();
        if(id==='reports') renderReports('daily');
      }));
    }catch(err){
      console.error('nav bind failed', err);
    }
    // NOTE: The add-item form in index.html is the modal form (#add-item-modal-form)
    // Keep this binding safe so missing elements never break startup.
    const addForm = $('#add-item-modal-form');
    if(addForm){
      // handled later too, but we keep this safe binding for compatibility
      addForm.addEventListener('submit', e=>{ e.preventDefault(); });
    }
    const addTop = $('#add-item-top');
    const addModal = $('#add-item-modal');
    const addModalForm = $('#add-item-modal-form');
    const addModalClose = $('#add-item-modal-close');
    const addCancel = $('#add-item-cancel');

    function openAddItemModal(){
      if(!addModal) return;
      addModal.classList.add('open');
      addModal.setAttribute('aria-hidden','false');
      const n = $('#add-item-name'); const u = $('#add-item-unit');
      const q = $('#add-item-qty'); const m = $('#add-item-min');
      if(n) n.value = '';
      if(u) u.value = '';
      if(q) q.value = '0';
      if(m) m.value = '1';
      setTimeout(()=>{ n && n.focus && n.focus(); },0);
    }

    function closeAddItemModal(){
      if(!addModal) return;
      addModal.classList.remove('open');
      addModal.setAttribute('aria-hidden','true');
    }

    if(addTop) addTop.addEventListener('click', openAddItemModal);
    if(addModalClose) addModalClose.addEventListener('click', closeAddItemModal);
    if(addCancel) addCancel.addEventListener('click', closeAddItemModal);
    if(addModal){
      addModal.addEventListener('click', (e)=>{ if(e.target===addModal) closeAddItemModal(); });
    }

    window.addEventListener('keydown', (e)=>{
      if(e.key==='Escape' && addModal && addModal.classList.contains('open')) closeAddItemModal();
    });

    // Update Stock modal events
    const updateModal = $('#update-stock-modal');

    // Stock finance single-field UI toggle based on Entry/Exit
    const actionSelectEl = $('#update-stock-action');
    if(actionSelectEl){
      const financeLabel = $('#update-stock-finance-label');
      const financeAmountEl = $('#update-stock-finance-amount');
      const syncFinanceField = ()=>{
        const action = actionSelectEl.value;
        if(financeLabel){
          financeLabel.textContent = (action === 'Entry') ? 'Purchase Amount (TND)' : 'Selling Amount (TND)';
        }
        if(financeAmountEl && !financeAmountEl.value) financeAmountEl.value = '0';
      };
      actionSelectEl.addEventListener('change', syncFinanceField);
      // initialize on load
      syncFinanceField();
    }


    // Inventory Edit modal events
    const editModal = $('#edit-inventory-modal');
    const editModalClose = $('#edit-inventory-modal-close');
    const editCancel = $('#edit-inventory-cancel');
    const editForm = $('#edit-inventory-form');

    // Close Edit modal
    function closeEditInventoryModal(){
      const modal = $('#edit-inventory-modal');
      if(!modal) return;
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden','true');

      // allow reopening without stale double-submit lock
      if(editForm && editForm.dataset) editForm.dataset.submitting = 'false';
    }

    // Close Edit modal (single source of truth for this binding scope)
    if(editModal && editModalClose) editModalClose.addEventListener('click', closeEditInventoryModal);
    if(editModal && editCancel) editCancel.addEventListener('click', closeEditInventoryModal);
    if(editModal){
      editModal.addEventListener('click', (e)=>{ if(e.target===editModal) closeEditInventoryModal(); });
    }

    window.addEventListener('keydown', (e)=>{
      if(e.key==='Escape' && editModal && editModal.classList.contains('open')) closeEditInventoryModal();
    });

    // Prevent duplicate submissions.
    if(editForm){
      editForm.addEventListener('submit', (e)=>{
        e.preventDefault();
        const formEl = editForm;
        if(formEl.dataset.submitting === 'true') return;
        formEl.dataset.submitting = 'true';

        try{
          const itemId = $('#edit-inventory-item-id') ? $('#edit-inventory-item-id').value : '';
          if(!itemId) return;

          const name = ($('#edit-inventory-name') && $('#edit-inventory-name').value) ? $('#edit-inventory-name').value.trim() : '';
          const type = ($('#edit-inventory-type') && $('#edit-inventory-type').value) ? $('#edit-inventory-type').value : 'Misc';
          const unit = ($('#edit-inventory-unit') && $('#edit-inventory-unit').value) ? $('#edit-inventory-unit').value.trim() : '';
          const qty = Number($('#edit-inventory-qty') ? $('#edit-inventory-qty').value : 0);
          const minStock = Number($('#edit-inventory-min') ? $('#edit-inventory-min').value : 0);
          const price = Number($('#edit-inventory-price') ? $('#edit-inventory-price').value : 0);

          if(!name) return;
          if(Number.isNaN(qty) || Number.isNaN(minStock)) return;

          // Sync inventory item
          const item = db.inventory.find(i=>i.id===itemId);
          if(!item) return;

          item.name = name;
          item.unit = unit;
          item.qty = qty;
          item.minStock = minStock;
          item.category = type;

          // NOTE: inventory price is not currently used by stock/sales calculations.
          // Keep it unchanged to avoid altering behavior.

          saveDB(db);

          // IMPORTANT: Inventory editing must NOT affect sales/revenue.
          // Only refresh inventory UI.
          renderInventory();
          renderInventoryHistory();
          renderRecentMovements();

          closeEditInventoryModal();
        } finally {
          editForm.dataset.submitting = 'false';
        }

      });
    }

    // Update Stock modal events
    // (updateModal declared above)

    const updateModalClose = $('#update-stock-modal-close');
    const updateCancel = $('#update-stock-cancel');
    const updateForm = $('#update-stock-form');



    if(updateModal && updateModalClose) updateModalClose.addEventListener('click', closeStockUpdateModal);
    if(updateModal && updateCancel) updateCancel.addEventListener('click', closeStockUpdateModal);
    if(updateModal){
      updateModal.addEventListener('click', (e)=>{ if(e.target===updateModal) closeStockUpdateModal(); });
    }
    window.addEventListener('keydown', (e)=>{
      if(e.key==='Escape' && updateModal && updateModal.classList.contains('open')) closeStockUpdateModal();
    });

    if(updateForm){
      updateForm.addEventListener('submit', (e)=>{
        e.preventDefault();
        const itemId = $('#update-stock-item-id') ? $('#update-stock-item-id').value : '';
        const action = $('#update-stock-action') ? $('#update-stock-action').value : 'Entry';
        const qty = Number($('#update-stock-qty') ? $('#update-stock-qty').value : 0);
        if(!itemId) return;
        if(Number.isNaN(qty) || qty<=0) return;

        const delta = action==='Exit' ? -Math.abs(qty) : Math.abs(qty);
        const financeAmountEl = $('#update-stock-finance-amount');
        const financeAmount = financeAmountEl ? Number(financeAmountEl.value) : NaN;

        setTimeout(()=>{
          if(action==='Entry'){
            changeStock(itemId, delta, action, { purchaseAmount: Number.isNaN(financeAmount) ? undefined : financeAmount });
          } else {
            changeStock(itemId, delta, action, { sellingAmount: Number.isNaN(financeAmount) ? undefined : financeAmount });
          }

          closeStockUpdateModal();
        },150);


      });
    }

    if(addModalForm){
      addModalForm.addEventListener('submit', (e)=>{
        e.preventDefault();
        const name = ($('#add-item-name') && $('#add-item-name').value) ? $('#add-item-name').value.trim() : '';
        const unit = ($('#add-item-unit') && $('#add-item-unit').value) ? $('#add-item-unit').value.trim() : '';
        const qty = Number(($('#add-item-qty') && $('#add-item-qty').value) ? $('#add-item-qty').value : 0);
        const min = Number(($('#add-item-min') && $('#add-item-min').value) ? $('#add-item-min').value : 1);
        if(!name) return;
        if(Number.isNaN(qty) || Number.isNaN(min)) return;

        setTimeout(()=>{
          addItem(name, qty, min, unit, 0, 0);


          closeAddItemModal();
        },150);

      });
    }


    // Product image upload
    const prodImgBtn = $('#prod-image-btn'); if(prodImgBtn) prodImgBtn.addEventListener('click', ()=>{ $('#prod-image-input').click() });
    const prodImgInput = $('#prod-image-input'); if(prodImgInput) prodImgInput.addEventListener('change', (e)=>{ const file = e.target.files[0]; if(!file) return; const reader = new FileReader(); reader.onload = (evt)=>{ const preview = $('#prod-image-preview'); preview.innerHTML = '<div class="img-preview"><img src="'+evt.target.result+'"/><button class="btn small" id="remove-img">✕</button></div>'; preview.setAttribute('data-image', evt.target.result); const removeBtn = $('#remove-img'); if(removeBtn) removeBtn.addEventListener('click', ()=>{ preview.innerHTML=''; preview.removeAttribute('data-image'); prodImgInput.value=''; }); }; reader.readAsDataURL(file); });
    const addProductBtn = $('#add-product'); if(addProductBtn) addProductBtn.addEventListener('click', ()=>{
      const name = $('#prod-name').value.trim();
      const price = ($('#prod-price').value||'0.000');
      const type = ($('#prod-type') ? $('#prod-type').value : (name ? getCategoryForName(name) : 'Misc'));
      const imgPreview = $('#prod-image-preview');
      const image = imgPreview.getAttribute('data-image') || '';
      if(!name) return alert('Enter product name');
      addProduct(name, price, image, type);
    });

    
    // Sales: complete sale (creates Exit stock movements + a sale record)
    const completeBtn = $('#complete-sale');
    if(completeBtn) completeBtn.addEventListener('click', ()=>{
      if(cart.items.length===0) return;
      // Basic stock check (allow negative only if inventory exists?)
      const notes = ($('#sale-notes') && $('#sale-notes').value) ? $('#sale-notes').value.trim() : '';
      const saleAmount = getCartTotal();
      const saleRecord = { id: uid('s'), date: todayISO(), amount: saleAmount, notes, items: cart.items.map(l=>({productId:l.productId, qty:l.qty})) };
      db.sales.push(saleRecord);
      // Deduct inventory per cart line (Exit)
      cart.items.forEach(line=>{
        const prod = db.products.find(p=>p.id===line.productId);
        // Map product -> inventory item by name (fallback: same name)
        // If inventory doesn't have the item, we just skip stock deduction.
        const invItem = db.inventory.find(i=> (i.name || '').toLowerCase() === (prod?.name || '').toLowerCase());
        if(invItem){
          changeStock(invItem.id, -Math.abs(line.qty), 'Exit');
        }
      });
      // Reset cart and UI
      cart = { items: [] };
      if($('#sale-notes')) $('#sale-notes').value='';
      renderCart();
      // Refresh pages
      renderInventory();
      renderDashboard();
      renderRecentMovements();
      renderReports('daily');
    });

    const regEmpBtn = $('#register-emp'); if(regEmpBtn) regEmpBtn.addEventListener('click', ()=>{ const name = $('#emp-name').value.trim(); const wage = Number($('#emp-wage').value||0); if(!name) return alert('Enter employee name'); addEmployee(name, wage); $('#emp-name').value=''; $('#emp-wage').value='0.00'; });
      const empDate = $('#emp-date'); if(empDate) empDate.textContent = new Date().toLocaleDateString('en-GB');
      // Keep inventory complete-history date input as-is (user-selected)
      // const completeHistoryDate = $('#inventory-history-date'); if(completeHistoryDate) completeHistoryDate.value = todayISO();


    // Tab switching (generic).
    // IMPORTANT: This must NOT control Loyalty panels.
    // Exclude Loyalty tabs explicitly so they never interfere with Loyalty visibility logic.
    document.querySelectorAll('.tabs-nav .tab').forEach(tab=>tab.addEventListener('click', ()=>{
      // Exclude Loyalty tabs entirely from the generic tab system.
      // Both #loyalty and #loyalty-page must be ignored so only index.html controls Loyalty panel visibility.
      if(tab.closest('#loyalty') || tab.closest('#loyalty-page')) return;
      if(tab.classList.contains('loyalty-tab')) return;


      const parent = tab.closest('section') || document;
      const groupTabs = parent.querySelectorAll('.tabs-nav .tab');

      const tabName = tab.getAttribute('data-tab');
      if(!tabName){
        console.warn('[tabs] missing data-tab on clicked tab', tab);
        return;
      }

      // Hide ALL known tab panels first.
      const groupContents = parent.querySelectorAll('.tab-content');
      groupContents.forEach(c=>{
        c.classList.remove('active');
        if('hidden' in c) c.hidden = true;
      });

      groupTabs.forEach(t=>t.classList.remove('active'));
      tab.classList.add('active');

      // Resolve the target panel by ID.
      const tabByIdCandidates = [
        parent.querySelector('#inventory-tab-' + tabName),
        parent.querySelector('#tab-' + tabName),
        parent.querySelector('#' + tabName), // exact match (required)
      ];
      const tabContent = tabByIdCandidates.find(Boolean);

      if(!tabContent){
        console.warn(`[tabs] No panel found for data-tab="${tabName}".`);
        return;
      }

      tabContent.classList.add('active');
      if('hidden' in tabContent) tabContent.hidden = false;
    }));


    $('#daily-date').addEventListener('change', e=> renderDaily(e.target.value));

    // Dashboard CTA buttons (UI-only navigation)
    $('#hero-new-sale')?.addEventListener('click', ()=> showPage('sales'));
    $('#hero-view-history')?.addEventListener('click', ()=> showPage('daily'));
    document.querySelectorAll('.quick-actions .action-btn, .quick-actions .primary.action-btn').forEach(btn=>{
      btn.addEventListener('click', ()=>{
        const id = btn.getAttribute('data-go');
        if(!id) return;
        const target = (id === 'sales') ? 'sales' : (id === 'employees' ? 'employees' : id);
        showPage(target);
        if(target==='inventory') renderInventory();
        if(target==='dashboard') renderDashboard();
        if(target==='reports') renderReports('daily');
      });
    });


    const expDaily = $('#export-daily-pdf'); if(expDaily) expDaily.addEventListener('click', ()=> exportDailyBusinessReportPDF());

    const expReports = $('#export-reports-pdf');
    if(expReports) expReports.addEventListener('click', ()=> exportReportsPDF());

    $('#inventory-history-date')?.addEventListener('change', e=>{ renderInventoryHistory(); });
    $('#report-period').addEventListener('change', e => renderReports(e.target.value));

    const invDate = $('#inventory-history-date');
    if(invDate){
      invDate.addEventListener('change', ()=>{ renderInventoryHistory(); });
    }


    $('#clear-data').addEventListener('click', ()=>{ if(confirm('Clear all local data?')){ localStorage.removeItem(DB_KEY); db = loadDB(); renderAll(); } });
    const themeToggle = $('#theme-toggle');
    if(themeToggle) themeToggle.addEventListener('click', toggleTheme);
    window.addEventListener('hashchange', ()=>{ const target = location.hash ? location.hash.slice(1) : 'dashboard'; showPage(target); renderAll(); });
  }

  function renderAll(){
    renderInventory();
    renderInventoryHistory();
    renderDashboard();
    renderRecentMovements();
    renderDaily();
    renderStaffTable();
    renderAttendanceTable();
    renderProductsTable();
    renderSalesProducts();
    renderCart();
    renderReports('daily');
  }


  // seed some demo categories and data if empty
  if(db.inventory.length===0){ addItem('Coffee', 50, 10); addItem('Water', 80, 20); addItem('Tea', 30, 5); }
  if(db.sales.length===0){
    // IMPORTANT: sales records must include items[] (used by Daily History + Reports Product Breakdown)
    db.sales.push({
      id:uid('s'),
      date: todayISO(),
      amount: 0,
      notes: '',
      items: []
    });
    saveDB(db)
  }

  if(!db.employees || db.employees.length===0){ addEmployee('adam', 30); addEmployee('saif', 25); }
  if(!db.products || db.products.length===0){ db.products=[]; saveDB(db); }



  window.addEventListener('load', ()=>{
    applyTheme(getStoredTheme());
    bind();

    const target = location.hash ? location.hash.slice(1) : 'dashboard';
    showPage(target);
    // Keep date pickers updated to today every load + auto-refresh on midnight
    const dailyDate = $('#daily-date'); if(dailyDate) dailyDate.value = todayISO();
      // Keep inventory complete-history date input as-is (user-selected)
      // const invDate = $('#inventory-history-date'); if(invDate) invDate.value = todayISO();


    renderAll(); });


})();
