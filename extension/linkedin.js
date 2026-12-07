// Greenlight for LinkedIn, v0.8.
// One idea: your feed shows what you came for, and everything else gets out of the way.
// Reads feed posts only. Runs entirely in your browser. Nothing leaves the page.
(function () {
  if (window.__glLinkedIn) return;
  window.__glLinkedIn = true;
  const judge = globalThis.GreenlightEngine.judge;

  // ---------- Storage: extension storage, else localStorage (demo page) ----------
  const ext = globalThis.chrome?.storage?.local;
  const store = {
    get(cb) {
      try {
        if (ext) return ext.get('glLinkedIn8', r => cb(r?.glLinkedIn8));
        cb(JSON.parse(localStorage.getItem('glLinkedIn8') || 'null'));
      } catch (e) { cb(null); }
    },
    set(v) { try { ext ? ext.set({ glLinkedIn8: v }) : localStorage.setItem('glLinkedIn8', JSON.stringify(v)); } catch (e) {} },
  };

  // purpose: 'jobs' | 'people' | 'words'
  let state = { purpose: null, want: '', learned: {} };
  const save = () => store.set(state);
  let asking = false;

  const JOB_RE = /\b(hiring|we'?re hiring|open (role|position)s?|openings?|vacanc\w*|job (opening|alert|post)|apply (here|now|via|at)|send (your )?(cv|resume)|referrals?|\bjd\b|lpa|ctc|notice period|years? of experience|walk-?in|internship|careers? (page|link)|open roles)\b/i;
  const CITIES = /\b(bangalore|bengaluru|mumbai|pune|hyderabad|chennai|delhi|new delhi|gurgaon|gurugram|noida|kolkata|kochi|ahmedabad|jaipur|chandigarh|indore|remote|hybrid)\b/gi;

  // ---------- Feed posts only ----------
  function feedPosts() {
    const out = new Set();
    document.querySelectorAll('main [role="listitem"]').forEach(li => {
      if (li.querySelector('[data-testid="expandable-text-box"]') ||
          li.querySelector('button[aria-label*="React" i], button[aria-label*="Like" i]')) out.add(li);
    });
    document.querySelectorAll('main div.feed-shared-update-v2').forEach(el => out.add(el));
    return [...out].filter(el => !el.closest('aside, header, nav, [role="dialog"]'));
  }
  function postText(el) {
    const box = el.querySelector('[data-testid="expandable-text-box"], .update-components-text, .feed-shared-text');
    return (box ? box.innerText : '').trim();
  }

  // ---------- Reading ----------
  function catchLine(text) {
    const asks = [];
    if (/comment\s+["“']?[\w-]{1,20}["”']?|drop (a|an|your) ["“']?\w+|type ["“']?\w+["”']? (below|in the comments)/i.test(text)) asks.push('a comment');
    if (/\bfollow (me|for more|\w+ for)|must be following|make sure (you'?re|you are) following/i.test(text)) asks.push('a follow');
    if (/\b(repost|reshare)\b|♻️/i.test(text)) asks.push('a repost');
    if (!asks.length) return null;
    let prize = (text.match(/\b(pdf|guide|template|checklist|roadmap|notes|cheat ?sheet|e-?book|playbook|resources?|course)\b/i) || [])[0];
    if (prize) prize = /^pdf$/i.test(prize) ? 'PDF' : prize.toLowerCase();
    if (!prize) return null; // only worth saying when something is being held back
    let line = 'Wants ' + joinAnd(asks) + ' before you get the ' + prize + '.';
    if (/\bfree\b/i.test(text)) line += ' "Free" posts like this often lead to a paid course.';
    return line;
  }
  const joinAnd = a => a.length < 2 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

  function job(text) {
    if (!JOB_RE.test(text)) return null;
    const rm = text.match(/\b((?:(?:senior|junior|lead|staff|principal|associate)\s+)?(?:[a-z]+\s+){0,2}?(?:engineer|developer|writer|designer|analyst|manager|intern|specialist|scientist|architect|consultant|recruiter|editor|marketer))s?\b/i);
    const role = rm ? rm[1].replace(/^(a|an|the|hire|hiring|for|with|our)\s+/i, '').replace(/\b\w/g, c => c.toUpperCase()) : null;
    const place = [...new Set((text.match(CITIES) || []).map(c => c[0].toUpperCase() + c.slice(1).toLowerCase()))].slice(0, 2).join(' · ');
    const pay = (text.match(/\d+(?:\.\d+)?\s?[–-]\s?\d+(?:\.\d+)?\s?(?:LPA|L)\b|\d+(?:\.\d+)?\s?LPA\b|₹\s?[\d,.]+\s?(?:L|lakh|k|K)?(?:\s?[–-]\s?₹?\s?[\d,.]+\s?(?:L|lakh|k|K)?)?|\$\s?\d+k(?:\s?[–-]\s?\$?\d+k)?/i) || [])[0];
    const exp = (text.match(/\d+\s?(?:[–-]\s?\d+\s?)?\+?\s?(?:yrs?|years?)/i) || [])[0];
    const url = ((text.match(/https?:\/\/\S+/) || [])[0] || '').replace(/[).,]+$/, '');
    const mail = (text.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [])[0];
    return { parts: [role, place, pay, exp].filter(Boolean), url, mail };
  }

  const wantWords = () => state.want.split(/[,;]+|\s+in\s+|\s+at\s+/i).map(w => w.trim()).filter(w => w.length > 1);
  const matches = text => wantWords().filter(w => text.toLowerCase().includes(w.toLowerCase()));

  function keywords(text) {
    const stop = /^(this|that|with|from|have|your|about|they|their|there|will|would|what|when|which|were|been|more|than|into|just|like|also|some|only|very)$/;
    const c = {};
    (text.toLowerCase().match(/[a-z][a-z+#.]{3,}/g) || []).forEach(w => { if (!stop.test(w)) c[w] = (c[w] || 0) + 1; });
    return Object.keys(c).sort((a, b) => c[b] - c[a]).slice(0, 6);
  }

  // Returns { show: 'good'|'plain'|'fold', why, job, fits, catch }
  function read(text) {
    const j = judge(text);
    const k = catchLine(text);
    const jb = job(text);
    const L = state.learned[state.purpose] || {};
    const nudge = keywords(text).reduce((s, w) => s + (L[w] || 0), 0);
    const fits = jb ? matches(text) : [];

    if (state.purpose === 'jobs') {
      if (!jb) return { show: 'fold', why: 'not a job', catch: k };
      return { show: 'good', job: jb, fits, catch: k };
    }
    if (state.purpose === 'words' && !matches(text).length && nudge < 2) return { show: 'fold', why: 'not what you came for', catch: k };

    let level = j.signal;
    if (nudge >= 2) level = level === 'red' ? 'yellow' : 'green';
    if (k && level !== 'green') level = 'red';
    if (level === 'red') return { show: 'fold', why: why(j, k), catch: k };
    return { show: level === 'green' ? 'good' : 'plain', job: jb, fits, catch: k };
  }
  function why(j, k) {
    if (k) return 'bait';
    const g = j.giveaways[0];
    return g ? g.replace(/^ends with /, '').replace(/^asks for /, 'asks for ') : 'filler';
  }

  // ---------- Drawing ----------
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, fn) { const b = el('button', cls, text); b.type = 'button'; b.onclick = e => { e.preventDefault(); e.stopPropagation(); fn(e); }; return b; }

  const done = new WeakMap(); // post -> text it was read with
  function clear(post) {
    post.querySelectorAll(':scope > .gl-top, :scope > .gl-fold').forEach(n => n.remove());
    post.classList.remove('gl-good', 'gl-folded', 'gl-tucked');
    delete post.dataset.glShow;
  }

  function mark(post) {
    const text = postText(post);
    if (!text || done.get(post) === text + state.purpose + state.want) return;
    done.set(post, text + state.purpose + state.want);
    clear(post);
    const r = read(text);
    post.dataset.glShow = r.show;
    post.dataset.glWhy = r.why || '';
    if (r.show === 'good') post.classList.add('gl-good');

    if (r.show === 'fold' && !post.dataset.glOpened) {
      post.classList.add('gl-folded');
      return; // the fold row is drawn by group(), so runs of folded posts read as one line
    }
    const top = el('div', 'gl-top');
    if (r.job && r.job.parts.length) {
      const line = el('div', 'gl-job');
      line.append(el('span', 'gl-job-text', r.job.parts.join('  ·  ')));
      if (r.fits.length) line.append(el('span', 'gl-fits', 'Fits you'));
      const href = r.job.url || (r.job.mail ? 'mailto:' + r.job.mail : '');
      if (href) { const a = el('a', 'gl-apply', r.job.url ? 'Apply' : 'Email CV'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; line.append(a); }
      top.append(line);
    }
    if (r.catch) top.append(el('div', 'gl-catch', r.catch));
    if (top.childNodes.length) post.prepend(top);
  }

  // Consecutive folded posts collapse into a single quiet row.
  function group() {
    const posts = feedPosts();
    posts.forEach(p => { p.querySelectorAll(':scope > .gl-fold').forEach(n => n.remove()); p.classList.remove('gl-tucked'); });
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const head = run[0];
      run.slice(1).forEach(p => p.classList.add('gl-tucked'));
      const reasons = [...new Set(run.map(p => p.dataset.glWhy).filter(Boolean))].slice(0, 3);
      const row = el('div', 'gl-fold');
      row.append(el('span', 'gl-fold-n', run.length === 1 ? '1 post folded' : run.length + ' posts folded'));
      if (reasons.length) row.append(el('span', 'gl-fold-why', reasons.join(', ')));
      const members = run.slice();
      row.append(btn('gl-fold-open', 'Show', () => {
        members.forEach(p => { p.dataset.glOpened = '1'; teach(postText(p), 1); done.delete(p); mark(p); });
        group();
      }));
      head.prepend(row);
      run = [];
    };
    posts.forEach(p => {
      if (p.classList.contains('gl-folded')) run.push(p); else flush();
    });
    flush();
    count();
  }

  // Opening something it folded is the only feedback it needs.
  function teach(text, d) {
    const k = state.purpose || 'none';
    state.learned[k] = state.learned[k] || {};
    for (const w of keywords(text)) state.learned[k][w] = Math.max(-3, Math.min(3, (state.learned[k][w] || 0) + d));
    save();
  }

  // ---------- The one question ----------
  let bar;
  function count() {
    if (!bar || asking) return;
    const n = feedPosts().filter(p => p.classList.contains('gl-folded')).length;
    const c = bar.querySelector('.gl-bar-count');
    if (c) c.textContent = n ? n + ' folded' : '';
  }

  function drawBar() {
    const first = feedPosts()[0];
    if (!first || !first.parentElement) return;
    if (!bar) bar = el('div', 'gl-bar');
    if (bar.parentElement !== first.parentElement || bar.nextElementSibling !== first) first.parentElement.insertBefore(bar, first);
    const key = (asking ? 'ask' : 'line') + state.purpose + state.want;
    if (bar.dataset.key === key) return count();
    bar.dataset.key = key;
    bar.replaceChildren();
    asking ? drawAsk() : drawLine();
  }

  function drawLine() {
    const name = { jobs: 'Finding a job', people: 'Catching up', words: 'Following' }[state.purpose];
    const line = el('div', 'gl-line');
    const label = el('span', 'gl-line-label', name);
    line.append(label);
    if (state.want) line.append(el('span', 'gl-line-want', state.want));
    line.append(el('span', 'gl-bar-count'));
    line.append(btn('gl-change', 'Change', () => { asking = true; drawBar(); }));
    bar.append(line);
    count();
  }

  function drawAsk() {
    bar.append(el('div', 'gl-ask-q', 'What are you here for?'));
    const opts = el('div', 'gl-opts');
    const pick = (p, needsWords) => btn('gl-opt' + (state.purpose === p ? ' is-on' : ''), {
      jobs: 'Find a job', people: 'Catch up with people', words: 'Something specific',
    }[p], () => {
      state.purpose = p;
      if (!needsWords) { state.want = ''; finish(); return; }
      showField(p);
    });
    opts.append(pick('jobs', true), pick('people', false), pick('words', true));
    bar.append(opts);
    if (state.purpose === 'jobs' || state.purpose === 'words') showField(state.purpose);
  }

  function showField(p) {
    bar.querySelector('.gl-field')?.remove();
    bar.querySelectorAll('.gl-opt').forEach((o, i) => o.classList.toggle('is-on', ['jobs', 'people', 'words'][i] === p));
    const f = el('form', 'gl-field');
    const input = el('input');
    input.placeholder = p === 'jobs' ? 'Which job? e.g. technical writer, Bangalore' : 'What do you care about? e.g. AI, design, startups';
    input.value = state.want;
    f.append(input, el('button', 'gl-go', 'Done'));
    f.onsubmit = e => { e.preventDefault(); state.want = input.value.trim(); finish(); };
    bar.append(f);
    setTimeout(() => input.focus(), 0);
  }

  function finish() {
    if (state.purpose === 'words' && !state.want) return;
    asking = false; save();
    feedPosts().forEach(p => { delete p.dataset.glOpened; done.delete(p); mark(p); });
    group(); drawBar();
  }

  // ---------- Run ----------
  function tick() {
    if (!window.__glDemo && !/^\/feed/.test(location.pathname)) { bar?.remove(); return; }
    if (!state.purpose) asking = true;
    drawBar();
    if (asking) return;
    feedPosts().forEach(mark);
    group();
  }
  store.get(saved => {
    if (saved) state = Object.assign(state, saved);
    tick();
    let pending = false;
    new MutationObserver(muts => {
      if (pending) return;
      if (muts.every(m => [...m.addedNodes, ...m.removedNodes].every(n => n.nodeType === 1 && n.className && /\bgl-/.test(n.className)))) return;
      pending = true;
      setTimeout(() => { pending = false; tick(); }, 400);
    }).observe(document.body, { childList: true, subtree: true });
  });
})();
