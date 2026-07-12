// Mobile navigation drawer controller (UI-only)

(function(){
  function $(sel){ return document.querySelector(sel); }

  function setDrawerOpen(open){
    const overlay = $('.mobile-drawer-overlay');
    const drawer = $('.mobile-drawer');
    const btn = $('.mobile-menu-btn');
    if(!overlay || !drawer) return;

    if(open){
      overlay.classList.add('open');
      drawer.classList.add('open');
      document.body.style.overflow = 'hidden';
      btn?.setAttribute('aria-expanded','true');
    } else {
      overlay.classList.remove('open');
      drawer.classList.remove('open');
      document.body.style.overflow = '';
      btn?.setAttribute('aria-expanded','false');
    }
  }

  function ensureInit(){
    const root = document.getElementById('app-mobile-nav');
    if(root) return; // already initialized

    // Build elements once (no markup duplication)
    const overlay = document.createElement('div');
    overlay.className = 'mobile-drawer-overlay';
    overlay.setAttribute('aria-hidden','true');

    const drawer = document.createElement('aside');
    drawer.className = 'mobile-drawer';
    drawer.setAttribute('aria-label','Mobile navigation drawer');

    const sidebar = document.querySelector('.sidebar');
    if(!sidebar) return;

    // Clone nav links (keep IDs/classes for existing routing)
    const nav = sidebar.querySelector('.side-nav');
    const foot = sidebar.querySelector('.sidebar-foot');

    if(nav){
      drawer.appendChild(nav.cloneNode(true));
    }
    if(foot){
      const footWrap = document.createElement('div');
      footWrap.className = foot.className;
      footWrap.textContent = foot.textContent;
      drawer.appendChild(footWrap);
    }

    // Hamburger button
    const headerBar = document.querySelector('.header-bar');
    const btn = document.createElement('button');
    btn.className = 'mobile-menu-btn';
    btn.type = 'button';
    btn.setAttribute('aria-label','Open navigation menu');
    btn.setAttribute('aria-expanded','false');
    btn.textContent = '☰';

    if(headerBar){
      headerBar.prepend(btn);
    }

    // Apply close-on-select behavior
    const closeOnSelect = (e)=>{
      const link = e.target && e.target.closest ? e.target.closest('a.nav-link') : null;
      if(!link) return;
      setDrawerOpen(false);
    };

    drawer.addEventListener('click', (e)=>{
      // Close when selecting any nav link
      if(e.target && e.target.closest && e.target.closest('a.nav-link')){
        // Let existing app.js hash routing handle the page change
        setDrawerOpen(false);
      }
    });

    // Click outside closes
    overlay.addEventListener('click', ()=> setDrawerOpen(false));

    // Esc closes
    window.addEventListener('keydown', (e)=>{
      if(e.key==='Escape') setDrawerOpen(false);
    });

    btn.addEventListener('click', ()=>{
      const isOpen = $('.mobile-drawer-overlay')?.classList.contains('open');
      setDrawerOpen(!isOpen);
    });

    document.body.appendChild(overlay);
    document.body.appendChild(drawer);

    const marker = document.createElement('div');
    marker.id = 'app-mobile-nav';
    marker.style.display='none';
    document.body.appendChild(marker);
  }

  function run(){
    if(document.readyState === 'loading'){
      document.addEventListener('DOMContentLoaded', ensureInit);
    } else {
      ensureInit();
    }
  }

  run();
})();

