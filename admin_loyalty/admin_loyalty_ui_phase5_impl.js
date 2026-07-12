// Admin Loyalty UI Phase 5 implementation

import {
  loadEventLog,
  loadNotifications,
  loadDB,
  getCustomers,
  getCustomerById,
  getRewardTarget
} from './admin_loyalty_store.js';

function $(id){ return document.getElementById(id); }

function parseISODateTime(ts){
  try{ return ts ? new Date(ts) : null; } catch { return null; }
}

function formatDateTime(ts){
  const d = parseISODateTime(ts);
  return d ? d.toLocaleString() : '-';
}

function getCustomerDisplayName(customer){
  const f = customer?.firstName || '';
  const l = customer?.lastName || '';
  return (f + ' ' + l).trim() || '—';
}

function computeStats(db, events){
  const customers = db.customers || [];
  const totalMembers = customers.length;
  const activeMembers = customers.filter(c => String(c.accountStatus||'').toLowerCase()==='active').length;
  const totalCoffeesCollected = customers.reduce((sum,c)=> sum + (Number(c.coffeeCount ?? 0) || 0), 0);
  const freeRedeemed = (events || []).filter(e=> e.type === 'FREE_COFFEE_REDEEMED').length;
  const today = new Date().toISOString().slice(0,10);
  const todayQrScans = (events || []).filter(e=> e.type === 'QR_SCAN' && String(e.ts||'').slice(0,10)===today).length;

  const addedCounts = {};
  (events||[]).forEach(e=>{
    if(e.type !== 'COFFEE_ADDED') return;
    const cid = String(e.customerId ?? '');
    if(!cid) return;
    addedCounts[cid] = (addedCounts[cid] || 0) + 1;
  });

  const topCustomerId = Object.entries(addedCounts).sort((a,b)=>b[1]-a[1])[0]?.[0] || null;
  const topCustomer = topCustomerId ? customers.find(c=>String(c.customerId)===String(topCustomerId)) : null;

  return {
    totalMembers,
    totalCoffeesCollected,
    freeRedeemed,
    todayQrScans,
    activeMembers,
    topCustomerName: topCustomer ? getCustomerDisplayName(topCustomer) : '—'
  };
}

