window.Gritzo = {
  toast(msg, duration = 2200) {
    let el = document.getElementById('gToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'gToast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), duration);
  },

  async api(url, opts = {}) {
    if (url === '/api/me' && (!opts.method || opts.method.toUpperCase() === 'GET') && window.__USER_ME__) {
      const data = window.__USER_ME__;
      window.__USER_ME__ = null;
      return { status: 200, ok: true, ...data };
    }
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({ ok: false, error: 'Invalid server response' }));
    if (res.status === 401 && !url.includes('/auth/')) {
      window.location.href = '/h5/pages/reset/login';
      throw new Error('Unauthorized');
    }
    return { status: res.status, ...data };
  },

  formatINR(num) {
    const n = Number(num || 0);
    return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  renderBottomNav(activeKey) {
    const nav = document.getElementById('bottomNav');
    if (!nav) return;
    // Order: Home -> Team -> Invite -> Profile
    const items = [
      { key: 'home', label: 'Home', href: '/app/home', iconOn: '/assets/icons/v3/nav-home-on.svg', iconOff: '/assets/icons/v3/nav-home-off.svg' },
      { key: 'team', label: 'Team', href: '/app/team', iconOn: '/assets/icons/v3/nav-team-on.svg', iconOff: '/assets/icons/v3/nav-team-off.svg' },
      { key: 'invite', label: 'Invite', href: '/app/invite', iconOn: '/assets/icons/v3/nav-invite-on.svg', iconOff: '/assets/icons/v3/nav-invite-off.svg' },
      { key: 'mine', label: 'Profile', href: '/app/mine', iconOn: '/assets/icons/v3/nav-profile-on.svg', iconOff: '/assets/icons/v3/nav-profile-off.svg' },
    ];
    nav.innerHTML = items
      .map((it) => {
        const isActive = it.key === activeKey;
        return `
      <div class="nav-item ${isActive ? 'active' : ''}" onclick="location.href='${it.href}'">
        <div class="nav-icon-wrap">
          <img class="nav-img" src="${isActive ? it.iconOn : it.iconOff}" alt="${it.label}" />
        </div>
        <span>${it.label}</span>
      </div>`;
      })
      .join('');
  },
};

