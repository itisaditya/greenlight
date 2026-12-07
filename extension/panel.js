const { MODES } = globalThis.GreenlightModes;
const ICON = { green: '🟢', yellow: '🟡', red: '🔴' };
const $ = id => document.getElementById(id);
const esc = s => (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let settings = { mode: 'career', segments: {}, hide: {} };
let budget = 5; // minutes the user says they have
const readSecs = w => Math.max(5, Math.round((w || 0) / 220 * 60)); // ~220 words per minute
const fmt = s => s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's';

function drawBudget() {
  const b = $('budget'); b.innerHTML = '';
  [2, 5, 10, 15].forEach(m => b.appendChild(chip(m + ' min', budget === m ? 'on' : '', () => { budget = m; drawBudget(); refresh(); })));
}

function drawNext(posts) {
  // The next 10 posts from where you are on the page.
  const next = posts.filter(p => p.top > -50).sort((a, b) => a.top - b.top).slice(0, 10);
  if (!next.length) { $('next').innerHTML = '<span class="empty">Scroll a little so Greenlight can see the posts ahead.</span>'; return; }
  const c = { green: 0, yellow: 0, red: 0 }; next.forEach(p => c[p.signal]++);
  const worth = next.filter(p => p.signal === 'green'), skim = next.filter(p => p.signal === 'yellow');
  const worthT = worth.reduce((t, p) => t + (p.short ? 30 : readSecs(p.words)), 0); // a Short ≈ 30s
  const skimT = skim.length * 5;
  const fits = worthT + skimT <= budget * 60;
  $('next').innerHTML = `<div class="big">Next ${next.length}: ${c.green} worth it, ${c.red} distraction</div>
    <div class="small">🟢 ${c.green} · 🟡 ${c.yellow} · 🔴 ${c.red} · real reading ≈ ${fmt(worthT)}${skimT ? ', skims ≈ ' + fmt(skimT) : ''}.
    ${fits ? 'Fits in your ' + budget + ' min.' : 'More than your ' + budget + ' min: read the greens only.'}</div>`;
}

function save() { chrome.storage.sync.set({ settings }); drawControls(); setTimeout(refresh, 300); }

function chip(text, cls, onclick) {
  const b = document.createElement('button');
  b.className = 'chip ' + cls; b.textContent = text;
  if (onclick) b.onclick = onclick;
  return b;
}

function drawControls() {
  const modes = $('modes'); modes.innerHTML = '';
  for (const [key, m] of Object.entries(MODES)) {
    if (!m.ready) { modes.appendChild(chip(m.label + ' · soon', 'soon')); continue; }
    modes.appendChild(chip(m.label, settings.mode === key ? 'on' : '', () => { settings.mode = key; save(); }));
  }
  const m = MODES[settings.mode], segs = $('segs'); segs.innerHTML = '';
  const toggle = (kind, k, def) => {
    settings[kind] = settings[kind] || {}; settings[kind][settings.mode] = settings[kind][settings.mode] || {};
    const cur = settings[kind][settings.mode][k]; settings[kind][settings.mode][k] = !(cur === undefined ? def : cur); save();
  };
  const state = (kind, k, def) => { const v = settings[kind]?.[settings.mode]?.[k]; return v === undefined ? def : v; };
  for (const [k, s] of Object.entries(m.segments)) segs.appendChild(chip(s.label, state('segments', k, s.on) ? '' : 'off', () => toggle('segments', k, s.on)));
  for (const [k, s] of Object.entries(m.hide)) segs.appendChild(chip(s.label, state('hide', k, s.on) ? '' : 'off', () => toggle('hide', k, s.on)));
  $('seglabel').style.display = segs.children.length ? '' : 'none';
}

async function refresh() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  chrome.tabs.sendMessage(tab.id, { type: 'gl-report' }, report => {
    const out = $('out');
    if (chrome.runtime.lastError || !report) { out.innerHTML = '<p class="empty">Nothing to judge here yet. Reload the page once after installing.</p>'; return; }
    if (report.mode === 'page') {
      const r = report.page;
      out.innerHTML = r ? `<div class="item"><b>${ICON[r.signal]} This page</b><div class="why">${esc(r.reasons.join(' · '))}</div>
        ${r.giveaways.length ? '<ul>' + r.giveaways.map(g => `<li>${esc(g)}</li>`).join('') + '</ul>' : ''}</div>`
        : '<p class="empty">Not enough text on this page to judge.</p>';
      return;
    }
    drawNext(report.posts);
    const c = { green: 0, yellow: 0, red: 0 }; report.posts.forEach(p => c[p.signal]++);
    const order = ['green', 'yellow', 'red'];
    out.innerHTML = `<div class="counts">🟢 ${c.green} &nbsp; 🟡 ${c.yellow} &nbsp; 🔴 ${c.red}</div>` +
      report.posts.sort((a, b) => order.indexOf(a.signal) - order.indexOf(b.signal)).map(p =>
        `<div class="item"><b>${ICON[p.signal]}</b> ${esc(p.preview)}…<div class="why">${esc(p.reasons.join(' · '))}</div>
        ${p.giveaways.length ? '<ul>' + p.giveaways.map(g => `<li>${esc(g)}</li>`).join('') + '</ul>' : ''}</div>`).join('');
  });
}

chrome.storage.sync.get('settings', ({ settings: s }) => { if (s) settings = { segments: {}, hide: {}, ...s }; drawControls(); drawBudget(); refresh(); });
setInterval(refresh, 2000); // follows you as you scroll
$('refresh').onclick = refresh;
