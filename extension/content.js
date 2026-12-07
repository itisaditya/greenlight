// Greenlight content script: finds posts, judges them for the active mode, adds a traffic signal.
// Read-only: never clicks, likes, follows or opens anything.
(function () {
  const { judgeForMode, judgeShort } = globalThis.GreenlightModes;
  const ICON = { green: '🟢', yellow: '🟡', red: '🔴' };
  const WORD = { green: 'Worth it', yellow: 'Skim', red: 'Distraction' };
  const results = new Map(); // post element -> result
  let settings = { mode: 'career' };
  const store = chrome.storage.sync || chrome.storage.local;

  const SITES = [
    { host: /linkedin\.com$/, fallbackText: true, post: 'div.feed-shared-update-v2, div[data-urn^="urn:li:activity"], [data-urn*="urn:li:activity"], li.feed-item, .feed-item',
      text: '.update-components-text, .feed-shared-inline-show-more-text, .feed-shared-text' },
    { host: /(^|\.)x\.com$|twitter\.com$/, post: 'article[data-testid="tweet"]', text: '[data-testid="tweetText"]' },
    { host: /reddit\.com$/, post: 'shreddit-post, div[data-testid="post-container"]', text: '[slot="text-body"], [data-click-id="text"], h1, h3' },
    { host: /youtube\.com$/, short: true, // Shorts player, Shorts shelf on home, Shorts tab
      post: 'ytd-reel-video-renderer, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytd-rich-item-renderer:has(a[href^="/shorts/"])',
      text: 'yt-shorts-video-title-view-model, h2, h3, #video-title, .shortsLockupViewModelHostMetadataTitle, a[href^="/shorts/"][title]' },
    { host: /^$/, post: '.post', text: '.post-text' }, // local test feed
  ];
  const site = SITES.find(s => s.host.test(location.hostname)) ||
    (document.querySelector('.post .post-text') ? SITES.find(s => s.post === '.post') : null);

  function badge(r) {
    const el = document.createElement('div');
    el.className = `gl-badge gl-${r.signal}`;
    el.textContent = `${ICON[r.signal]} ${WORD[r.signal]}`;
    el.title = [`Mode: ${r.mode}`, ...r.reasons, ...r.giveaways.map(g => '• ' + g)].join('\n');
    return el;
  }

  function textOf(post) {
    const t = post.querySelector(site.text);
    if (t) return t.innerText || t.getAttribute('title') || '';
    return site.fallbackText ? post.innerText.slice(0, 3000) : '';
  }

  function mark(post) {
    const text = textOf(post);
    if (!text.trim()) return;
    post.querySelectorAll(':scope > .gl-badge').forEach(b => b.remove());
    const r = site.short ? judgeShort(text, settings) : judgeForMode(text, settings);
    results.set(post, { ...r, preview: text.trim().slice(0, 140) });
    post.classList.add('gl-post');
    post.dataset.glDone = '1';
    post.prepend(badge(r));
  }

  function scanPosts() {
    document.querySelectorAll(site.post).forEach(post => {
      if (post.dataset.glDone || post.parentElement?.closest('[data-gl-done]')) return;
      mark(post);
    });
  }

  function rescanAll() { results.forEach((_, post) => post.isConnected ? mark(post) : results.delete(post)); scanPosts(); }

  let pageResult = null;
  function scanPage() {
    document.querySelectorAll('.gl-page').forEach(b => b.remove());
    const main = document.querySelector('article') || document.querySelector('main') || document.body;
    const text = main ? main.innerText : '';
    if ((text.match(/\S+/g) || []).length < 80) return (pageResult = null);
    pageResult = judgeForMode(text, settings);
    const el = badge(pageResult);
    el.classList.add('gl-page');
    document.body.appendChild(el);
  }

  function run() { site ? rescanAll() : scanPage(); }

  store.get('settings', ({ settings: s }) => {
    if (s) settings = s;
    run();
    if (site) new MutationObserver(scanPosts).observe(document.body, { childList: true, subtree: true });
  });
  chrome.storage.onChanged.addListener(ch => { if (ch.settings) { settings = ch.settings.newValue; run(); } });

  // ---- Shorts player: judge the current Short from the page title (works on desktop and m.youtube.com) ----
  const shortsSeen = []; // most recent first
  let lastHref = '';
  function shortsTick() {
    if (!/youtube\.com$/.test(location.hostname) || !location.pathname.startsWith('/shorts/')) return;
    if (location.href === lastHref) return;
    lastHref = location.href;
    setTimeout(() => {
      const title = document.title.replace(/\s*-\s*YouTube\s*$/, '').trim();
      if (!title || title === 'YouTube') return;
      const r = judgeShort(title, settings);
      shortsSeen.unshift({ ...r, preview: title.slice(0, 140), words: 0, short: true });
      shortsSeen.length = Math.min(shortsSeen.length, 50);
      let el = document.querySelector('.gl-shortlabel');
      if (!el) { el = document.createElement('div'); document.body.appendChild(el); }
      el.className = `gl-shortlabel gl-${r.signal}`;
      el.textContent = `${ICON[r.signal]} ${WORD[r.signal]} · ${r.reasons[0]}`;
    }, 900);
  }
  setInterval(shortsTick, 700);

  globalThis.__gl = {
    site, ICON, WORD,
    getSettings: () => settings,
    setSettings: s => { settings = s; store.set({ settings: s }); run(); },
    posts: () => [...results.entries()].filter(([el]) => el.isConnected)
      .map(([el, r]) => ({ ...r, short: !!site?.short, top: el.getBoundingClientRect().top })),
    shorts: () => shortsSeen,
  };

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.type !== 'gl-report') return;
    const posts = [...results.entries()].filter(([el]) => el.isConnected).map(([el, r]) => ({
      signal: r.signal, reasons: r.reasons, giveaways: r.giveaways, preview: r.preview,
      words: r.words, short: !!site.short, top: el.getBoundingClientRect().top }));
    reply({ mode: site ? 'feed' : 'page', posts, page: pageResult });
  });
})();
