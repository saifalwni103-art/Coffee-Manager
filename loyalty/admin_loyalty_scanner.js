import { decodeCustomerIdFromQrPayload, getCustomerById, getCustomers, validateCustomerForScanning } from './admin_loyalty_store.js';
import { Toast } from './admin_loyalty_toast.js';

const REWARD_TARGET = 6;

export class AdminLoyaltyScannerController {
  constructor({
    scanner,
    toast,
    els,
    onCustomerUpdated,
    storage
  }) {
    this.scanner = scanner;
    this.toast = toast;
    this.els = els;
    this.onCustomerUpdated = onCustomerUpdated;
    this.storage = storage;

    this.currentCustomerId = null;

    this._bind();
  }

  _bind() {
    const startBtn = this.els.startBtn;
    const stopBtn = this.els.stopBtn;

    startBtn?.addEventListener('click', async () => {
      this._clearCustomerCard();
      this.currentCustomerId = null;
      this._setError('');
      this._setLoading(true);
      this._setScannerOpen(true);

      try {
        // html5-qrcode will ask permission at start
        await this.scanner.start({
          targetEl: this.els.scannerTarget,
          stopOnScan: true
        });
      } catch (e) {
        this._setError(String(e?.message || e || 'Unable to start scanner'));
      } finally {
        this._setLoading(false);
      }
    });

    stopBtn?.addEventListener('click', () => {
      this.scanner.stop();
      this._setScannerOpen(false);
      this._setLoading(false);
    });

    // Add/Reedeem actions (wired after customer loads)
    this.els.addCoffeeBtn?.addEventListener('click', async () => {
      if (!this.currentCustomerId) return;
      await this._addCoffee();
    });

    this.els.redeemBtn?.addEventListener('click', async () => {
      if (!this.currentCustomerId) return;
      const ok = confirm('Confirm redeem free coffee?');
      if (!ok) return;
      await this._redeemFreeCoffee();
    });
  }

  _setLoading(isLoading) {
    if (this.els.loadingWrap) this.els.loadingWrap.hidden = !isLoading;
  }

  _setScannerOpen(isOpen) {
    if (this.els.scannerPanel) this.els.scannerPanel.hidden = !isOpen;
  }

  _setError(msg) {
    if (this.els.errorEl) {
      this.els.errorEl.textContent = msg || '';
      this.els.errorEl.hidden = !msg;
    }
  }

  _clearCustomerCard() {
    this._setError('');
    if (this.els.customerCard) this.els.customerCard.hidden = true;
    if (this.els.customerNameEl) this.els.customerNameEl.textContent = '-';
    if (this.els.customerIdEl) this.els.customerIdEl.textContent = '-';
    if (this.els.customerPhoneEl) this.els.customerPhoneEl.textContent = '-';
    if (this.els.lastVisitEl) this.els.lastVisitEl.textContent = '-';
    if (this.els.progressEl) this.els.progressEl.textContent = `0 / ${REWARD_TARGET}`;
    if (this.els.remainingEl) this.els.remainingEl.textContent = String(REWARD_TARGET);

    this._renderProgressBar(0);

    if (this.els.addCoffeeBtn) this.els.addCoffeeBtn.hidden = false;
    if (this.els.redeemBtn) this.els.redeemBtn.hidden = true;
  }

  _renderProgressBar(count) {
    const target = REWARD_TARGET;
    const pct = target > 0 ? Math.max(0, Math.min(100, (count / target) * 100)) : 0;

    const fill = this.els.progressFill;
    if (fill) fill.style.width = pct.toFixed(0) + '%';
  }

  async handleScanPayload(payload) {
    // Called from scanner wrapper
    const customerId = decodeCustomerIdFromQrPayload(payload);
    if (!customerId) {
      this._setError('Invalid QR code payload.');
      return;
    }

    const customer = getCustomerById(customerId, getCustomers(this.storage));
    if (!customer) {
      this._setError('Customer not found. The QR code may be invalid.');
      return;
    }

    const validation = validateCustomerForScanning(customer);
    if (!validation.ok) {
      this._setError(validation.message);
      return;
    }

    this.currentCustomerId = customerId;
    this._showCustomer(customer);
  }

  _showCustomer(customer) {
    const target = Number(customer.rewardTarget ?? REWARD_TARGET) || REWARD_TARGET;
    const count = Number(customer.coffeeCount ?? 0) || 0;
    const remaining = Math.max(0, target - count);

    if (this.els.customerCard) this.els.customerCard.hidden = false;

    this.els.customerNameEl && (this.els.customerNameEl.textContent = `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || '-');
    this.els.customerIdEl && (this.els.customerIdEl.textContent = String(customer.customerId || '-'));
    this.els.customerPhoneEl && (this.els.customerPhoneEl.textContent = String(customer.phoneNumber || '-'));
    this.els.lastVisitEl && (this.els.lastVisitEl.textContent = String(customer.lastScan || '-'));

    if (this.els.progressEl) this.els.progressEl.textContent = `${count} / ${target}`;
    if (this.els.remainingEl) this.els.remainingEl.textContent = String(remaining);

    this._renderProgressBar(count);

    const rewardAvailable = count >= target;
    if (this.els.addCoffeeBtn) this.els.addCoffeeBtn.hidden = rewardAvailable;
    if (this.els.redeemBtn) this.els.redeemBtn.hidden = !rewardAvailable;
  }

  async _addCoffee() {
    const db = this.storage.getDB();
    const customers = db.customers || [];
    const customer = customers.find(c => String(c.customerId) === String(this.currentCustomerId));
    if (!customer) {
      this._setError('Customer not found.');
      return;
    }

    const target = Number(customer.rewardTarget ?? REWARD_TARGET) || REWARD_TARGET;
    const count = Number(customer.coffeeCount ?? 0) || 0;

    if (count >= target) {
      this.toast?.show('Reward already available.');
      return;
    }

    customer.coffeeCount = count + 1;
    customer.lastScan = new Date().toISOString();

    this.storage.saveDB(db);
    this.toast?.show('✅ Coffee Added Successfully');

    this._showCustomer(customer);

    // Update customer dashboard if open
    this.onCustomerUpdated?.(customer);
  }

  async _redeemFreeCoffee() {
    const db = this.storage.getDB();
    const customers = db.customers || [];
    const customer = customers.find(c => String(c.customerId) === String(this.currentCustomerId));
    if (!customer) {
      this._setError('Customer not found.');
      return;
    }

    const target = Number(customer.rewardTarget ?? REWARD_TARGET) || REWARD_TARGET;
    const count = Number(customer.coffeeCount ?? 0) || 0;

    if (count < target) {
      this.toast?.show('No free coffee available yet.');
      return;
    }

    customer.coffeeCount = 0;
    customer.lastScan = new Date().toISOString();

    this.storage.saveDB(db);
    this.toast?.show('☕ Free Coffee Redeemed');

    this._showCustomer(customer);
    this.onCustomerUpdated?.(customer);
  }
}

