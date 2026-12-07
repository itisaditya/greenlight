// Floating forecast bar: "Next 10: 3 worth it, 6 distraction". Works on phones (Firefox) and desktop.
(function () {
  const gl = globalThis.__gl;
  if (!gl || !gl.site) return;
  const { MODES } = globalThis.GreenlightModes;
  let budget = 5;
  const readSecs = w => Math.max(5, Math.round((w || 0) / 220 * 60));
  const fmt = s => s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's';

  const bar = document.createElement('div');
  bar.className = 'gl-bar';
  bar.innerHTML = '<div class="gl-head"><div><div class="gl-main">🚦 Greenlight</div><div class="gl-sub">Scroll a little…</div></div><div>⚙︎</div></div><div class="gl-body"></div>';
  document.body.appendChild(bar);
  bar.querySelector('.gl-head').onclick = () => { bar.classList.toggle('open'); drawBody(); };

  function btn(label, on, fn) { const b = document.createElement('button'); b.textContent = label; if (on) b.className = 'on'; b.onclick = fn; return b; }

  function drawBody() {
    const body = bar.querySelector('.gl-body'); body.innerHTML = '';
    const s = gl.getSettings();
    const l1 = document.createElement('div'); l1.className = 'gl-lbl'; l1.textContent = 'Mode'; body.appendChild(l1);
    const c1 = document.createElement('div'); c1.className = 'gl-chips';
    Object.entries(MODES).filter(([, m]) => m.ready).forEach(([k, m]) =>
      c1.appendChild(btn(m.label, s.mode === k, () => { gl.setSettings({ ...s, mode: k }); drawBody(); update(); })));
    body.appendChild(c1);
    const l2 = document.createElement('div'); l2.className = 'gl-lbl'; l2.textContent = 'How much time do you have?'; body.appendChild(l2);
    const c2 = document.createElement('div'); c2.className = 'gl-chips';
    [2, 5, 10, 15].forEach(m => c2.appendChild(btn(m + ' min', budget === m, () => { budget = m; drawBody(); update(); })));
    body.appendChild(c2);
  }

  function update() {
    const main = bar.querySelector('.gl-main'), sub = bar.querySelector('.gl-sub');
    const onShorts = location.pathname.startsWith('/shorts/');
    if (onShorts) {
      const last = gl.shorts().slice(0, 10);
      if (!last.length) { main.textContent = '🚦 Greenlight · Shorts'; sub.textContent = 'Swipe once to start judging.'; return; }
      const c = { green: 0, yellow: 0, red: 0 }; last.forEach(x => c[x.signal]++);
      main.textContent = `Last ${last.length} Shorts: ${c.green} worth it, ${c.red} distraction`;
      sub.textContent = `🟢 ${c.green} · 🟡 ${c.yellow} · 🔴 ${c.red}`;
      return;
    }
    const next = gl.posts().filter(p => p.top > -50).sort((a, b) => a.top - b.top).slice(0, 10);
    if (!next.length) { main.textContent = '🚦 Greenlight'; sub.textContent = 'Scroll a little so I can see what’s ahead.'; return; }
    const c = { green: 0, yellow: 0, red: 0 }; next.forEach(p => c[p.signal]++);
    const worthT = next.filter(p => p.signal === 'green').reduce((t, p) => t + (p.short ? 30 : readSecs(p.words)), 0);
    main.textContent = `Next ${next.length}: ${c.green} worth it, ${c.red} distraction`;
    sub.textContent = `🟢 ${c.green} · 🟡 ${c.yellow} · 🔴 ${c.red} · real reading ≈ ${fmt(worthT)}` +
      (worthT <= budget * 60 ? ` · fits your ${budget} min` : ` · over ${budget} min: greens only`);
  }
  setInterval(update, 1500);
  update();
})();
