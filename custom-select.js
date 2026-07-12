(function(){
  function accent(){ return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f6a623'; }
  function panel(){ return getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() || '#0f1315'; }

  function replaceSelect(select){
    if(!select || select.dataset.csEnabled==='true') return;
    select.dataset.csEnabled='true';

    const wrapper = document.createElement('div');
    wrapper.className = 'cs-wrapper';

    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'cs-label';
    label.setAttribute('aria-haspopup','listbox');
    label.setAttribute('aria-expanded','false');
    label.innerHTML = `<span class="cs-value"></span><span class="cs-chevron">▾</span>`;

    const list = document.createElement('div');
    list.className = 'cs-list';
    list.setAttribute('role','listbox');

    const options = Array.from(select.options);
    const renderValue = ()=>{
      const opt = options.find(o=>o.value===select.value) || options[0];
      const v = opt ? opt.textContent : '';
      label.querySelector('.cs-value').textContent = v;
    };

    options.forEach((opt, idx)=>{
      const item = document.createElement('div');
      item.className = 'cs-item';
      item.setAttribute('role','option');
      item.dataset.value = opt.value;
      item.dataset.index = String(idx);
      item.textContent = opt.textContent;
      item.tabIndex = -1;
      if(opt.selected) item.classList.add('active');

      item.addEventListener('click', ()=>{
        select.value = opt.value;
        select.dispatchEvent(new Event('change', { bubbles:true }));
        renderValue();
        list.querySelectorAll('.cs-item').forEach(x=>x.classList.remove('active'));
        item.classList.add('active');
        close();
      });

      list.appendChild(item);
    });

    function open(){
      list.classList.add('open');
      label.setAttribute('aria-expanded','true');
      wrapper.classList.add('open');
      // sync active
      list.querySelectorAll('.cs-item').forEach(x=>{
        x.classList.toggle('active', x.dataset.value===select.value);
      });
    }
    function close(){
      list.classList.remove('open');
      label.setAttribute('aria-expanded','false');
      wrapper.classList.remove('open');
    }

    function toggle(){
      if(list.classList.contains('open')) close();
      else open();
    }

    label.addEventListener('click', (e)=>{ e.preventDefault(); toggle(); });

    // keyboard support
    label.addEventListener('keydown', (e)=>{
      const items = Array.from(list.querySelectorAll('.cs-item'));
      const activeIdx = Math.max(0, items.findIndex(x=>x.dataset.value===select.value));
      if(e.key==='Enter' || e.key===' '){ e.preventDefault(); toggle(); return; }
      if(!list.classList.contains('open') && (e.key==='ArrowDown' || e.key==='ArrowUp')){ e.preventDefault(); open(); return; }
      if(list.classList.contains('open')){
        if(e.key==='Escape'){ e.preventDefault(); close(); return; }
        if(e.key==='ArrowDown'){ e.preventDefault(); const next = items[Math.min(items.length-1, activeIdx+1)]; next && next.click(); return; }
        if(e.key==='ArrowUp'){ e.preventDefault(); const prev = items[Math.max(0, activeIdx-1)]; prev && prev.click(); return; }
      }
    });

    document.addEventListener('click', (e)=>{
      if(!wrapper.contains(e.target)) close();
    });

    // hide native select but keep it for form + existing JS
    select.style.display='none';

    wrapper.appendChild(label);
    wrapper.appendChild(list);
    select.parentNode.insertBefore(wrapper, select.nextSibling);

    renderValue();
  }

  function init(){
    document.querySelectorAll('select').forEach(replaceSelect);
  }

  // Re-init on navigation/hash changes too (SPA pages might be re-rendered)
  function rerun(){ init(); }
  document.addEventListener('DOMContentLoaded', ()=>{ rerun(); });
  window.addEventListener('hashchange', ()=>{ setTimeout(rerun, 0); });

})();


