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

      /* Order Not Completed Modal (Exact Clean Reference Layout + Himalaya Brand Colors) */
      .hp-ov {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.48);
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
        max-width: 344px;
        background: #FFFFFF;
        border-radius: 20px;
        padding: 22px 20px 18px;
        box-shadow: 0 18px 40px rgba(15, 23, 42, 0.2);
        text-align: center;
        transform: translateY(10px) scale(0.97);
        transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .hp-ov.open .hp-card {
        transform: translateY(0) scale(1);
      }
      .hp-on-title {
        font-size: 18px;
        font-weight: 800;
        color: #111827;
        margin-bottom: 4px;
        letter-spacing: -0.01em;
      }
      .hp-on-sub {
        font-size: 13px;
        color: #6B7280;
        line-height: 1.4;
        margin-bottom: 16px;
      }
      .hp-info-box {
        background: #F4F7F6;
        border: 1px solid #E5ECEA;
        border-radius: 12px;
        padding: 12px 14px;
        text-align: left;
        margin-bottom: 16px;
      }
      .hp-info-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-bottom: 10px;
        border-bottom: 1px solid #E3EAE8;
      }
      .hp-info-lbl {
        font-size: 11.5px;
        color: #6B7280;
        font-weight: 500;
        margin-bottom: 2px;
      }
      .hp-info-num {
        font-size: 12.5px;
        font-weight: 700;
        color: #1F2937;
        word-break: break-all;
      }
      .hp-copy-btn {
        border: 0;
        background: transparent;
        color: #005F5A;
        cursor: pointer;
        padding: 5px;
        border-radius: 6px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        font-size: 15px;
      }
      .hp-copy-btn:active { background: #E4EFED; }
      .hp-info-bot {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 10px;
        padding-top: 10px;
      }
      .hp-amt {
        font-size: 17px;
        font-weight: 800;
        color: #111827;
        letter-spacing: -0.01em;
      }
      .hp-clock {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        color: #DC2626;
        font-size: 13px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
      .hp-stack {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .hp-act-btn {
        width: 100%;
        border: 0;
        border-radius: 12px;
        padding: 10px 14px;
        cursor: pointer;
        font-family: inherit;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 1px;
        transition: opacity 0.15s ease, transform 0.12s ease;
      }
      .hp-act-btn:active { transform: scale(0.99); opacity: 0.92; }
      .hp-act-btn:disabled { opacity: 0.65; cursor: wait; }
      .hp-act-main { font-size: 14px; font-weight: 700; line-height: 1.25; }
      .hp-act-sub { font-size: 11px; font-weight: 500; opacity: 0.88; line-height: 1.2; }
      .hp-act-primary {
        background: linear-gradient(135deg, #005F5A 0%, #007A72 100%);
        color: #FFFFFF;
        box-shadow: 0 6px 14px rgba(0, 95, 90, 0.22);
      }
      .hp-act-soft {
        background: #EBF4F3;
        color: #005F5A;
      }
      .hp-cancel-line {
        margin-top: 14px;
        font-size: 12.5px;
        color: #6B7280;
      }
      .hp-cancel-link {
        border: 0;
        background: transparent;
        color: #D96B0F;
        font-weight: 700;
        font-family: inherit;
        font-size: 12.5px;
        cursor: pointer;
        padding: 2px 4px;
      }

      /* Smooth Cancel Reason Bottom Sheet (Exact Reference Layout) */
      .hp-sheet-ov {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.45);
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
        padding: 16px 18px 20px;
        box-shadow: 0 -10px 30px rgba(15, 23, 42, 0.16);
        transform: translateY(100%);
        transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .hp-sheet-ov.open .hp-sheet {
        transform: translateY(0);
      }
      .hp-warn-banner {
        background: #FFF4EC;
        color: #4B2E1E;
        border-radius: 10px;
        padding: 10px 12px;
        font-size: 12.5px;
        line-height: 1.45;
        font-weight: 500;
        margin-bottom: 10px;
      }
      .hp-reasons {
        display: flex;
        flex-direction: column;
        margin-bottom: 12px;
      }
      .hp-reason-item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 12px 2px;
        border-bottom: 1px solid #F1F5F4;
        font-size: 13.5px;
        color: #1F2937;
        font-weight: 500;
        cursor: pointer;
      }
      .hp-reason-item:last-child { border-bottom: 0; }
      .hp-reason-item input[type="radio"] {
        accent-color: #005F5A;
        width: 17px;
        height: 17px;
        margin: 0;
        flex-shrink: 0;
      }
      .hp-reason-note {
        width: 100%;
        height: 68px;
        border: 1px solid #D9E2E0;
        border-radius: 10px;
        padding: 10px 12px;
        font-family: inherit;
        font-size: 13px;
        color: #1F2937;
        resize: none;
        outline: none;
        margin-bottom: 14px;
        background: #FAFBFB;
      }
      .hp-reason-note:focus { border-color: #005F5A; background: #FFFFFF; }
      .hp-sheet-actions {
        display: grid;
        grid-template-columns: 0.9fr 1.3fr;
        gap: 10px;
      }
      .hp-btn-sheet {
        height: 44px;
        border-radius: 10px;
        font-family: inherit;
        font-size: 13.5px;
        font-weight: 700;
        cursor: pointer;
        border: 1px solid transparent;
      }
      .hp-btn-sheet-keep {
        background: #FFFFFF;
        color: #111827;
        border-color: #D5DFDD;
      }
      .hp-btn-sheet-confirm {
        background: linear-gradient(135deg, #005F5A 0%, #007A72 100%);
        color: #FFFFFF;
      }
      .hp-btn-sheet-confirm:disabled { opacity: 0.65; cursor: wait; }
    `;
    document.head.appendChild(style);
  }

  function ensureDom() {
    ensureStyles();
    if (document.getElementById('hPendingOverlay')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="hp-ov" id="hPendingOverlay">
        <div class="hp-card" role="dialog" aria-modal="true">
          <div class="hp-on-title">Order not completed</div>
          <div class="hp-on-sub">Complete this deposit before starting another.</div>
          <div class="hp-info-box">
            <div class="hp-info-top">
              <div>
                <div class="hp-info-lbl">Order number</div>
                <div class="hp-info-num" id="hpOrderId">-</div>
              </div>
              <button type="button" class="hp-copy-btn" id="hpCopyBtn" title="Copy Order ID">
                <i class="fa-regular fa-copy"></i>
              </button>
            </div>
            <div class="hp-info-bot">
              <div>
                <div class="hp-info-lbl">Deposit amount</div>
                <div class="hp-amt" id="hpAmount">₹0.00</div>
              </div>
              <div class="hp-clock"><i class="fa-regular fa-clock"></i> <span id="hpTimer">--:--</span></div>
            </div>
          </div>
          <div class="hp-stack">
            <button type="button" class="hp-act-btn hp-act-primary" id="hpContinueBtn">
              <span class="hp-act-main">Continue payment</span>
              <span class="hp-act-sub">I haven't paid yet</span>
            </button>
            <button type="button" class="hp-act-btn hp-act-soft" id="hpUtrBtn">
              <span class="hp-act-main">Enter UTR</span>
              <span class="hp-act-sub">I've already paid</span>
            </button>
          </div>
          <div class="hp-cancel-line">
            Changed your mind? <button type="button" class="hp-cancel-link" id="hpCancelBtn">Cancel order</button>
          </div>
        </div>
      </div>

      <div class="hp-sheet-ov" id="hPendingCancelOverlay">
        <div class="hp-sheet" role="dialog" aria-modal="true">
          <div class="hp-warn-banner">
            If you've already paid, don't cancel. Enter your UTR to confirm the payment.
          </div>
          <div class="hp-reasons" id="hpReasonsList">
            <label class="hp-reason-item"><input type="radio" name="hp_cancel_reason" value="I don't want to continue payment" checked /><span>I don't want to continue payment</span></label>
            <label class="hp-reason-item"><input type="radio" name="hp_cancel_reason" value="Want to use another payment method" /><span>Want to use another payment method</span></label>
            <label class="hp-reason-item"><input type="radio" name="hp_cancel_reason" value="Bank system is under maintenance" /><span>Bank system is under maintenance</span></label>
            <label class="hp-reason-item"><input type="radio" name="hp_cancel_reason" value="UPI payment error" /><span>UPI payment error</span></label>
            <label class="hp-reason-item"><input type="radio" name="hp_cancel_reason" value="Other reasons" /><span>Other reasons</span></label>
          </div>
          <textarea class="hp-reason-note" id="hpCancelNote" placeholder="Tell us why you're cancelling"></textarea>
          <div class="hp-sheet-actions">
            <button type="button" class="hp-btn-sheet hp-btn-sheet-keep" id="hpKeepPayBtn">I have paid</button>
            <button type="button" class="hp-btn-sheet hp-btn-sheet-confirm" id="hpConfirmCancelBtn">Confirm cancellation</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    const cancelOverlay = document.getElementById('hPendingCancelOverlay');
    cancelOverlay.addEventListener('click', (e) => {
      if (e.target === cancelOverlay) cancelOverlay.classList.remove('open');
    });
    document.getElementById('hpCopyBtn').addEventListener('click', () => {
      const txt = document.getElementById('hpOrderId').textContent || '';
      if (navigator.clipboard && txt) {
        navigator.clipboard.writeText(txt).then(() => Gritzo.toast('Order number copied!')).catch(() => {});
      }
    });
    document.getElementById('hpCancelBtn').addEventListener('click', () => {
      cancelOverlay.classList.add('open');
    });
    document.getElementById('hpKeepPayBtn').addEventListener('click', () => {
      cancelOverlay.classList.remove('open');
      openUtrOnly();
    });
    document.getElementById('hpContinueBtn').addEventListener('click', openCheckout);
    document.getElementById('hpUtrBtn').addEventListener('click', openUtrOnly);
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

  function openCheckout() {
    if (!currentOrder) return;
    const url =
      (currentOrder.pay_url && String(currentOrder.pay_url).trim()) ||
      currentOrder.checkout_url ||
      `/app/pay?mch=${encodeURIComponent(currentOrder.mch_order_no)}&mode=utr`;
    window.location.href = url;
  }

  function openUtrOnly() {
    if (!currentOrder) return;
    const url = currentOrder.utr_url || `/app/pay?mch=${encodeURIComponent(currentOrder.mch_order_no)}&mode=utr`;
    window.location.href = url;
  }

  async function handleConfirmCancel() {
    if (!currentOrder) return;
    const btn = document.getElementById('hpConfirmCancelBtn');
    const selected = document.querySelector('input[name="hp_cancel_reason"]:checked');
    const reason = selected ? selected.value : "I don't want to continue payment";
    const note = (document.getElementById('hpCancelNote')?.value || '').trim();
    btn.disabled = true;
    try {
      const res = await Gritzo.api('/api/recharge/open-order/cancel', {
        method: 'POST',
        body: JSON.stringify({ id: currentOrder.id, is_gwb: currentOrder.is_gwb, reason, note }),
      });
      if (res.ok) {
        Gritzo.toast('Order cancelled.');
        const noteEl = document.getElementById('hpCancelNote');
        if (noteEl) noteEl.value = '';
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
