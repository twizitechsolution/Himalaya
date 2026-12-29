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
      .hp-ov{position:fixed;inset:0;background:rgba(1,38,35,0.62);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);z-index:1150;display:none;align-items:center;justify-content:center;padding:18px;font-family:'Plus Jakarta Sans',sans-serif;}
      .hp-ov.open{display:flex;}
      .hp-card{width:100%;max-width:368px;background:#FFFFFF;border-radius:22px;overflow:hidden;border:1px solid #DFE9E7;box-shadow:0 24px 55px rgba(1,30,28,0.36);}
      .hp-head{background:linear-gradient(135deg,#012E2B 0%,#005F5A 100%);color:#fff;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px;}
      .hp-brand{display:flex;align-items:center;gap:10px;}
      .hp-brand img{width:34px;height:34px;border-radius:10px;object-fit:cover;border:1.5px solid rgba(255,255,255,0.35);}
      .hp-title{font-size:14.5px;font-weight:800;line-height:1.2;}
      .hp-sub{font-size:11px;color:#FCD9B6;font-weight:600;}
      .hp-timer{background:linear-gradient(135deg,#F58220,#D96B0F);color:#fff;font-size:12px;font-weight:800;padding:5px 10px;border-radius:999px;font-variant-numeric:tabular-nums;white-space:nowrap;}
      .hp-body{padding:16px 16px 14px;}
      .hp-box{background:#F3F8F7;border:1px solid #DCE8E6;border-radius:14px;padding:12px 13px;display:flex;flex-direction:column;gap:8px;}
      .hp-row{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12.8px;}
      .hp-row span{color:#52706D;font-weight:600;}
      .hp-row strong{color:#0F2928;font-weight:800;}
      .hp-amt{color:#005F5A !important;font-size:16px !important;}
      .hp-tip{margin-top:11px;font-size:12px;color:#475569;line-height:1.45;text-align:center;}
      .hp-actions{display:grid;grid-template-columns:1fr 1.35fr;gap:9px;padding:0 16px 16px;}
      .hp-btn{height:44px;border-radius:12px;font-family:inherit;font-size:13px;font-weight:800;cursor:pointer;border:0;display:flex;align-items:center;justify-content:center;gap:6px;}
      .hp-btn:disabled{opacity:0.65;cursor:wait;}
      .hp-btn-cancel{background:#F1F5F4;color:#334155;border:1px solid #CBD5D3;}
      .hp-btn-pay{background:linear-gradient(135deg,#012E2B 0%,#005F5A 100%);color:#fff;box-shadow:0 6px 16px rgba(0,95,90,0.25);}
      .hp-warn-ico{width:50px;height:50px;border-radius:16px;background:#FFF3E8;color:#D96B0F;border:1px solid #FCD9B6;margin:0 auto 10px;display:flex;align-items:center;justify-content:center;font-size:22px;}
      .hp-btn-danger{background:#DC2626;color:#fff;}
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
              <div>
                <div class="hp-title">Pending Recharge</div>
                <div class="hp-sub">Complete or cancel order</div>
              </div>
            </div>
            <span class="hp-timer" id="hpTimer">--:--</span>
          </div>
          <div class="hp-body">
            <div class="hp-box">
              <div class="hp-row"><span>Order ID</span><strong id="hpOrderId">-</strong></div>
              <div class="hp-row"><span>Amount</span><strong class="hp-amt" id="hpAmount">₹0.00</strong></div>
              <div class="hp-row"><span>Status</span><strong style="color:#D96B0F;">Awaiting Payment</strong></div>
            </div>
            <div class="hp-tip">If you already paid, tap <strong>I Have Paid</strong> to open the checkout page &amp; submit your UTR or verify status.</div>
          </div>
          <div class="hp-actions">
            <button type="button" class="hp-btn hp-btn-cancel" id="hpCancelBtn">Cancel Order</button>
            <button type="button" class="hp-btn hp-btn-pay" id="hpPayBtn"><i class="fa-solid fa-circle-check"></i> I Have Paid</button>
          </div>
        </div>
      </div>

      <div class="hp-ov" id="hPendingCancelOverlay" style="z-index:1160;">
        <div class="hp-card">
          <div class="hp-body" style="text-align:center;padding:22px 18px 16px;">
            <div class="hp-warn-ico"><i class="fa-solid fa-triangle-exclamation"></i></div>
            <div style="font-size:16.5px;font-weight:800;color:#0F2928;">Cancel This Order?</div>
            <div style="font-size:12.8px;color:#52706D;margin-top:6px;line-height:1.5;">
              Do <strong>not</strong> cancel if you have already completed the UPI payment. Cancelling will close this pending reminder.
            </div>
          </div>
          <div class="hp-actions">
            <button type="button" class="hp-btn hp-btn-danger" id="hpConfirmCancelBtn">Confirm Cancel</button>
            <button type="button" class="hp-btn hp-btn-pay" id="hpKeepPayBtn">I Have Paid</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    document.getElementById('hpCancelBtn').addEventListener('click', () => {
      document.getElementById('hPendingCancelOverlay').classList.add('open');
    });
    document.getElementById('hpKeepPayBtn').addEventListener('click', () => {
      document.getElementById('hPendingCancelOverlay').classList.remove('open');
      handleContinuePaid();
    });
    document.getElementById('hpPayBtn').addEventListener('click', handleContinuePaid);
    document.getElementById('hpConfirmCancelBtn').addEventListener('click', handleConfirmCancel);
  }

  function closeAll() {
    clearInterval(tickTimer);
    tickTimer = null;
    currentOrder = null;
    const o1 = document.getElementById('hPendingOverlay');
    const o2 = document.getElementById('hPendingCancelOverlay');
    if (o1) o1.classList.remove('open');
    if (o2) o2.classList.remove('open');
  }

  function showPopup(order) {
    ensureDom();
    currentOrder = order;
    remainingSec = Number(order.remaining_sec || 0);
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
