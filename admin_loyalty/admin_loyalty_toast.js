// Admin Loyalty toast (refactored for main app)

export class Toast {
  constructor({ containerEl }) {
    this.containerEl = containerEl;
    this.node = null;
    this._t = null;
  }

  ensureNode() {
    if (!this.containerEl) return null;
    if (this.node) return this.node;

    const el = document.createElement('div');
    el.className = 'loyalty-toast';
    el.hidden = true;
    el.style.position = 'fixed';
    el.style.right = '18px';
    el.style.bottom = '18px';
    el.style.zIndex = '100000';
    el.style.padding = '12px 14px';
    el.style.borderRadius = '12px';
    el.style.background = 'rgba(0,0,0,0.55)';
    el.style.border = '1px solid rgba(255,255,255,0.15)';
    el.style.color = 'white';
    el.style.fontWeight = '800';
    el.style.boxShadow = '0 12px 30px rgba(0,0,0,0.35)';
    this.containerEl.appendChild(el);
    this.node = el;
    return el;
  }

  show(message, { durationMs = 2500 } = {}) {
    const el = this.ensureNode();
    if (!el) return;

    el.textContent = message || '';
    el.hidden = false;
    window.clearTimeout(this._t);
    this._t = window.setTimeout(() => { el.hidden = true; }, durationMs);
  }
}

