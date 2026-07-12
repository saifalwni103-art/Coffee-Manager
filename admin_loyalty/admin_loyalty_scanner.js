// Admin Loyalty scanner controller (refactored for main app)

import {
  decodeCustomerIdFromQrPayload,
  getCustomerById,
  getCustomers,
  validateCustomerForScanning,
  getRewardTarget
} from './admin_loyalty_store.js';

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

    // default target kept in view rendering; logic uses customer.rewardTarget when available
    this._defaultTarget = 6;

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

    if (this.els.progressEl) this.els.progressEl.textContent = `0 / ${this._defaultTarget}`;
    if (this.els.remainingEl) this.els.remainingEl.textContent = String(this._defaultTarget);

    if (this.els.progressFill) this.els.progressFill.style.width = '0%';

    if (this.els.addCoffeeBtn) this.els.addCoffeeBtn.hidden = false;
    if (this.els.redeemBtn) this.els.redeemBtn.hidden = true;
  }

  _renderProgressBar(count, target) {
    const t = target || this._defaultTarget;
    const pct = t > 0 ? Math.max(0, Math.min(100, (count / t) * 100)) : 0;
    if (this.els.progressFill) this.els.progressFill.style.width = pct.toFixed(0) + '%';
  }

  async handleScanPayload(payload) {
    const customerId = decodeCustomerIdFromQrPayload(payload);
    if (!customerId) {
      this._setError('Invalid QR code payload.');
      return;
    }

    const customer = getCustomerById(customerId, getCustomers(this.storage.getDB()));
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

    // Event log: QR Scan
    const progressBefore = Number(customer.coffeeCount ?? 0);
    const rewardTarget = getRewardTarget(customer);
    this.storage.appendEvent?.({
      type: 'QR_SCAN',
      customerId,
      payload: { progressBefore, rewardTarget },
      cashier: ''
    });

    this.storage.pushNotification?.({
      kind: 'scan',
      message: `📷 QR Scan — ${customer.firstName || 'Customer'} (${customer.customerId})`,
      relatedCustomerId: customerId
    });

    this._showCustomer(customer);
  }

  _showCustomer(customer) {
    const target = getRewardTarget(customer);
    const count = Number(customer.coffeeCount ?? 0) || 0;
    const remaining = Math.max(0, target - count);

    if (this.els.customerCard) this.els.customerCard.hidden = false;
    if (this.els.customerNameEl) this.els.customerNameEl.textContent = `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || '-';
    if (this.els.customerIdEl) this.els.customerIdEl.textContent = String(customer.customerId || '-');
    if (this.els.customerPhoneEl) this.els.customerPhoneEl.textContent = String(customer.phoneNumber || '-');
    if (this.els.lastVisitEl) this.els.lastVisitEl.textContent = String(customer.lastScan || '-');

    if (this.els.progressEl) this.els.progressEl.textContent = `${count} / ${target}`;
    if (this.els.remainingEl) this.els.remainingEl.textContent = String(remaining);

    this._renderProgressBar(count, target);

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

    const target = getRewardTarget(customer);
    const count = Number(customer.coffeeCount ?? 0) || 0;

    if (count >= target) {
      this.toast?.show('Reward already available.');
      return;
    }

    const progressBefore = count;

    customer.coffeeCount = count + 1;
    customer.lastScan = new Date().toISOString();

    const progressAfter = Number(customer.coffeeCount ?? 0) || 0;
    const reachedTarget = progressAfter >= target;

    this.storage.saveDB(db);

    // Event log: Coffee Added
    this.storage.appendEvent?.({
      type: 'COFFEE_ADDED',
      customerId: customer.customerId,
      payload: { progressBefore, progressAfter, rewardTarget: target },
      cashier: ''
    });

    this.toast?.show('✅ Coffee Added Successfully');

    if (reachedTarget) {
      this.storage.pushNotification?.({
        kind: 'target_reached',
        message: `⭐ ${customer.firstName || 'Customer'} reached the reward target!`,
        relatedCustomerId: customer.customerId
      });

      this.storage.appendEvent?.({
        type: 'REWARD_TARGET_REACHED',
        customerId: customer.customerId,
        payload: { progressAfter, rewardTarget: target },
        cashier: ''
      });
    }

    this._showCustomer(customer);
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

    const target = getRewardTarget(customer);
    const count = Number(customer.coffeeCount ?? 0) || 0;

    if (count < target) {
      this.toast?.show('No free coffee available yet.');
      return;
    }

    const progressBefore = count;

    customer.coffeeCount = 0;
    customer.lastScan = new Date().toISOString();

    const progressAfter = 0;

    this.storage.saveDB(db);

    // Event log: Free Coffee Redeemed + Progress Reset
    this.storage.appendEvent?.({
      type: 'FREE_COFFEE_REDEEMED',
      customerId: customer.customerId,
      payload: { progressBefore, progressAfter, rewardTarget: target },
      cashier: ''
    });

    this.storage.appendEvent?.({
      type: 'PROGRESS_RESET',
      customerId: customer.customerId,
      payload: { progressBefore, progressAfter, rewardTarget: target },
      cashier: ''
    });

    this.storage.pushNotification?.({
      kind: 'free_redeemed',
      message: `🎁 Free Coffee Redeemed — ${customer.firstName || 'Customer'}`,
      relatedCustomerId: customer.customerId
    });

    this.toast?.show('☕ Free Coffee Redeemed');

    this._showCustomer(customer);
    this.onCustomerUpdated?.(customer);
  }
}

