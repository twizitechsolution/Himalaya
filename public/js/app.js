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
