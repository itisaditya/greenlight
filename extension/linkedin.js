// Greenlight for LinkedIn, v0.9.2.
// For job seekers: find the real openings in your feed, see the fake ones for what they are,
// and let everything else get out of the way. One quiet layer instead of four extensions.
// Reads feed posts only. Runs entirely in your browser. No account, no AI key, nothing leaves the page.
(function () {
  if (window.__glLinkedIn) return;
  window.__glLinkedIn = true;
  const judge = globalThis.GreenlightEngine.judge;

  // ---------- Storage: extension storage, else localStorage (demo page) ----------
  const ext = globalThis.chrome?.storage?.local;
  const store = {
    get(key, cb) {
      try {
        if (ext) return ext.get(key, r => cb(r?.[key]));
        cb(JSON.parse(localStorage.getItem(key) || 'null'));
      } catch (e) { cb(null); }
    },
    set(key, v) { try { ext ? ext.set({ [key]: v }) : localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} },
  };
  const KEY = 'glLinkedIn9', JOBS = 'glJobsSeen9';

  let state = { mode: null, want: '', learned: {} }; // mode: 'jobs' | 'browse'
  let seenJobs = {};                                    // job fingerprint -> { first: ms, days: ['YYYY-MM-DD'] }
  let asking = false;
  const save = () => store.set(KEY, state);
  let jobsDirty = false;
  function saveJobs() {
    if (!jobsDirty) return;
    jobsDirty = false;
    const keys = Object.keys(seenJobs);
    if (keys.length > 800) keys.sort((a, b) => seenJobs[a].first - seenJobs[b].first).slice(0, keys.length - 800).forEach(k => delete seenJobs[k]);
    store.set(JOBS, seenJobs);
  }

  // ---------- What a post is ----------
  const HIRING = /(we'?re|we are|is|are|am|i'?m) hiring|\bhiring\b(?!\s+(manager|process|freeze|is|was|has|managers))|#hiring|\bopen (roles?|positions?|reqs?)\b|\bopenings?\b|\bvacanc\w*|\bjob (opening|alert)s?\b|\bapply (here|now|via|at|through|on|using)\b|\b(send|share|mail|email) (your |me your |us your )?(cv|resume|profile)s?\b|\bwalk-?in (drive|interview)s?\b|\binternships?\b|\bjoin (our|my) team\b|\blooking for (a|an) [\w /-]{2,40}?(engineer|developer|writer|designer|analyst|manager|intern|lead|specialist|executive|associate|consultant|scientist|architect|marketer|editor|recruiter|freelancer|contractor)s?\b/i;
  // Freelance gigs: someone wants work done, not a full-time hire.
  const GIG = /\bfreelanc\w*|\bcontract (role|position|basis|project|work)\b|\bon (a )?contract\b|\bpaid (gig|project|work)\b|\bgig\b|\bproject[- ]based\b|\b(looking for|need|seeking|want to hire|hiring) (a |an |some )?([\w.-]+\s){0,3}?(expert|partner|freelancer|contractor|consultant|specialist|builder|agency)s?\b|\b(need|looking for) (someone|somebody|help) (who can|to) (build|set up|setup|automate|create|fix)\b/i;
  const SEEKER = /#open\s?to\s?work|\bopen to work\b|\bi('?m| am) (actively |currently )?(looking|seeking) (for )?(a |new |my next )?(job|role|position|opportunit)|\bseeking (new )?(job )?opportunit|\bhelp me find\b|\b(i was|i got|recently) laid off\b|\bmy last day at\b|\b(know|knows) (anyone|someone|of anyone) (who'?s |who is |that'?s )?hiring\b|\bany(one)? (leads|referrals?) (for|would)\b/i;
  const STARTED = /\b(started|starting) a new (position|role|job)\b|\bhappy to share (that )?i('?ve| have) (started|joined)\b|\b(thrilled|excited|happy|delighted|humbled) to (announce|share) (that )?i('?ve| have)? ?(joined|started|accepted)\b/i;
  const PERSONAL_MAIL = /@(gmail|yahoo|outlook|hotmail|rediffmail|ymail|protonmail|proton|icloud)\./i;
  const CITIES = /\b(bangalore|bengaluru|mumbai|pune|hyderabad|chennai|delhi|new delhi|gurgaon|gurugram|noida|kolkata|kochi|ahmedabad|jaipur|chandigarh|indore|coimbatore|remote|hybrid)\b/gi;

  // Red flags, in plain words. 'scam' and 'fake' fold the post; 'check' keeps it with a warning.
  const FLAGS = [
    ['scam', /\b(registration|training|security|joining|processing|verification|documentation|document|kit|laptop|onboarding|interview)\s*(fee|fees|charges?|deposit|amount)\b|\brefundable (deposit|fee|amount)\b|\bpay\s*(₹|rs\.?|inr)\s*\d/i,
      'asks for a fee (real employers never charge you)'],
    ['scam', /\b(paid|guaranteed)\s+(referral|placement|job)s?\b|\breferral\s*(fee|charges?)\b|(₹|rs\.?|inr)\s*\d[\d,]*\s*(for|per)\s*(a\s*)?referral/i,
      'sells referrals or "guaranteed" jobs'],
    ['scam', /t\.me\/|telegram\.me\/|chat\.whatsapp\.com\/|\bjoin (our|my|the) (telegram|whatsapp) (group|channel)\b/i,
      'sends you to a Telegram or WhatsApp group'],
    ['scam', /\b(earn|income|salary)\b.{0,25}\b(daily|per day|a day|per week)\b|\bno (interview|experience)\b.{0,15}\b(needed|required)\b.{0,60}(₹|salary|lpa|per month)/i,
      'too-good pay for no experience'],
    ['fake', /\bcomment\s+["“'‘]?(interested|yes|me|hiring|cv|resume|referral|done|apply)\b|\b(drop|share|comment) (your )?(cv|resume|email|mail id|email id)s?\s*(in|below)\s*(the )?comments?|\btype\s+["“'‘]?interested\b/i,
      'asks you to comment instead of applying'],
    ['fake', /\b(must|need to|make sure|kindly)\b.{0,20}\bfollow\b|\bfollow (me|us)\b.{0,25}\b(to|for|and)\b.{0,25}\b(dm|referral|details|link|updates|jobs)\b/i,
      'wants a follow before you get details'],
    ['check', /forms\.gle\/|docs\.google\.com\/forms/i, 'applies through a Google Form, not a careers page'],
    ['check', /\b(dm|inbox|message) me\b|\bdrop (me )?a (dm|message)\b|\bin my (dm|inbox)\b/i, 'asks you to DM for details'],
    ['check', /\bwhatsapp (your |me your )?(cv|resume)\b|\+91[\s-]?\d{5}[\s-]?\d{5}.{0,25}whatsapp|whatsapp.{0,25}\+91/i, 'wants your CV on WhatsApp'],
  ];

  // Signs of mass "work from home" lead-gen posts. Any one is normal; three together is the pattern.
  const LEADGEN = [
    [/\b(urgent(ly)? hiring|hiring urgently|urgent requirement|immediate joiners?|limited (seats|slots|vacancies|openings)|apply fast|hurry)\b/i, 'urgent'],
    [/\bfreshers? (can apply|are welcome|welcome|eligible)\b|\bno experience (needed|required)\b|\bany (graduate|degree|stream)\b|\bgraduates? can apply\b|\b(10th|12th) pass\b/i, 'freshers welcome'],
    [/\bwork from home\b|\bwfh\b/i, 'work from home'],
    [/\b(usa|us|uk|canada|international|foreign|overseas)[- ]based (company|client|mnc)\b/i, '"USA-based company"'],
    [/\bpart[- ]time\b|\bflexible (hours|timings?|time)\b/i, 'part-time'],
    [/\bwhats\s?app\b|\btelegram\b/i, 'WhatsApp'],
    [/\bcomment\b.{0,40}\b(interested|yes|city|state|name)\b|\bfollow (me|us|for more)\b/i, 'comment or follow'],
    [/\b(income|earn(ing)?s?|stipend|salary|payout)\b.{0,25}(₹|rs\.?|inr)\s?\d|(₹|rs\.?)\s?\d[\d,]*\s?(per|\/)\s?(day|week)\b/i, 'income promise'],
  ];

  function details(text) {
    const rm = text.match(/\b((?:(?:senior|junior|lead|staff|principal|associate|sr\.?|jr\.?)\s+)?(?:[a-z]+\s+){0,2}?(?:engineer|developer|writer|designer|analyst|manager|intern|specialist|scientist|architect|consultant|recruiter|editor|marketer|executive|freelancer|contractor))s?\b/i);
    const role = rm ? rm[1].toLowerCase().replace(/^((a|an|the|hire|hiring|for|with|our|freshers?|are|is|we|am|looking|and|or|experienced|immediate|urgent|urgently)\s+)+/i, '').replace(/\b\w/g, c => c.toUpperCase()) : null;
    const place = [...new Set((text.match(CITIES) || []).map(c => c[0].toUpperCase() + c.slice(1).toLowerCase()))].slice(0, 2).join(' · ');
    const pay = (text.match(/\d+(?:\.\d+)?\s?[–-]\s?\d+(?:\.\d+)?\s?(?:LPA|L)\b|\d+(?:\.\d+)?\s?LPA\b|₹\s?[\d,.]+\s?(?:L|lakh|k|K)?(?:\s?[–-]\s?₹?\s?[\d,.]+\s?(?:L|lakh|k|K)?)?(?:\s?(?:\/|per)\s?(?:month|mo|annum|year))?|\$\s?\d+k(?:\s?[–-]\s?\$?\d+k)?/i) || [])[0];
    const exp = (text.match(/\d+\s?(?:[–-]\s?\d+\s?)?\+?\s?(?:yrs?|years?)/i) || [])[0];
    const url = ((text.match(/https?:\/\/\S+|\b(?:forms\.gle|t\.me|chat\.whatsapp\.com)\/\S+/) || [])[0] || '').replace(/[).,]+$/, '');
    const mail = (text.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [])[0];
    return { role, place, pay, exp, url, mail };
  }

  // The heart of 0.9: what kind of post is this, and if it's a hiring post, is it a real opening?
  // extra (optional, from the page): { mails: [...], urls: [...], jobLink } -- links LinkedIn renders outside the plain text.
  function assess(text, extra = {}) {
    text = (text || '').normalize('NFKC');
    const saysHiring = /(we'?re|we are|is|are) hiring/i.test(text);
    if (SEEKER.test(text) && !saysHiring) return { kind: 'seeker' };
    if (STARTED.test(text) && !saysHiring) return { kind: 'other' };
    // Scams often never say "hiring" ("Earn ₹2,000 a day", "Paid referral available"), so they count when they talk about work.
    const scammy = FLAGS.some(([k, re]) => k === 'scam' && re.test(text)) && /\b(jobs?|work from home|wfh|referrals?|vacanc\w*|salary|placements?|hiring|internships?|offer letter|part[- ]time)\b/i.test(text);
    const gig = GIG.test(text) && !SEEKER.test(text);
    if (!HIRING.test(text) && !scammy && !gig) return { kind: 'other' };

    const d = details(text);
    const flags = [];
    for (const [k, re, words] of FLAGS) if (re.test(text)) flags.push({ k, words });
    const BADLINK = /forms\.gle|docs\.google\.com\/forms|t\.me|telegram\.me|whatsapp/i;
    const mails = [d.mail, ...(extra.mails || [])].filter(Boolean);
    const urls = [d.url, ...(extra.urls || [])].filter(Boolean);
    if (mails.some(m => PERSONAL_MAIL.test(m)) && !mails.some(m => !PERSONAL_MAIL.test(m))) flags.push({ k: 'check', words: 'personal email, not a company address' });
    const realLink = urls.find(u => !BADLINK.test(u));
    const realMail = mails.find(m => !PERSONAL_MAIL.test(m));
    const applyHref = realLink || extra.jobLink || (realMail ? 'mailto:' + realMail : (mails[0] ? 'mailto:' + mails[0] : ''));
    const applyWord = realLink ? 'Apply' : extra.jobLink ? 'View job' : 'Email CV';
    const canApply = !!(realLink || realMail || extra.jobLink);
    if (!urls.length && !mails.length && !extra.jobLink) flags.push({ k: 'check', words: 'no way to apply in the post' });

    // For gigs, "DM me", a personal email or no apply link is normal, not a warning.
    if (gig) for (let i = flags.length - 1; i >= 0; i--) if (flags[i].k === 'check') flags.splice(i, 1);
    const pressure = LEADGEN.filter(([re]) => re.test(text)).map(([, w]) => w);
    if (pressure.length >= 3) flags.push({ k: 'fake', words: 'reads like a lead-gen post (' + pressure.slice(0, 4).join(', ') + ')', lead: true });

    let level = 'real';
    if (flags.some(f => f.k === 'scam')) level = 'scam';
    else if (flags.some(f => f.lead)) level = 'fake';
    else if (flags.some(f => f.k === 'fake')) level = canApply ? 'check' : 'fake'; // a real link outweighs comment-bait
    else if (flags.some(f => f.k === 'check')) level = 'check';
    const order = { scam: 0, fake: 1, check: 2 };
    flags.sort((a, b) => order[a.k] - order[b.k]);

    const missing = [];
    if (!d.pay) missing.push('salary');
    if (!d.place) missing.push('location');
    return { kind: 'job', gig, level, flags, missing, d, canApply, applyHref: canApply || mails.length ? applyHref : '', applyWord };
  }

  // ---------- Memory: has this job been posted again and again? ----------
  function fingerprint(d, text) {
    if (d.url) { try { const u = new URL(/^https?:/.test(d.url) ? d.url : 'https://' + d.url); return 'u:' + u.host.replace(/^www\./, '') + u.pathname.replace(/\/+$/, ''); } catch (e) {} }
    return 't:' + (d.role || '') + '|' + (d.mail || '') + '|' + text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80);
  }
  function remember(fp) {
    const today = new Date().toISOString().slice(0, 10);
    const e = seenJobs[fp] || (seenJobs[fp] = { first: Date.now(), days: [] });
    if (!e.days.includes(today)) { e.days.push(today); if (e.days.length > 30) e.days.shift(); jobsDirty = true; }
    return e;
  }
  const shortDate = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  // LinkedIn shows the age next to the author ("3d •", "2w • Edited"). Best effort; absent is fine.
  function ageDays(post) {
    const nodes = post.querySelectorAll('span, time, p, a, div');
    for (let i = 0; i < nodes.length && i < 400; i++) {
      const el = nodes[i];
      if (el.closest('[data-testid="expandable-text-box"], .update-components-text, .gl-top, .gl-fold')) continue;
      if (el.childElementCount > 2) continue;
      const t = (el.textContent || '').trim();
      if (!t || t.length > 40) continue;
      const m = t.match(/^(\d{1,2})\s?(mo|yr|m|h|d|w)\b/);
      if (m) { const n = +m[1]; return { m: 0, h: 0, d: n, w: n * 7, mo: n * 30, yr: n * 365 }[m[2]]; }
    }
    return null;
  }

  // ---------- Feed posts only ----------
  function feedPosts() {
    const out = new Set();
    document.querySelectorAll('main [role="listitem"]').forEach(li => {
      if (li.querySelector('[data-testid="expandable-text-box"]') ||
          li.querySelector('button[aria-label*="React" i], button[aria-label*="Like" i]')) out.add(li);
    });
    document.querySelectorAll('main div.feed-shared-update-v2').forEach(el => out.add(el));
    return [...out].filter(el => !el.closest('aside, header, nav, [role="dialog"]') && !el.parentElement.closest('main [role="listitem"]'));
  }
  function linksOf(post) {
    const box = post.querySelector('[data-testid="expandable-text-box"], .update-components-text, .feed-shared-text');
    const mails = [], urls = [];
    let jobLink = null;
    post.querySelectorAll('a[href]').forEach(a => {
      let u;
      try { u = new URL(a.getAttribute('href'), location.href); } catch (e) { return; }
      if (u.protocol === 'mailto:') { if (box && box.contains(a)) mails.push(u.pathname); return; }
      if (/(^|\.)linkedin\.com$/.test(u.host)) {
        if (!jobLink && /^\/jobs\/view\//.test(u.pathname)) jobLink = u.origin + u.pathname;
        return;
      }
      if (box && box.contains(a)) urls.push(u.href);
    });
    return { mails, urls, jobLink };
  }
  function postText(el) {
    const box = el.querySelector('[data-testid="expandable-text-box"], .update-components-text, .feed-shared-text');
    return (box ? box.innerText : '').normalize('NFKC').trim();
  }

  // ---------- Bait outside job posts (browsing) ----------
  function catchLine(text) {
    const asks = [];
    if (/comment\s+["“']?[\w-]{1,20}["”']?|drop (a|an|your) ["“']?\w+|type ["“']?\w+["”']? (below|in the comments)/i.test(text)) asks.push('a comment');
    if (/\bfollow (me|for more|\w+ for)|must be following|make sure (you'?re|you are) following/i.test(text)) asks.push('a follow');
    if (/\b(repost|reshare)\b|♻️/i.test(text)) asks.push('a repost');
    if (!asks.length) return null;
    let prize = (text.match(/\b(pdf|guide|template|checklist|roadmap|notes|cheat ?sheet|e-?book|playbook|resources?|course)\b/i) || [])[0];
    if (!prize) return null;
    prize = /^pdf$/i.test(prize) ? 'PDF' : prize.toLowerCase();
    let line = 'Wants ' + (asks.length < 2 ? asks[0] : asks.slice(0, -1).join(', ') + ' and ' + asks[asks.length - 1]) + ' before you get the ' + prize + '.';
    if (/\bfree\b/i.test(text)) line += ' "Free" posts like this often lead to a paid course.';
    return line;
  }
  function keywords(text) {
    const stop = /^(this|that|with|from|have|your|about|they|their|there|will|would|what|when|which|were|been|more|than|into|just|like|also|some|only|very)$/;
    const c = {};
    (text.toLowerCase().match(/[a-z][a-z+#.]{3,}/g) || []).forEach(w => { if (!stop.test(w)) c[w] = (c[w] || 0) + 1; });
    return Object.keys(c).sort((a, b) => c[b] - c[a]).slice(0, 6);
  }

  const wantWords = () => state.want.split(/[,;]+|\s+in\s+|\s+at\s+/i).map(w => w.trim()).filter(w => w.length > 1);
  const fitsWant = text => wantWords().filter(w => text.toLowerCase().includes(w.toLowerCase()));

  // Decide what to do with one post: { show: 'good'|'plain'|'fold', why, a (assessment), fits, catch }
  function decide(text, post) {
    const a = assess(text, post ? linksOf(post) : {});
    if (a.kind === 'job') {
      const fits = fitsWant(text);
      if (a.level === 'scam') return { show: 'fold', why: 'scam signs', a };
      if (a.level === 'fake') return { show: 'fold', why: 'bait', a };
      // Jobs mode answers one question: can I act on this? Talking about hiring isn't an opening.
      const noRoute = a.flags.some(f => /no way to apply/.test(f.words)) && !a.flags.some(f => /DM/.test(f.words));
      if (state.mode === 'jobs' && !a.gig && noRoute) return { show: 'fold', why: 'no way to apply', a };
      if (state.mode === 'jobs' && wantWords().length && !fits.length) return { show: 'fold', why: 'other roles', a };
      return { show: a.level === 'real' ? 'good' : 'plain', a, fits };
    }
    if (state.mode === 'jobs') return { show: 'fold', why: a.kind === 'seeker' ? 'people looking for work' : 'not a job' };
    if (a.kind === 'seeker') return { show: 'plain' };

    const j = judge(text);
    const k = catchLine(text);
    const L = state.learned.browse || {};
    const nudge = keywords(text).reduce((s, w) => s + (L[w] || 0), 0);
    let level = j.signal;
    if (nudge >= 2) level = level === 'red' ? 'yellow' : 'green';
    if (k && level !== 'green') level = 'red';
    if (level === 'red') return { show: 'fold', why: k ? 'bait' : (j.giveaways[0] || 'filler').replace(/^ends with /, ''), catch: k };
    return { show: level === 'green' ? 'good' : 'plain', catch: k };
  }

  // ---------- Drawing ----------
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, fn) { const b = el('button', cls, text); b.type = 'button'; b.onclick = e => { e.preventDefault(); e.stopPropagation(); fn(e); }; return b; }

  const VERDICT = { real: 'Real opening', check: 'Check first', fake: 'Bait', scam: 'Scam signs' };
  const done = new WeakMap();
  function clear(post) {
    post.querySelectorAll(':scope > .gl-top, :scope > .gl-fold').forEach(n => n.remove());
    post.classList.remove('gl-good', 'gl-folded', 'gl-tucked');
  }

  function mark(post) {
    const text = postText(post);
    const sig = text + '|' + state.mode + '|' + state.want;
    if (!text || done.get(post) === sig) return;
    const first = !done.has(post);
    done.set(post, sig);
    clear(post);
    const r = decide(text, post);
    post.dataset.glShow = r.show;
    post.dataset.glWhy = r.why || '';
    post.dataset.glJob = r.a?.kind === 'job' ? r.a.level : '';
    if (r.show === 'good') post.classList.add('gl-good');

    const top = el('div', 'gl-top');
    if (r.a?.kind === 'job') {
      const a = r.a, d = a.d;
      const bad = a.level === 'scam' || a.level === 'fake';
      const line = el('div', 'gl-job');
      line.append(el('span', 'gl-verdict gl-v-' + a.level, VERDICT[a.level]));
      if (a.gig && !bad) line.append(el('span', 'gl-gig', 'Freelance'));
      if (!bad && r.fits && r.fits.length && wantWords().length) line.append(el('span', 'gl-fits', 'Fits you'));
      if (!bad && a.canApply && a.applyHref) {
        const link = el('a', 'gl-apply', a.applyWord);
        link.href = a.applyHref; link.target = '_blank'; link.rel = 'noopener';
        line.append(link);
      }
      top.append(line);
      const parts = [d.role, d.place, d.pay, d.exp].filter(Boolean);
      if (!bad && parts.length) top.append(el('div', 'gl-facts', parts.join('  ·  ')));

      const notes = a.flags.map(f => f.words);
      if (!a.gig && a.missing.length && a.level !== 'scam' && a.level !== 'fake') notes.push('no ' + a.missing.join(' or '));
      const age = ageDays(post);
      if (age != null && age >= 14) notes.push(Math.round(age / 7) + ' weeks old, may be filled');
      if (first || !post.dataset.glFp) {
        const fp = fingerprint(d, text);
        post.dataset.glFp = fp;
        remember(fp);
      }
      const mem = seenJobs[post.dataset.glFp];
      if (mem && mem.days.length >= 3) notes.push('seen on ' + mem.days.length + ' days since ' + shortDate(mem.first) + ' (repeat posts can mean a ghost job)');
      else if (mem && mem.days.length === 2) notes.push('seen before, on ' + shortDate(mem.first));
      if (notes.length) top.append(el('div', 'gl-notes gl-n-' + a.level, cap(notes.slice(0, 3).join(' · '))));
    } else if (r.catch) {
      top.append(el('div', 'gl-catch', r.catch));
    }
    if (r.show === 'fold' && !post.dataset.glOpened) {
      post.classList.add('gl-folded');
      if (top.childNodes.length) post.prepend(top);
      return;
    }
    if (top.childNodes.length) post.prepend(top);
  }
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  // Consecutive folded posts collapse into a single quiet row.
  function group() {
    const posts = feedPosts();
    posts.forEach(p => { p.querySelectorAll(':scope > .gl-fold').forEach(n => n.remove()); p.classList.remove('gl-tucked'); });
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const head = run[0];
      run.slice(1).forEach(p => p.classList.add('gl-tucked'));
      const reasons = [...new Set(run.map(p => p.dataset.glWhy).filter(Boolean))];
      const danger = reasons.filter(r => r === 'scam signs' || r === 'bait');
      const row = el('div', 'gl-fold' + (danger.length ? ' gl-fold-danger' : ''));
      row.append(el('span', 'gl-fold-n', run.length === 1 ? '1 post folded' : run.length + ' posts folded'));
      const ordered = danger.concat(reasons.filter(r => !danger.includes(r))).slice(0, 3);
      if (ordered.length) row.append(el('span', 'gl-fold-why', ordered.join(', ')));
      const members = run.slice();
      row.append(btn('gl-fold-open', 'Show', () => {
        members.forEach(p => { p.dataset.glOpened = '1'; if (state.mode === 'browse' && !p.dataset.glJob) teach(postText(p), 1); done.delete(p); mark(p); });
        group();
      }));
      head.prepend(row);
      run = [];
    };
    posts.forEach(p => { if (p.classList.contains('gl-folded')) run.push(p); else flush(); });
    flush();
    count();
    saveJobs();
  }

  // Opening something it folded is the only feedback it needs.
  function teach(text, d) {
    state.learned.browse = state.learned.browse || {};
    for (const w of keywords(text)) state.learned.browse[w] = Math.max(-3, Math.min(3, (state.learned.browse[w] || 0) + d));
    save();
  }

  // ---------- The bar: one question, once ----------
  let bar;
  function count() {
    if (!bar || asking) return;
    const posts = feedPosts();
    const n = s => posts.filter(p => p.dataset.glJob === s && !p.classList.contains('gl-folded')).length;
    const folded = posts.filter(p => p.classList.contains('gl-folded')).length;
    const bits = [];
    if (n('real')) bits.push(n('real') + ' real');
    if (n('check')) bits.push(n('check') + ' to check');
    if (folded) bits.push(folded + ' folded');
    const c = bar.querySelector('.gl-bar-count');
    if (c) c.textContent = bits.join(' · ');
  }

  function drawBar() {
    const first = feedPosts()[0];
    if (!first || !first.parentElement) return;
    if (!bar) bar = el('div', 'gl-bar');
    if (bar.parentElement !== first.parentElement || bar.nextElementSibling !== first) first.parentElement.insertBefore(bar, first);
    const key = (asking ? 'ask' : 'line') + state.mode + state.want;
    if (bar.dataset.key === key) return count();
    bar.dataset.key = key;
    bar.replaceChildren();
    asking ? drawAsk() : drawLine();
  }

  function drawLine() {
    const line = el('div', 'gl-line');
    if (state.mode === 'jobs') {
      line.append(el('span', 'gl-line-label', 'Jobs'));
      if (state.want) line.append(el('span', 'gl-line-want', state.want));
    } else {
      line.append(el('span', 'gl-line-label', 'Browsing'));
    }
    line.append(el('span', 'gl-bar-count'));
    line.append(btn('gl-change', 'Change', () => { asking = true; drawBar(); }));
    bar.append(line);
    count();
  }

  function drawAsk() {
    bar.append(el('div', 'gl-ask-q', 'What job are you looking for?'));
    const f = el('form', 'gl-field');
    const input = el('input');
    input.placeholder = 'e.g. technical writer, Bangalore';
    input.value = state.want;
    input.setAttribute('aria-label', 'Job you are looking for');
    f.append(input, el('button', 'gl-go', 'Show jobs'));
    f.onsubmit = e => { e.preventDefault(); state.mode = 'jobs'; state.want = input.value.trim(); finish(); };
    bar.append(f);
    const alt = el('div', 'gl-alt');
    alt.append(btn('gl-browse', 'Just browsing', () => { state.mode = 'browse'; finish(); }),
      el('span', 'gl-alt-note', 'Bait and fake openings still get folded.'));
    bar.append(alt);
    setTimeout(() => { try { input.focus({ preventScroll: true }); } catch (e) {} }, 0);
  }

  function finish() {
    asking = false; save();
    feedPosts().forEach(p => { delete p.dataset.glOpened; done.delete(p); mark(p); });
    group(); drawBar();
  }

  // ---------- Run ----------
  function tick() {
    if (!window.__glDemo && !/^\/feed/.test(location.pathname)) { bar?.remove(); return; }
    if (!state.mode) asking = true;
    drawBar();
    if (asking) return;
    feedPosts().forEach(mark);
    group();
  }

  // A read-only hook for checking the rules against a real feed without changing the page.
  if (window.__glProbe) { window.__glAPI = { feedPosts, postText, assess, ageDays, judge, linksOf }; return; }

  store.get(KEY, saved => {
    if (saved) state = Object.assign(state, saved);
    store.get(JOBS, j => {
      if (j) seenJobs = j;
      tick();
      let pending = false;
      new MutationObserver(muts => {
        if (pending) return;
        if (muts.every(m => [...m.addedNodes, ...m.removedNodes].every(n => n.nodeType === 1 && n.className && /\bgl-/.test(n.className)))) return;
        pending = true;
        setTimeout(() => { pending = false; tick(); }, 400);
      }).observe(document.body, { childList: true, subtree: true });
    });
  });
})();