/* Global Pending Deposit Recovery Popup (Himalaya UI Matched) */
(function initPendingDepositPopup() {
  const path = window.location.pathname || '';
  if (!path.startsWith('/app/') || path.startsWith('/app/pay')) return;

  let currentOrder = null;
  let remainingSec = 0;
  let tickTimer = null;
  let checking = false;

  function fmtTimer(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = String(Math.floor(s / 60)).padStart(2, '0');
    const r = String(s % 60).padStart(2, '0');
    return `${m}:${r}`;
  }

  function ensureStyles() {
    if (document.getElementById('hPendingStyles')) return;
    const style = document.createElement('style');
    style.id = 'hPendingStyles';
    style.textContent = `
      /* Hide homepage/page announcement modals while pending deposit popup is active */
      body.has-pending-deposit #noticeModal,
      body.has-pending-deposit .announcement-modal,
      body.has-pending-deposit [data-announcement-modal] {
        display: none !important;
      }

      /* Sleek, light, thin Pending Payment Modal */
      .hp-ov {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.42);
        backdrop-filter: blur(2px);
        -webkit-backdrop-filter: blur(2px);
        z-index: 1150;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        opacity: 0;
        visibility: hidden;
        pointer-events: none;
        transition: opacity 0.2s ease, visibility 0.2s ease;
        font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      }
      .hp-ov.open {
        opacity: 1;
        visibility: visible;
        pointer-events: auto;
      }
      .hp-card {
        width: 100%;
        max-width: 340px;
        background: #FFFFFF;
        border-radius: 16px;
        border: 1px solid #E6ECEB;
        box-shadow: 0 12px 32px rgba(15, 23, 42, 0.14);
        overflow: hidden;
        transform: translateY(8px) scale(0.98);
        transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .hp-ov.open .hp-card {
        transform: translateY(0) scale(1);
      }
      .hp-head {
        padding: 13px 16px;
        border-bottom: 1px solid #EEF2F1;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        background: #FFFFFF;
      }
      .hp-brand {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .hp-brand img {
        width: 24px;
        height: 24px;
        border-radius: 6px;
        object-fit: cover;
        border: 1px solid #E2EAE8;
      }
      .hp-title {
        font-size: 14px;
        font-weight: 700;
        color: #112A27;
        letter-spacing: -0.01em;
      }
      .hp-timer {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        background: #F4F8F7;
        border: 1px solid #DCE7E5;
        color: #005F5A;
        font-size: 11.5px;
        font-weight: 600;
        padding: 3px 8px;
        border-radius: 999px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .hp-body {
        padding: 12px 16px 14px;
      }
      .hp-rows {
        display: flex;
        flex-direction: column;
      }
      .hp-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 7px 0;
        border-bottom: 1px solid #F2F5F4;
        font-size: 12.5px;
      }
      .hp-row:last-child {
        border-bottom: 0;
      }
      .hp-row span {
        color: #64748B;
        font-weight: 500;
      }
      .hp-row strong {
        color: #1E293B;
        font-weight: 600;
      }
      .hp-amt {
        color: #005F5A !important;
        font-size: 15px !important;
        font-weight: 700 !important;
      }
      .hp-status {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: #C26510 !important;
        font-weight: 600 !important;
        font-size: 12px;
      }
      .hp-status::before {
        content: '';
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #E07A1F;
        display: inline-block;
      }
      .hp-tip {
        margin-top: 8px;
        font-size: 11.5px;
        color: #64748B;
        line-height: 1.45;
      }
      .hp-actions {
        display: grid;
        grid-template-columns: 1fr 1.35fr;
        gap: 8px;
        padding: 0 16px 16px;
      }
      .hp-btn {
        height: 40px;
        border-radius: 10px;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        border: 1px solid transparent;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: opacity 0.15s ease, background 0.15s ease;
      }
      .hp-btn:active { opacity: 0.85; }
      .hp-btn:disabled { opacity: 0.6; cursor: wait; }
      .hp-btn-cancel {
        background: #FFFFFF;
        color: #475569;
        border-color: #D5DFDD;
      }
      .hp-btn-pay {
        background: #005F5A;
        color: #FFFFFF;
      }

      /* Smooth Bottom Sheet for Cancel Confirmation */
      .hp-sheet-ov {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.36);
        z-index: 1160;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        opacity: 0;
        visibility: hidden;
        pointer-events: none;
        transition: opacity 0.22s ease, visibility 0.22s ease;
        font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      }
      .hp-sheet-ov.open {
        opacity: 1;
        visibility: visible;
        pointer-events: auto;
      }
      .hp-sheet {
        width: 100%;
        max-width: 480px;
        background: #FFFFFF;
        border-radius: 20px 20px 0 0;
        padding: 10px 20px 22px;
        box-shadow: 0 -8px 28px rgba(15, 23, 42, 0.12);
        transform: translateY(100%);
        transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .hp-sheet-ov.open .hp-sheet {
        transform: translateY(0);
      }
      .hp-grabber {
        width: 36px;
        height: 4px;
        border-radius: 999px;
        background: #DCE3E2;
        margin: 0 auto 14px;
      }
      .hp-sheet-title {
        font-size: 15.5px;
        font-weight: 700;
        color: #112A27;
        margin-bottom: 5px;
      }
      .hp-sheet-desc {
        font-size: 12.5px;
        color: #64748B;
        line-height: 1.5;
        margin-bottom: 16px;
      }
      .hp-sheet-actions {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .hp-btn-sheet-keep {
        height: 42px;
        background: #005F5A;
        color: #FFFFFF;
        border-radius: 10px;
      }
      .hp-btn-sheet-cancel {
        height: 42px;
        background: #FFFFFF;
        color: #C62828;
        border: 1px solid #F0C6C6;
        border-radius: 10px;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureDom() {
    ensureStyles();
    if (document.getElementById('hPendingOverlay')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="hp-ov" id="hPendingOverlay">
        <div class="hp-card">
          <div class="hp-head">
            <div class="hp-brand">
              <img src="/assets/img/himalaya-invest-logo.png" alt="Himalaya" />
              <div class="hp-title">Pending Payment</div>
            </div>
            <span class="hp-timer" id="hpTimer">--:--</span>
          </div>
          <div class="hp-body">
            <div class="hp-rows">
              <div class="hp-row"><span>Order ID</span><strong id="hpOrderId">-</strong></div>
              <div class="hp-row"><span>Amount</span><strong class="hp-amt" id="hpAmount">₹0.00</strong></div>
              <div class="hp-row"><span>Status</span><strong class="hp-status">Awaiting payment</strong></div>
            </div>
            <div class="hp-tip">Already paid? Tap <strong>I Have Paid</strong> to verify status or submit your UTR.</div>
          </div>
          <div class="hp-actions">
            <button type="button" class="hp-btn hp-btn-cancel" id="hpCancelBtn">Cancel</button>
            <button type="button" class="hp-btn hp-btn-pay" id="hpPayBtn">I Have Paid</button>
          </div>
        </div>
      </div>

      <div class="hp-sheet-ov" id="hPendingCancelOverlay">
        <div class="hp-sheet" role="dialog" aria-modal="true" aria-labelledby="hpCancelTitle">
          <div class="hp-grabber"></div>
          <div class="hp-sheet-title" id="hpCancelTitle">Cancel this order?</div>
          <div class="hp-sheet-desc">
            Do <strong>not</strong> cancel if you have already completed the UPI payment. Cancelling will close this pending reminder.
          </div>
          <div class="hp-sheet-actions">
            <button type="button" class="hp-btn hp-btn-sheet-keep" id="hpKeepPayBtn">I Have Paid</button>
            <button type="button" class="hp-btn hp-btn-sheet-cancel" id="hpConfirmCancelBtn">Yes, Cancel Order</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    const cancelOverlay = document.getElementById('hPendingCancelOverlay');
    cancelOverlay.addEventListener('click', (e) => {
      if (e.target === cancelOverlay) cancelOverlay.classList.remove('open');
    });
    document.getElementById('hpCancelBtn').addEventListener('click', () => {
      cancelOverlay.classList.add('open');
    });
    document.getElementById('hpKeepPayBtn').addEventListener('click', () => {
      cancelOverlay.classList.remove('open');
      handleContinuePaid();
    });
    document.getElementById('hpPayBtn').addEventListener('click', handleContinuePaid);
    document.getElementById('hpConfirmCancelBtn').addEventListener('click', handleConfirmCancel);
  }

  function closeAll() {
    clearInterval(tickTimer);
    tickTimer = null;
    currentOrder = null;
    window.__PENDING_DEPOSIT_OPEN__ = false;
    document.body.classList.remove('has-pending-deposit');
    const o1 = document.getElementById('hPendingOverlay');
    const o2 = document.getElementById('hPendingCancelOverlay');
    if (o1) o1.classList.remove('open');
    if (o2) o2.classList.remove('open');
  }

  function showPopup(order) {
    ensureDom();
    currentOrder = order;
    remainingSec = Number(order.remaining_sec || 0);
    window.__PENDING_DEPOSIT_OPEN__ = true;
    document.body.classList.add('has-pending-deposit');
    document.getElementById('hpOrderId').textContent = order.mch_order_no;
    document.getElementById('hpAmount').textContent = Gritzo.formatINR(order.amount);
    document.getElementById('hpTimer').textContent = fmtTimer(remainingSec);
    document.getElementById('hPendingOverlay').classList.add('open');

    clearInterval(tickTimer);
    tickTimer = setInterval(() => {
      remainingSec -= 1;
      const tEl = document.getElementById('hpTimer');
      if (tEl) tEl.textContent = fmtTimer(remainingSec);
      if (remainingSec <= 0) {
        closeAll();
      }
    }, 1000);
  }

  async function handleContinuePaid() {
    if (!currentOrder) return;
    const btn = document.getElementById('hpPayBtn');
    btn.disabled = true;
    try {
      const checkRes = await Gritzo.api('/api/recharge/open-order/check', {
        method: 'POST',
        body: JSON.stringify({ id: currentOrder.id, is_gwb: currentOrder.is_gwb }),
      });
      if (checkRes.ok && checkRes.status === 'approved') {
        Gritzo.toast('Payment verified! Redirecting...');
        closeAll();
        setTimeout(() => { window.location.href = checkRes.redirect || '/app/deposit-history'; }, 700);
        return;
      }
      if (checkRes.ok && checkRes.status !== 'pending') {
        closeAll();
        return;
      }
      if (currentOrder.resume_url) {
        window.location.href = currentOrder.resume_url;
      } else {
        Gritzo.toast('Please check Deposit History for status.');
      }
    } catch {
      if (currentOrder && currentOrder.resume_url) window.location.href = currentOrder.resume_url;
    } finally {
      btn.disabled = false;
    }
  }

  async function handleConfirmCancel() {
    if (!currentOrder) return;
    const btn = document.getElementById('hpConfirmCancelBtn');
    btn.disabled = true;
    try {
      const res = await Gritzo.api('/api/recharge/open-order/cancel', {
        method: 'POST',
        body: JSON.stringify({ id: currentOrder.id, is_gwb: currentOrder.is_gwb }),
      });
      if (res.ok) {
        Gritzo.toast('Order cancelled.');
        closeAll();
      } else {
        Gritzo.toast(res.error || 'Could not cancel order.');
      }
    } finally {
      btn.disabled = false;
    }
  }

  async function checkOpenOrder() {
    if (checking) return;
    checking = true;
    try {
      const res = await fetch('/api/recharge/open-order', { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (data && data.ok && data.order && Number(data.order.remaining_sec) > 0) {
        showPopup(data.order);
      } else {
        closeAll();
      }
    } catch {
      // Ignore network hiccups silently
    } finally {
      checking = false;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkOpenOrder);
  } else {
    checkOpenOrder();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkOpenOrder();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) checkOpenOrder();
  });
})();