export function renderAdminLoyaltyPhase5(){
  const root = document.getElementById('loyalty');
  if(!root) return;

  const statsWrap = $('loyalty-statistics');
  const historyTbody = $('loyalty-history-tbody');
  const historySearch = $('loyalty-history-search');
  const historyCustomerFilter = $('loyalty-history-customer-filter');
  const historyDateFilter = $('loyalty-history-date');
  const historySort = $('loyalty-history-sort');

  const notiRoot = $('loyalty-notifications');

  const exportPdfBtn = $('loyalty-export-pdf');
  const exportExcelBtn = $('loyalty-export-excel');
  const printBtn = $('loyalty-print');

  const db = loadDB();
  const events = loadEventLog();
  const notifications = loadNotifications();

  // Stats
  if(statsWrap){
    const s = computeStats(db, events);
    statsWrap.innerHTML = '';
    const mk = (icon, title, val) => {
      const el = document.createElement('div');
      el.className='card';
      el.style.minWidth='0';
      el.innerHTML = `<div class="muted" style="font-weight:900">${icon} ${title}</div><div class="stat-value" style="margin-top:8px">${val}</div>`;
      return el;
    };
    statsWrap.appendChild(mk('👥','Total Members',s.totalMembers));
    statsWrap.appendChild(mk('☕','Total Coffees Collected',s.totalCoffeesCollected));
    statsWrap.appendChild(mk('🎁','Free Coffees Redeemed',s.freeRedeemed));
    statsWrap.appendChild(mk('📷',"Today's QR Scans",s.todayQrScans));
    statsWrap.appendChild(mk('⭐','Active Members',s.activeMembers));
    statsWrap.appendChild(mk('🏆','Top Customer',s.topCustomerName));
  }

  // Notifications newest first
  if(notiRoot){
    const items = (notifications||[]).slice().sort((a,b)=>String(b.ts||'').localeCompare(String(a.ts||'')));
    notiRoot.innerHTML='';
    if(items.length===0){
      notiRoot.innerHTML = '<div class="no-data" style="padding:18px">No notifications yet</div>';
    } else {
      items.slice(0,20).forEach(n=>{
        const row = document.createElement('div');
        row.className='move';
        row.style.border='1px solid var(--border-soft)';
        row.style.borderRadius='12px';
        row.style.padding='10px 12px';
        row.style.marginBottom='10px';
        row.innerHTML = `<div style="font-weight:900">${n.message || n.kind || ''}</div><div class="subtitle" style="margin-top:4px">${formatDateTime(n.ts)}</div>`;
        notiRoot.appendChild(row);
      })
    }
  }

  // History filters
  const state = {
    search: historySearch?.value || '',
    customerFilter: historyCustomerFilter?.value || 'all',
    date: historyDateFilter?.value || '',
    sort: historySort?.value || 'newest'
  };

  const customers = db.customers || [];
  if(historyCustomerFilter){
    historyCustomerFilter.innerHTML = '';
    const allOpt = document.createElement('option');
    allOpt.value='all';
    allOpt.textContent='All customers';
    historyCustomerFilter.appendChild(allOpt);

    const cur = state.customerFilter;
    customers.forEach(c=>{
      const opt = document.createElement('option');
      opt.value = c.customerId;
      opt.textContent = getCustomerDisplayName(c) + ' ('+c.customerId+')';
      if(String(c.customerId)===String(cur)) opt.selected = true;
      historyCustomerFilter.appendChild(opt);
    });
  }

  const filterAndSort = () => {
    let list = (events||[]).slice();

    if(state.date){
      list = list.filter(e => String(e.ts||'').slice(0,10) === state.date);
    }

    if(state.customerFilter && state.customerFilter !== 'all'){
      list = list.filter(e => String(e.customerId||'') === String(state.customerFilter));
    }

    const q = String(state.search||'').trim().toLowerCase();
    if(q){
      list = list.filter(e => {
        const customer = getCustomerById(e.customerId, db.customers);
        const name = getCustomerDisplayName(customer);
        const cid = String(e.customerId||'');
        return String(e.type||'').toLowerCase().includes(q) || cid.includes(q) || name.toLowerCase().includes(q);
      });
    }

    if(state.sort === 'oldest'){
      list.sort((a,b)=>String(a.ts||'').localeCompare(String(b.ts||'')));
    } else {
      list.sort((a,b)=>String(b.ts||'').localeCompare(String(a.ts||'')));
    }

    return list;
  };

  const renderRows = () => {
    if(!historyTbody) return;
    const list = filterAndSort();
    historyTbody.innerHTML='';

    if(list.length===0){
      historyTbody.innerHTML = `<tr><td colspan="7" class="no-data" style="padding:18px">No loyalty history</td></tr>`;
      return;
    }

    list.forEach(e=>{
      const customer = getCustomerById(e.customerId, db.customers);
      const name = getCustomerDisplayName(customer);
      const before = e.payload?.progressBefore ?? '';
      const after = e.payload?.progressAfter ?? '';
      const target = e.payload?.rewardTarget ?? getRewardTarget(customer);

      const action = (()=>{
        switch(e.type){
          case 'QR_SCAN': return 'QR Scan';
          case 'COFFEE_ADDED': return 'Coffee Added';
          case 'FREE_COFFEE_REDEEMED': return 'Free Coffee Redeemed';
          case 'PROGRESS_RESET': return 'Progress Reset';
          case 'REWARD_TARGET_REACHED': return 'Customer Reached Target';
          default: return e.type || '';
        }
      })();

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${formatDateTime(e.ts)}</td>
        <td>${name}</td>
        <td>${e.customerId || ''}</td>
        <td>${action}</td>
        <td>${before === '' ? '-' : `${before} / ${target}`}</td>
        <td>${after === '' ? '-' : `${after} / ${target}`}</td>
        <td>${e.cashier || '-'}</td>
      `;
      historyTbody.appendChild(tr);
    });
  };

  // Initial render
  renderRows();

  // Bind events
  historySearch?.addEventListener('input', ()=>{ state.search = historySearch.value; renderRows(); });
  historyCustomerFilter?.addEventListener('change', ()=>{ state.customerFilter = historyCustomerFilter.value; renderRows(); });
  historyDateFilter?.addEventListener('change', ()=>{ state.date = historyDateFilter.value; renderRows(); });
  historySort?.addEventListener('change', ()=>{ state.sort = historySort.value; renderRows(); });

  // Export
  const filtered = () => filterAndSort();

  if(exportExcelBtn){
    exportExcelBtn.onclick = () => {
      const list = filtered();
      const header = ['Date & Time','Customer Name','Customer ID','Action','Progress Before','Progress After','Cashier/Admin'];
      const rows = list.map(e=>{
        const customer = getCustomerById(e.customerId, db.customers);
        const target = e.payload?.rewardTarget ?? getRewardTarget(customer);
        const before = e.payload?.progressBefore;
        const after = e.payload?.progressAfter;
        const action = e.type;
        return [
          formatDateTime(e.ts),
          getCustomerDisplayName(customer),
          e.customerId || '',
          action,
          before == null ? '' : `${before} / ${target}`,
          after == null ? '' : `${after} / ${target}`,
          e.cashier || ''
        ];
      });

      const csv = [header, ...rows].map(r => r.map(c => '"' + String(c).replace(/"/g,'""') + '"').join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'loyalty_history.csv';
      a.click();
      URL.revokeObjectURL(url);
    };
  }

  if(printBtn){
    printBtn.onclick = () => {
      const printEl = $('loyalty-history-print');
      if(!printEl){ window.print(); return; }
      const w = window.open('', '_blank');
      w.document.write('<html><head><title>Loyalty History</title></head><body>');
      w.document.write(printEl.outerHTML);
      w.document.write('</body></html>');
      w.document.close();
      w.focus();
      w.print();
    };
  }

  if(exportPdfBtn){
    exportPdfBtn.onclick = () => {
      if(!window.jspdf?.jsPDF){ alert('jsPDF not available'); return; }
      const list = filtered();
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: 'landscape' });
      doc.text('Loyalty History', 10, 10);

      const rows = list.map(e=>{
        const customer = getCustomerById(e.customerId, db.customers);
        const target = e.payload?.rewardTarget ?? getRewardTarget(customer);
        const before = e.payload?.progressBefore ?? '';
        const after = e.payload?.progressAfter ?? '';
        const action = (()=>{
          switch(e.type){
            case 'QR_SCAN': return 'QR Scan';
            case 'COFFEE_ADDED': return 'Coffee Added';
            case 'FREE_COFFEE_REDEEMED': return 'Free Coffee Redeemed';
            case 'PROGRESS_RESET': return 'Progress Reset';
            default: return e.type || '';
          }
        })();
        return [
          formatDateTime(e.ts),
          getCustomerDisplayName(customer),
          e.customerId || '',
          action,
          before === '' ? '' : `${before} / ${target}`,
          after === '' ? '' : `${after} / ${target}`,
          e.cashier || '-'
        ];
      });

      doc.autoTable({
        head: [['Date & Time','Customer Name','Customer ID','Action','Progress Before','Progress After','Cashier/Admin']],
        body: rows,
        startY: 16,
        theme: 'grid',
        styles: { fontSize: 8 }
      });

      doc.save('loyalty_history.pdf');
    };
  }
}

