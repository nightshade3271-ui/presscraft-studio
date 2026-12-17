// ============================================================================
// PressCraft Publishing Studio — Client-Side License Gate & Preview Mode
// Allows full interactive exploration of the editor, importer, Cover Studio,
// and Kindle preview; gates EPUB 3 & 3D Flipbook exports until unlocked.
// ============================================================================
(function () {
  const STORAGE_KEY = 'presscraft_license_key';
  const STORAGE_META = 'presscraft_license_meta';

  const state = {
    unlocked: false,
    key: '',
    tier: '',
    email: ''
  };

  function injectStyles() {
    if (document.getElementById('pc-gate-styles')) return;
    const style = document.createElement('style');
    style.id = 'pc-gate-styles';
    style.textContent = `
      .pc-gate-backdrop {
        position: fixed; inset: 0; z-index: 9999;
        background: rgba(1, 9, 33, 0.86); backdrop-filter: blur(10px);
        display: flex; align-items: center; justify-content: center; padding: 20px;
      }
      .pc-gate-backdrop.hidden { display: none !important; }
      .pc-gate-card {
        width: 100%; max-width: 470px;
        background: #010e30; color: #f8fafc;
        border: 1px solid rgba(249, 228, 143, 0.42);
        border-radius: 18px; padding: 28px 26px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
        font-family: Inter, system-ui, sans-serif;
      }
      .pc-gate-head { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
      .pc-gate-head img { width: 42px; height: 42px; object-fit: contain; }
      .pc-gate-title { font-size: 1.15rem; font-weight: 800; color: #f9e48f; }
      .pc-gate-sub { font-size: 0.82rem; color: #94a3b8; margin-top: 2px; }
      .pc-gate-desc { font-size: 0.88rem; color: #cbd5e1; line-height: 1.5; margin-bottom: 16px; }
      .pc-gate-input {
        width: 100%; padding: 12px 14px; border-radius: 10px;
        border: 1px solid #3456a8; background: #010921; color: #fff;
        font-family: "JetBrains Mono", monospace; font-size: 0.95rem;
        letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 10px;
      }
      .pc-gate-input:focus { outline: none; border-color: #f9e48f; }
      .pc-gate-btn {
        width: 100%; padding: 12px 16px; border-radius: 10px; border: none; cursor: pointer;
        font-weight: 800; font-size: 0.92rem; font-family: inherit;
        background: linear-gradient(135deg, #f9e48f 0%, #d4b04c 100%); color: #010e30;
      }
      .pc-gate-btn:hover { filter: brightness(1.06); }
      .pc-gate-btn:disabled { opacity: 0.6; cursor: wait; }
      .pc-gate-err { font-size: 0.8rem; color: #fca5a5; min-height: 18px; margin: 6px 0 8px; }
      .pc-gate-actions {
        display: flex; flex-direction: column; gap: 8px; margin-top: 14px;
        padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.1);
      }
      .pc-gate-ghost {
        width: 100%; padding: 10px 14px; border-radius: 10px; cursor: pointer;
        background: #061848; border: 1px solid #152d6b; color: #e2e8f0;
        font-size: 0.84rem; font-weight: 600; font-family: inherit;
      }
      .pc-gate-ghost:hover { border-color: #f9e48f; color: #f9e48f; }
      .pc-gate-links {
        display: flex; justify-content: space-between; font-size: 0.8rem; margin-top: 4px;
      }
      .pc-gate-links a { color: #f9e48f; text-decoration: none; font-weight: 600; }
      .pc-gate-links a:hover { text-decoration: underline; }
    `;
    document.head.appendChild(style);
  }

  function buildModal() {
    if (document.getElementById('pcLicenseModal')) return;
    injectStyles();
    const wrap = document.createElement('div');
    wrap.id = 'pcLicenseModal';
    wrap.className = 'pc-gate-backdrop hidden';
    wrap.innerHTML = `
      <div class="pc-gate-card" role="dialog" aria-modal="true" aria-labelledby="pcGateHeading">
        <div class="pc-gate-head">
          <img src="/assets/presscraft-icon.png" alt="PressCraft" />
          <div>
            <div class="pc-gate-title" id="pcGateHeading">Unlock PressCraft Publishing Studio</div>
            <div class="pc-gate-sub">Full access license · 100% local browser processing · no monthly fees</div>
          </div>
        </div>
        <p class="pc-gate-desc" id="pcGateReason">
          Enter your PressCraft license key to unlock unlimited EPUB 3 &amp; 3D Interactive Book exports, or continue in Interactive Preview Mode to test the editor, importer, Cover Studio, and Kindle preview.
        </p>
        <form id="pcGateForm">
          <input type="text" id="pcGateKeyInput" class="pc-gate-input" placeholder="PC-LIFE-XXXX-XXXX" autocomplete="off" />
          <div class="pc-gate-err" id="pcGateErr"></div>
          <button type="submit" class="pc-gate-btn" id="pcGateSubmitBtn">Unlock Full Studio →</button>
        </form>
        <div class="pc-gate-actions">
          <button type="button" class="pc-gate-ghost" id="pcGatePreviewBtn">Try Interactive Preview (Exports Locked)</button>
          <div class="pc-gate-links" style="justify-content:center;">
            <a href="https://www.jvzoo.com/b/0/469805/10" target="_blank" rel="nofollow">Buy Full Access License on JVZoo →</a>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    document.getElementById('pcGatePreviewBtn').addEventListener('click', () => {
      wrap.classList.add('hidden');
    });

    document.getElementById('pcGateForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('pcGateKeyInput');
      const errEl = document.getElementById('pcGateErr');
      const btn = document.getElementById('pcGateSubmitBtn');
      const key = (input.value || '').trim().toUpperCase();
      errEl.textContent = '';
      if (!key) {
        errEl.textContent = 'Please enter your license key.';
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Verifying...';
      try {
        const ok = await verifyKey(key);
        if (ok) {
          wrap.classList.add('hidden');
        } else {
          errEl.textContent = state.lastError || 'Invalid license key.';
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Unlock Full Studio →';
      }
    });
  }

  function updateBadge() {
    const badge = document.getElementById('pcLicenseBadge');
    if (!badge) return;
    if (state.unlocked) {
      badge.textContent = '✓ Licensed';
      badge.style.background = 'rgba(16, 185, 129, 0.16)';
      badge.style.color = '#34d399';
      badge.style.borderColor = 'rgba(16, 185, 129, 0.4)';
      badge.title = `Active license (${state.tier || 'full-access'}) — ${state.key}`;
    } else {
      badge.textContent = '🔑 Unlock Key';
      badge.style.background = 'rgba(249, 228, 143, 0.14)';
      badge.style.color = '#f9e48f';
      badge.style.borderColor = 'rgba(249, 228, 143, 0.45)';
      badge.title = 'Click to enter your license key and unlock exports';
    }
  }

  function showGate(reason) {
    buildModal();
    const modal = document.getElementById('pcLicenseModal');
    const reasonEl = document.getElementById('pcGateReason');
    const input = document.getElementById('pcGateKeyInput');
    if (reasonEl && reason) reasonEl.textContent = reason;
    if (input && state.key) input.value = state.key;
    modal.classList.remove('hidden');
    if (input) setTimeout(() => input.focus(), 50);
  }

  async function verifyKey(key) {
    state.lastError = '';
    try {
      const resp = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key })
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.ok) {
        state.unlocked = true;
        state.key = data.license_key || key;
        state.tier = data.tier || 'one-time';
        state.email = data.buyer_email || '';
        try {
          localStorage.setItem(STORAGE_KEY, state.key);
          localStorage.setItem(STORAGE_META, JSON.stringify({ tier: state.tier, email: state.email }));
        } catch (_) {}
        updateBadge();
        return true;
      }
      state.lastError = data.error || 'License verification failed.';
      return false;
    } catch (err) {
      state.lastError = 'Could not reach license server. Please check your connection.';
      return false;
    }
  }

  function attachExportGuards() {
    const gatedIds = [
      'exportHtmlBookBtn',
      'exportFlipbookStandaloneBtn',
      'exportFlipbookHostedZipBtn',
      'exportEpubBtn'
    ];
    gatedIds.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('click', (e) => {
        if (state.unlocked) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        showGate('Exports (EPUB 3 & 3D Interactive HTML Books) require an active PressCraft license key. Enter your key below to unlock.');
      }, true);
    });

    const badge = document.getElementById('pcLicenseBadge');
    if (badge) {
      badge.addEventListener('click', () => {
        if (state.unlocked) {
          showGate(`Active License: ${state.key} (${state.tier}). You can switch keys below if needed.`);
        } else {
          showGate();
        }
      });
    }
  }

  async function verifySessionId(sessionId, expectBundle = false) {
    state.lastError = '';
    showGate('Finalizing your PressCraft license...');
    const modal = document.getElementById('pcLicenseModal');
    const errEl = document.getElementById('pcGateErr');
    const input = document.getElementById('pcGateKeyInput');
    for (let attempt = 1; attempt <= 6; attempt++) {
      try {
        const resp = await fetch('/api/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: sessionId })
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.ok && data.license_key) {
          if (expectBundle && !data.companion_key && attempt < 4) {
            await new Promise(r => setTimeout(r, 1500));
            continue;
          }
          state.unlocked = true;
          state.key = data.license_key;
          state.tier = data.tier || 'one-time';
          state.email = data.buyer_email || '';
          try {
            localStorage.setItem(STORAGE_KEY, state.key);
            localStorage.setItem(STORAGE_META, JSON.stringify({ tier: state.tier, email: state.email }));
          } catch (_) {}
          updateBadge();
          if (modal) modal.classList.add('hidden');
          if (typeof PressCraftApp !== 'undefined' && typeof PressCraftApp.showToast === 'function') {
            PressCraftApp.showToast(`✓ License unlocked! Your permanent key: ${state.key}`);
          }
          const companionMsg = data.companion_key
            ? `Bundle unlocked! PressCraft: ${state.key} · ${data.companion_app || 'NicheCraft Studio'}: ${data.companion_key}`
            : `Payment confirmed! Your Studio is unlocked. Save your permanent license key: ${state.key}`;
          showGate(companionMsg);
          if (input) input.value = state.key;
          if (errEl) {
            errEl.style.color = '#34d399';
            errEl.textContent = data.companion_key
              ? `✓ PressCraft: ${state.key} | NicheCraft: ${data.companion_key}`
              : `✓ Unlocked & saved: ${state.key}`;
          }
          if (data.companion_key && data.companion_url) {
            let compBox = document.getElementById('pcGateCompanionBox');
            if (!compBox && errEl && errEl.parentNode) {
              compBox = document.createElement('div');
              compBox.id = 'pcGateCompanionBox';
              compBox.style.cssText = 'margin:10px 0 12px;padding:12px;border-radius:10px;background:#061848;border:1px solid rgba(52,211,153,0.45);text-align:center;';
              errEl.parentNode.insertBefore(compBox, errEl.nextSibling);
            }
            if (compBox) {
              compBox.innerHTML = '';
              const label = document.createElement('div');
              label.style.cssText = 'font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#34d399;margin-bottom:6px;';
              label.textContent = `${data.companion_app || 'NicheCraft Studio'} Key: ${data.companion_key}`;
              const link = document.createElement('a');
              link.href = data.companion_url;
              link.target = '_blank';
              link.rel = 'noopener noreferrer';
              link.style.cssText = 'display:inline-block;padding:8px 14px;border-radius:8px;background:linear-gradient(135deg,#34d399,#10b981);color:#010e30;font-weight:800;font-size:12px;text-decoration:none;';
              link.textContent = `Open & Unlock ${data.companion_app || 'NicheCraft Studio'} →`;
              compBox.appendChild(label);
              compBox.appendChild(link);
            }
          }
          return true;
        }
        if (attempt < 6 && (resp.status === 404 || data.pending)) {
          await new Promise(r => setTimeout(r, 1500));
          continue;
        }
        state.lastError = data.error || 'Payment confirmation is still processing. Please check your email for your license key.';
        return false;
      } catch (_) {
        if (attempt < 6) {
          await new Promise(r => setTimeout(r, 1500));
          continue;
        }
        state.lastError = 'Could not reach license server. Please check your connection.';
        return false;
      }
    }
    return false;
  }

  async function init() {
    buildModal();
    attachExportGuards();

    const params = new URLSearchParams(window.location.search);
    const sessionId = (params.get('session_id') || '').trim();
    const expectBundle = params.get('bundle') === '1';
    if (sessionId) {
      try {
        params.delete('session_id');
        params.delete('bundle');
        const cleanQuery = params.toString();
        const cleanUrl = window.location.pathname + (cleanQuery ? '?' + cleanQuery : '') + window.location.hash;
        window.history.replaceState({}, '', cleanUrl);
      } catch (_) {}
      const ok = await verifySessionId(sessionId, expectBundle);
      if (!ok) showGate(state.lastError || 'Payment confirmation is still processing. Enter your emailed license key below.');
      return;
    }

    const urlKey = (params.get('key') || '').trim().toUpperCase();
    if (urlKey) {
      try {
        params.delete('key');
        const cleanQuery = params.toString();
        const cleanUrl = window.location.pathname + (cleanQuery ? '?' + cleanQuery : '') + window.location.hash;
        window.history.replaceState({}, '', cleanUrl);
      } catch (_) {}
      const ok = await verifyKey(urlKey);
      if (!ok) showGate(state.lastError || 'That license key could not be verified.');
      return;
    }

    const wantsUnlock = params.get('unlock') === '1';
    if (wantsUnlock) {
      try {
        params.delete('unlock');
        const cleanQuery = params.toString();
        const cleanUrl = window.location.pathname + (cleanQuery ? '?' + cleanQuery : '') + window.location.hash;
        window.history.replaceState({}, '', cleanUrl);
      } catch (_) {}
    }

    let savedKey = '';
    try {
      savedKey = (localStorage.getItem(STORAGE_KEY) || '').trim().toUpperCase();
    } catch (_) {}

    if (savedKey) {
      const ok = await verifyKey(savedKey);
      if (!ok) {
        updateBadge();
        showGate();
      } else if (wantsUnlock) {
        showGate(`Active License: ${state.key} (${state.tier}). You can switch keys below if needed.`);
      }
    } else {
      updateBadge();
      // Gently open unlock/preview modal on first visit
      showGate();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

