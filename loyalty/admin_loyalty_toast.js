// Minimal toast for Phase 4 admin/cross-page feedback.

export class Toast {
  constructor({ containerEl }) {
    this.containerEl = containerEl;
  }

  ensureNode() {
    if (!this.containerEl) return null;
    if (this.node) return this.node;

    const el = document.createElement('div');
    el.className = 'loyalty-toast';
    el.hidden = true;
    this.containerEl.appendChild(el);
    this.node = el;
    return el;
  }

  show(message, { durationMs = 2500 } = {}) {
    const el = this.ensureNode();
    if (!el) return;

    el.textContent = message;
    el.hidden = false;

    window.clearTimeout(this._t);
    this._t = window.setTimeout(() => {
      el.hidden = true;
    }, durationMs);
  }
}

