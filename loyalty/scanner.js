// Admin Loyalty Scanner module (Phase 4)
// Modular QR scanning + decoded payload extraction.
// Uses html5-qrcode (loaded via CDN on the admin scanner page).

export class LoyaltyScanner {
  constructor({ onScan, onError, onStatus }) {
    this.onScan = onScan;
    this.onError = onError;
    this.onStatus = onStatus;

    this._scanner = null;
    this._started = false;
    this._stopped = false;
    this._lastPayload = null;
  }

  setLastPayload(payload) {
    this._lastPayload = payload;
  }

  getLastPayload() {
    return this._lastPayload;
  }

  async start({ targetEl, stopOnScan = true } = {}) {
    if (this._started) return;
    if (!targetEl) throw new Error('Missing scanner target element');

    this._stopped = false;
    this._started = true;

    // IMPORTANT: match official html5-qrcode API
    // new Html5Qrcode(elementId)
    // Html5Qrcode.start(cameraConfig, config, successCallback, errorCallback)

    this.onStatus?.('starting');

    const Html5Qrcode = window.Html5Qrcode;
    console.log('[Loyalty][Scanner] start called');
    console.log('[Loyalty][Scanner] navigator.mediaDevices:', typeof navigator !== 'undefined' ? !!navigator.mediaDevices : 'n/a');
    console.log('[Loyalty][Scanner] Html5Qrcode type:', typeof Html5Qrcode);

    if (!Html5Qrcode) {
      this.onError?.('Scanner library not loaded');
      this.onStatus?.('error');
      return;
    }

    if (!targetEl.id) {
      // Official API requires elementId
      const newId = 'loyalty-scanner-target-' + Math.random().toString(36).slice(2, 8);
      targetEl.id = newId;
      console.warn('[Loyalty][Scanner] target element had no id. Assigned:', newId);
    }

    // Clear any previous content
    targetEl.innerHTML = '';

    console.log('[Loyalty][Scanner] targetEl.id:', targetEl.id);

    // Enumerate devices (official browser API) for debug + fallback
    try {
      if (navigator?.mediaDevices?.enumerateDevices) {
        console.log('[Loyalty][Scanner] enumerateDevices()...');
        const devices = await navigator.mediaDevices.enumerateDevices();
        console.log('[Loyalty][Scanner] enumerateDevices result:', devices);
      } else {
        console.warn('[Loyalty][Scanner] navigator.mediaDevices.enumerateDevices missing');
      }
    } catch (err) {
      console.error('[Loyalty][Scanner] enumerateDevices failed:', err);
      this.onError?.('enumerateDevices failed: ' + String(err?.message || err));
    }

    // Print exact cameras result (html5-qrcode)
    let cameras = [];
    try {
      console.log('[Loyalty][Scanner] getting cameras...');
      cameras = await Html5Qrcode.getCameras();
      console.log('[Loyalty][Scanner] getCameras result:', cameras);
    } catch (err) {
      console.error('[Loyalty][Scanner] getCameras failed:', err);
      this.onError?.('Camera enumeration failed: ' + String(err?.message || err));
      this.onStatus?.('error');
      return;
    }

    // If camera id exists, prefer starting with first camera id.
    // If html5-qrcode returns empty, we still try facingMode (may work on mobile).
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const facingModeConfig = isMobile ? { facingMode: 'environment' } : {};

    const cameraConfig = (Array.isArray(cameras) && cameras.length > 0 && cameras[0]?.id)
      ? { deviceId: cameras[0].id }
      : facingModeConfig;

    if (!Array.isArray(cameras) || cameras.length === 0) {
      console.warn('[Loyalty][Scanner] Html5Qrcode.getCameras returned empty; trying fallback cameraConfig:', cameraConfig);
      // Requirement: do not guess silently; we still continue, but surface error if it fails later.
      this.onError?.('No cameras found from Html5Qrcode.getCameras; trying fallback cameraConfig');
    }

    console.log('[Loyalty][Scanner] starting with cameraConfig:', cameraConfig);

    // Instantiate using official signature
    const scanner = new Html5Qrcode(targetEl.id);
    this._scanner = scanner;

    this.onStatus?.('request-permission');

    await scanner.start(
      cameraConfig,
      // config (leave default-ish but keep explicit object)
      {
        fps: 10,
        qrbox: { width: 250, height: 250 },
        disableFlip: true
      },
      (decodedText) => {
        try {
          if (stopOnScan) {
            this.stop();
          }

          const payload = String(decodedText || '').trim();
          if (!payload) return;
          if (this._lastPayload === payload) return;

          this._lastPayload = payload;
          this.onScan?.(payload);
        } catch (e) {
          this.onError?.('Scan handling failed');
        }
      },
      (errMsg) => {
        // html5-qrcode continuously calls error callback while searching.
        // Requirements: do NOT log/show errors while no QR is visible.
        // Only react when a valid decoded payload arrives (handled in success cb).
        // If needed, you may still propagate truly unexpected failures, but ignore parse-detect misses.
        // Common message: "No MultiFormat Readers were able to detect the code"
        const msg = String(errMsg || '').trim();
        if (!msg) return;

        const normalized = msg.toLowerCase();
        const isNotFound = normalized.includes('no multi format readers') || normalized.includes('unable to detect') || normalized.includes('no qr') || normalized.includes('not found');
        if (isNotFound) return;

        // Forward only if it doesn't look like a normal search failure.
        this.onError?.(msg);
      }
    );

    this.onStatus?.('running');
    console.log('[Loyalty][Scanner] Html5Qrcode.start resolved');
  }

  stop() {
    if (this._stopped) return;
    this._stopped = true;

    try {
      this._scanner?.stop?.();
      this.onStatus?.('stopped');
    } catch (e) {
      this.onError?.('Failed to stop camera');
    } finally {
      this._scanner = null;
      this._started = false;
    }
  }
}

