// Greenlight for LinkedIn, v0.7. Reads feed posts only (never your profile, sidebar or messages).
// Runs entirely in your browser: no server, no AI calls, nothing leaves the page.
(function () {
  if (window.__glLinkedIn) return;
  window.__glLinkedIn = true;
  const judge = globalThis.GreenlightEngine.judge;

  // ---------- Storage: extension storage, else localStorage (demo page) ----------
  const ext = globalThis.chrome?.storage?.local;
  const store = {
    get(cb) {
      try {
        if (ext) return ext.get('glLinkedIn', r => cb(r?.glLinkedIn));
        cb(JSON.parse(localStorage.getItem('glLinkedIn') || 'null'));
      } catch (e) { cb(null); }
    },
    set(v) {
      try { ext ? ext.set({ glLinkedIn: v }) : localStorage.setItem('glLinkedIn', JSON.stringify(v)); } catch (e) {}
    },
  };

  // ---------- State ----------
  let state = { purpose: null, custom: '', fit: { role: '', skills: '', city: '' }, learned: {}, muted: [], always: [] };
  let session = { read: 0, folded: 0, foldedWords: 0, jobs: 0, fits: 0 };
  let showReceipt = false;
  const seen = new WeakSet();
  const save = () => store.set(state);

  const PURPOSES = {
    jobs: { name: 'Job search', hint: 'Only hiring posts stay open. With your fit, matches are marked.' },
    people: { name: 'Catch up with people', hint: 'Everything stays. Bait and filler get flagged.' },
  };

  const JOB_RE = /\b(hiring|we'?re hiring|open (role|position)s?|openings?|vacanc\w*|job (opening|alert|post)|apply (here|now|via|at)|send (your )?(cv|resume)|referrals?|\bjd\b|lpa|ctc|notice period|years? of experience|\d\+? ?yrs?|walk-?in|internship|careers? (page|link)|open roles|looking for (a|an) [a-z ]{3,30}(engineer|developer|writer|designer|analyst|manager|intern|lead|specialist))/i;
  const CITIES = /\b(bangalore|bengaluru|mumbai|pune|hyderabad|chennai|delhi|new delhi|gurgaon|gurugram|noida|kolkata|kochi|ahmedabad|jaipur|chandigarh|indore|remote|hybrid|on-?site)\b/gi;

  // ---------- Find feed posts only ----------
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
  function authorOf(el) {
    const a = el.querySelector('[data-gl-author], .update-components-actor__title span[aria-hidden="true"], a[href*="/in/"] span[aria-hidden="true"], a[href*="/company/"] span[aria-hidden="true"]');
    return a ? a.textContent.trim().split('\n')[0].slice(0, 60) : '';
  }

  // ---------- Reading a post ----------
  function gate(text) {
    const asks = [];
    if (/comment\s+["“']?[\w-]{1,20}["”']?|drop (a|an|your) ["“']?\w+|type ["“']?\w+["”']? (below|in the comments)/i.test(text)) asks.push('a comment');
    if (/\bfollow (me|for more|\w+ for)|must be following|make sure (you'?re|you are) following/i.test(text)) asks.push('a follow');
    if (/\b(repost|reshare)\b|♻️/i.test(text)) asks.push('a repost');
    if (/\b(connect with me|send (me )?a connection)/i.test(text)) asks.push('a connection');
    if (!asks.length) return null;
    let prize = (text.match(/\b(pdf|guide|template|checklist|roadmap|notes|cheat ?sheet|e-?book|playbook|resources?|course|list)\b/i) || [])[0];
    if (prize) prize = /^pdf$/i.test(prize) ? 'PDF' : prize.toLowerCase();
    let line = 'Wants ' + joinAnd(asks) + (prize ? ' before sharing the ' + prize : '') + '.';
    if (prize && /\bfree\b/i.test(text)) line += ' Says free; posts like this often lead to a paid course.';
    return { line, gated: !!prize };
  }
  const joinAnd = a => a.length < 2 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

  function jobCard(text) {
    if (!JOB_RE.test(text)) return null;
    const rm = text.match(/\b((?:(?:senior|junior|lead|staff|principal|associate)\s+)?(?:[a-z]+\s+){0,2}?(?:engineer|developer|writer|designer|analyst|manager|intern|specialist|scientist|architect|consultant|recruiter|editor|marketer))s?\b/i);
    const role = rm ? rm[1].replace(/^(a|an|the|hire|hiring|for|with|our)\s+/i, '').replace(/\b\w/g, c => c.toUpperCase()) : null;
    const cities = [...new Set((text.match(CITIES) || []).map(c => c[0].toUpperCase() + c.slice(1).toLowerCase()))].slice(0, 2);
    const pay = (text.match(/\d+(?:\.\d+)?\s?[–-]\s?\d+(?:\.\d+)?\s?(?:LPA|L)\b|\d+(?:\.\d+)?\s?LPA\b|₹\s?[\d,.]+\s?(?:L|lakh|k|K)?(?:\s?[–-]\s?₹?\s?[\d,.]+\s?(?:L|lakh|k|K)?)?|\$\s?\d+k(?:\s?[–-]\s?\$?\d+k)?/i) || [])[0];
    const exp = (text.match(/\d+\s?(?:[–-]\s?\d+\s?)?\+?\s?(?:yrs?|years?)/i) || [])[0];
    const url = (text.match(/https?:\/\/\S+/) || [])[0];
    const mail = (text.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [])[0];
    return { role: role && role.trim(), cities, pay, exp, url: url && url.replace(/[).,]+$/, ''), mail };
  }

  function fitFor(text) {
    const f = state.fit, t = text.toLowerCase(), hits = [];
    const words = s => s.split(/[,;]+/).map(w => w.trim()).filter(Boolean);
    if (f.role && words(f.role).some(r => t.includes(r.toLowerCase()))) hits.push(words(f.role).find(r => t.includes(r.toLowerCase())));
    words(f.skills).forEach(s => { if (t.includes(s.toLowerCase())) hits.push(s); });
    if (f.city && words(f.city).some(c => t.includes(c.toLowerCase()))) hits.push(words(f.city).find(c => t.includes(c.toLowerCase())));
    return hits.slice(0, 3);
  }

  // Plain reasons a reader understands, instead of scores
  function goodReasons(text) {
    const r = [];
    if (/\d+\s?(lpa|ctc)\b|₹\s?\d|\$\s?\d+k\b/i.test(text)) r.push('pay stated');
    if (text.match(CITIES)) r.push('location');
    if (/https?:\/\/|[\w.+-]+@[\w-]+\.\w/.test(text)) r.push(/apply|cv|resume|careers|jobs/i.test(text) ? 'apply link' : 'a link to check');
    if (/\b(according to|source:|study|survey|benchmark)\b/i.test(text)) r.push('cites a source');
    const nums = (text.match(/\b\d[\d,.]*\s?(%|ms|s|x|k|m)?\b/g) || []).length;
    if (nums >= 3 && !r.includes('pay stated')) r.push('real numbers');
    if (/\b(how (we|i|to)|steps?|here'?s what)\b/i.test(text) && nums) r.push('shows how');
    return r.slice(0, 3);
  }
  function badReason(j) {
    if (j.giveaways.length) return j.giveaways.slice(0, 2).join('; ');
    return 'mostly mood, nothing to act on';
  }

  function verdict(text, author) {
    const j = judge(text);
    const g = gate(text);
    const job = jobCard(text);
    const fit = job ? fitFor(text) : [];
    const L = state.learned[state.purpose] || {};
    const nudge = keywords(text).reduce((s, w) => s + (L[w] || 0), 0);

    let level = j.signal;
    if (nudge >= 2) level = level === 'red' ? 'yellow' : 'green';
    if (nudge <= -2) level = level === 'green' ? 'yellow' : 'red';
    if (g && g.gated && level !== 'green') level = 'red';

    if (state.always.includes(author)) return { level: 'green', label: 'Always shown', detail: 'you chose to see ' + author, g, job, fit };
    if (state.muted.includes(author)) return { level: 'off', label: 'Muted', detail: author, g, job, fit };

    const customWords = state.custom.split(/[,;]+/).map(s => s.trim()).filter(Boolean);
    if (state.purpose === 'jobs' && !job) return { level: 'off', label: 'Not a job post', detail: '', g, job, fit };
    if (customWords.length && !customWords.some(w => text.toLowerCase().includes(w.toLowerCase())))
      return { level: 'off', label: 'Not for now', detail: 'none of your words', g, job, fit };

    if (job && level === 'yellow' && (job.url || job.mail)) level = 'green';
    let label, detail;
    if (level === 'green') { label = job ? 'Worth a look' : 'Worth reading'; detail = goodReasons(text).join(' · ') || 'clear and specific'; }
    else if (level === 'yellow') { label = 'Skim'; detail = j.words < 15 ? 'too short to judge' : 'says little for its length'; }
    else { label = 'Skip'; detail = badReason(j); }
    return { level, label, detail, g, job, fit };
  }

  function keywords(text) {
    const stop = /^(this|that|with|from|have|your|about|they|their|there|will|would|what|when|which|were|been|more|than|into|just|like|also|some|only|very)$/;
    const c = {};
    (text.toLowerCase().match(/[a-z][a-z+#.]{3,}/g) || []).forEach(w => { if (!stop.test(w)) c[w] = (c[w] || 0) + 1; });
    return Object.keys(c).sort((a, b) => c[b] - c[a]).slice(0, 6);
  }
  function teach(text, delta) {
    const k = state.purpose || 'none';
    state.learned[k] = state.learned[k] || {};
    for (const w of keywords(text)) state.learned[k][w] = Math.max(-4, Math.min(4, (state.learned[k][w] || 0) + delta));
    save();
  }

  // ---------- Drawing ----------
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, fn) { const b = el('button', cls, text); b.type = 'button'; b.onclick = e => { e.preventDefault(); e.stopPropagation(); fn(e); }; return b; }

  function mark(post, force) {
    if (seen.has(post) && !force) return;
    const text = postText(post);
    if (!text) return;
    seen.add(post);
    post.querySelectorAll(':scope > .gl-note').forEach(n => n.remove());
    post.classList.remove('gl-green', 'gl-yellow', 'gl-red', 'gl-off', 'gl-folded', 'gl-fits');
    const author = authorOf(post);
    const v = verdict(text, author);
    post.classList.add('gl-' + v.level);
    post.dataset.glWords = text.split(/\s+/).length;
    post.dataset.glLevel = v.level;
    post.dataset.glJob = v.job ? '1' : '';
    post.dataset.glFit = v.fit.length ? '1' : '';
    if (v.fit.length) post.classList.add('gl-fits');

    const note = el('div', 'gl-note');
    const head = el('div', 'gl-head');
    head.append(el('span', 'gl-word', v.label));
    if (v.detail) head.append(el('span', 'gl-why', v.detail));
    const tools = el('span', 'gl-tools');
    head.append(tools);
    note.append(head);
    if (v.fit.length) note.append(el('div', 'gl-fit', 'Fits you: ' + v.fit.join(', ')));

    if (v.job && v.level !== 'off') {
      const card = el('div', 'gl-job');
      const bits = [v.job.role, v.job.cities.join(' / '), v.job.pay, v.job.exp].filter(Boolean);
      card.append(el('span', null, bits.join('  ·  ') || 'Job post'));
      if (v.job.url) { const a = el('a', 'gl-apply', 'Apply'); a.href = v.job.url; a.target = '_blank'; a.rel = 'noopener'; card.append(a); }
      else if (v.job.mail) { const a = el('a', 'gl-apply', 'Email CV'); a.href = 'mailto:' + v.job.mail; card.append(a); }
      note.append(card);
    }
    if (v.g) note.append(el('div', 'gl-gate', v.g.line));

    // Right/Wrong only where a mistake costs you: folded or flagged posts
    const flagged = v.level === 'red' || v.level === 'off' || !!v.g;
    if (flagged) {
      const fb = el('span', 'gl-fb');
      fb.append(el('span', 'gl-ask', 'Fair?'),
        btn('gl-btn', 'Yes', () => { teach(text, v.level === 'green' ? 1 : -1); fb.replaceChildren(el('span', 'gl-thanks', 'Noted.')); }),
        btn('gl-btn', 'No', () => { teach(text, v.level === 'green' ? -2 : 2); mark(post, true); }));
      tools.append(fb);
    }
    if (v.level === 'red' || v.level === 'off') {
      post.classList.add('gl-folded');
      tools.append(btn('gl-open', 'Show', () => { post.classList.remove('gl-folded'); }));
    }
    if (author) {
      const more = btn('gl-more', '⋯', () => {
        const open = note.querySelector('.gl-menu');
        if (open) return open.remove();
        const m = el('div', 'gl-menu');
        const short = author.split(' ')[0];
        m.append(
          btn('gl-btn', state.muted.includes(author) ? 'Unmute ' + short : 'Mute ' + short, () => {
            toggle(state.muted, author); state.always = state.always.filter(a => a !== author); save(); remarkAll();
          }),
          btn('gl-btn', state.always.includes(author) ? 'Stop always showing ' + short : 'Always show ' + short, () => {
            toggle(state.always, author); state.muted = state.muted.filter(a => a !== author); save(); remarkAll();
          }));
        note.append(m);
      });
      more.title = 'More';
      tools.append(more);
    }
    post.prepend(note);
    tally();
  }
  const toggle = (arr, x) => { const i = arr.indexOf(x); i < 0 ? arr.push(x) : arr.splice(i, 1); };

  function tally() {
    const posts = feedPosts().filter(p => p.dataset.glLevel);
    session.read = posts.length;
    const folded = posts.filter(p => p.dataset.glLevel === 'red' || p.dataset.glLevel === 'off');
    session.folded = folded.length;
    session.foldedWords = folded.reduce((s, p) => s + (+p.dataset.glWords || 0), 0);
    session.jobs = posts.filter(p => p.dataset.glJob && p.dataset.glLevel !== 'off').length;
    session.fits = posts.filter(p => p.dataset.glFit && p.dataset.glLevel !== 'off').length;
    drawStrip();
  }
  function minutesSaved() {
    // reading at ~220 words a minute, plus ~6 seconds of deciding per folded post
    return Math.max(1, Math.round(session.foldedWords / 220 + session.folded * 6 / 60));
  }

  // ---------- The strip at the top of the feed ----------
  let strip;
  function drawStrip() {
    const first = feedPosts()[0];
    if (!first || !first.parentElement) return;
    if (!strip) strip = el('div', 'gl-strip');
    if (!state.purpose) strip.dataset.editing = '1';
    const editing = strip.dataset.editing === '1';
    if (editing && strip.dataset.built === '1' && strip.parentElement === first.parentElement) return;
    const key = JSON.stringify([state.purpose, state.custom, state.fit, session, showReceipt, strip.dataset.editing]);
    if (strip.parentElement === first.parentElement && strip.dataset.key === key) return;
    if (strip.parentElement !== first.parentElement) first.parentElement.insertBefore(strip, first);
    strip.dataset.key = key;
    strip.replaceChildren();

    if (editing) { strip.dataset.built = '1'; return drawPicker(); }
    strip.dataset.built = '';

    const line = el('div', 'gl-line');
    const name = state.purpose === 'custom' ? '“' + state.custom + '”' : PURPOSES[state.purpose].name;
    line.append(el('span', 'gl-here', 'Here for ' + name));
    const bits = [session.folded + ' folded'];
    if (state.purpose === 'jobs') bits.unshift(session.jobs + ' job' + (session.jobs === 1 ? '' : 's') + (session.fits ? ', ' + session.fits + ' fit you' : ''));
    line.append(el('span', 'gl-count', bits.join(' · ')));
    line.append(el('span', 'gl-keys', 'J / K to jump'));
    const right = el('span', 'gl-right');
    right.append(btn('gl-link', showReceipt ? 'Hide receipt' : 'Receipt', () => { showReceipt = !showReceipt; drawStrip(); }),
      btn('gl-link', 'Change', () => { strip.dataset.editing = '1'; strip.dataset.built = ''; drawStrip(); }));
    line.append(right);
    strip.append(line);
    if (showReceipt) strip.append(receipt());
  }

  function receipt() {
    const r = el('div', 'gl-receipt');
    const rows = [
      ['Posts read for you', session.read],
      ['Folded away', session.folded],
      ['Time saved', '~' + minutesSaved() + ' min'],
    ];
    if (state.purpose === 'jobs') rows.push(['Jobs found', session.jobs + (session.fits ? ' (' + session.fits + ' fit you)' : '')]);
    r.append(el('div', 'gl-r-title', 'Greenlight receipt'));
    rows.forEach(([k, v]) => { const row = el('div', 'gl-r-row'); row.append(el('span', null, k), el('b', null, String(v))); r.append(row); });
    const copy = btn('gl-link', 'Copy to share', () => {
      const txt = 'LinkedIn, minus the noise: ' + session.read + ' posts read for me, ' + session.folded + ' folded, ~' + minutesSaved() + ' min saved' +
        (state.purpose === 'jobs' ? ', ' + session.jobs + ' jobs found' : '') + '. (Greenlight)';
      try { navigator.clipboard.writeText(txt).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = txt; }); } catch (e) { copy.textContent = txt; }
    });
    r.append(copy);
    return r;
  }

  function drawPicker() {
    strip.append(el('div', 'gl-q', 'What did you open LinkedIn for?'));
    const row = el('div', 'gl-row');
    for (const [k, p] of Object.entries(PURPOSES)) {
      const b = btn('gl-choice' + (state.purpose === k ? ' gl-on' : ''), null, () => {
        state.purpose = k; state.custom = ''; save();
        row.querySelectorAll('.gl-choice').forEach(c => c.classList.toggle('gl-on', c === b));
        if (k !== 'jobs') { done(); } else drawFit();
      });
      b.append(el('b', null, p.name), el('small', null, p.hint));
      row.append(b);
    }
    strip.append(row);
    const own = el('form', 'gl-own');
    const input = el('input');
    input.placeholder = 'Or your own words: AI, product, Bangalore';
    input.value = state.custom;
    own.append(input, el('button', 'gl-go', 'Use'));
    own.onsubmit = e => { e.preventDefault(); if (!input.value.trim()) return; state.custom = input.value.trim(); state.purpose = 'custom'; save(); done(); };
    strip.append(own);
    if (state.purpose === 'jobs') drawFit();
  }

  function drawFit() {
    strip.querySelector('.gl-fitform')?.remove();
    const f = el('form', 'gl-fitform');
    f.append(el('div', 'gl-sub', 'Your fit, once. Matching jobs get marked.'));
    const field = (key, ph) => { const i = el('input'); i.placeholder = ph; i.value = state.fit[key]; i.name = key; return i; };
    const grid = el('div', 'gl-fitgrid');
    grid.append(field('role', 'Role: technical writer'), field('skills', 'Skills: API docs, SQL'), field('city', 'City: Bangalore, remote'));
    f.append(grid, el('button', 'gl-go', 'Start'));
    f.onsubmit = e => {
      e.preventDefault();
      ['role', 'skills', 'city'].forEach(k => state.fit[k] = f.elements[k].value.trim());
      save(); done();
    };
    strip.append(f);
  }

  function done() { delete strip.dataset.editing; strip.dataset.built = ''; remarkAll(); }
  function remarkAll() {
    feedPosts().forEach(p => { seen.delete(p); mark(p, true); });
    strip && (strip.dataset.key = '');
    tally();
  }

  // ---------- J / K: jump between posts worth your time ----------
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return;
    if (e.key !== 'j' && e.key !== 'k') return;
    const worth = feedPosts().filter(p => p.dataset.glLevel === 'green');
    if (!worth.length) return;
    const y = 90;
    const tops = worth.map(p => p.getBoundingClientRect().top);
    let target = e.key === 'j' ? worth.find((p, i) => tops[i] > y + 4) : [...worth].reverse().find((p, i) => tops[worth.length - 1 - i] < y - 4);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target.classList.add('gl-flash');
    setTimeout(() => target.classList.remove('gl-flash'), 900);
  });

  // ---------- Run ----------
  function tick() {
    if (!window.__glDemo && !/^\/feed/.test(location.pathname)) { strip?.remove(); return; }
    if (state.purpose && strip?.dataset.editing !== '1') feedPosts().forEach(p => mark(p));
    drawStrip();
  }
  store.get(saved => {
    if (saved) state = Object.assign(state, saved, { fit: Object.assign(state.fit, saved.fit || {}) });
    tick();
    let pending = false;
    new MutationObserver(() => {
      if (pending) return;
      pending = true;
      setTimeout(() => { pending = false; tick(); }, 400);
    }).observe(document.body, { childList: true, subtree: true });
  });
})();
