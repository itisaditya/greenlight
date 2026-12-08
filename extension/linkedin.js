// Greenlight for LinkedIn, v0.12.
// Sorts your feed into Apply, Gigs, Worth reading and Noise, and gives every post one line that says why.
// A panel in the right column lists each bucket as cards; tap a card to jump to its post.
// Reads feed posts only. Runs entirely in your browser. No account, no AI key, nothing leaves the page.
(function () {
  if (window.__glLinkedIn) return;
  window.__glLinkedIn = true;
  const judge = globalThis.GreenlightEngine.judge;

  // ---------- Every LinkedIn selector in one place: when LinkedIn changes its markup, fix it here ----------
  const SEL = {
    post: 'main [role="listitem"]',
    oldPost: 'main div.feed-shared-update-v2',
    text: '[data-testid="expandable-text-box"], .update-components-text, .feed-shared-text',
    actions: 'button[aria-label*="React" i], button[aria-label*="Like" i]',
    outside: 'aside, header, nav, [role="dialog"]',
    rail: 'aside',                                    // LinkedIn's columns; the panel goes in the right-hand one
    author: 'a[href*="/in/"], a[href*="/company/"], a[href*="/school/"], a[href*="/showcase/"]',
    image: 'img',
  };
  const AD_LABEL = /^Promoted( by .+)?$/;   // the small label LinkedIn puts on paid posts
  const JOB_CARD = /^\/jobs\/view\//;       // a LinkedIn job card attached to a post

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

  let state = { mode: null, want: '', pick: 'apply', learned: {}, buddy: false }; // pick: which tab the panel shows
  // The buddy (buddy.js) is an experiment: off until you tap the green light next to "Greenlight".
  const buddy = () => state.buddy && globalThis.GreenlightBuddy && !GreenlightBuddy.calm ? GreenlightBuddy : null;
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

  const norm = s => (s || '').normalize('NFKC');   // turns 𝗯𝗼𝗹𝗱 Unicode back into plain letters
  const count1 = (t, re) => (t.match(re) || []).length;

  // ---------- Who is talking ----------
  // Someone looking for work (a fellow job seeker, not an opening).
  const SEEKER = /#open\s?to\s?work|\bopen to work\b|\bi('?m| am) (now |actively |currently )?(looking|seeking|searching) (for )?(a |an |new |my next )?([\w-]+ ){0,3}(job|role|position|opportunit\w*)s?\b|\bseeking (new )?(job )?opportunit|\bhelp me find\b|\b(i was|i got|i'?ve been|recently) laid off\b|\bmy last day (at|with)\b|\b(know|knows) (anyone|someone|of anyone) (who'?s |who is |that'?s )?hiring\b|\bany(one)? (leads|referrals?) (for|would)\b|\bif your (team|company|org\w*) is hiring\b|\b(share|give) (me )?a referral\b|\brefer me\b/i;
  // Personal news: a new job, a goodbye, a promotion.
  const MY_NEWS = /\b(started|starting) a new (position|role|job)\b|\bhappy to share (that )?i('?ve| have) (started|joined)\b|\b(thrilled|excited|happy|delighted|humbled) to (announce|share) (that )?i('?ve| have)? ?(joined|started|accepted)\b|\bstepped (away|down) from\b|\bwork anniversary\b|\bgot promoted\b|\bi('?ve| have) been promoted\b|\b(reached|reaching|crossed|crossing|hit)\s+[$₹]?[\d,.]+\s?k?\+?\s+(in\s+)?(total\s+)?(earnings|followers|connections|subscribers)\b/i;
  const WE_HIRE = /\b(we'?re|we are|i'?m|i am)\s+(now\s+|actively\s+|currently\s+|also\s+|still\s+)?(hiring|recruiting)\b/i;
  const PERSONAL_MAIL = /@(gmail|yahoo|outlook|hotmail|rediffmail|ymail|protonmail|proton|icloud)\./i;
  const CITY_WORDS = 'bangalore|bengaluru|mumbai|pune|hyderabad|chennai|delhi|new delhi|gurgaon|gurugram|noida|kolkata|kochi|ahmedabad|jaipur|chandigarh|indore|coimbatore|remote|hybrid';
  const CITIES = new RegExp('\\b(' + CITY_WORDS + ')\\b', 'gi');
  const A_CITY = new RegExp('^(' + CITY_WORDS + '|india)$', 'i');

  // ---------- Red flags, in plain words ('scam' and 'fake' send a post to Noise as bait) ----------
  const FLAGS = [
    ['scam', /\b(registration|training|security|joining|processing|verification|documentation|document|kit|laptop|onboarding|interview)\s*(fee|fees|charges?|deposit|amount)\b|\brefundable (deposit|fee|amount)\b|\bpay\s*(₹|rs\.?|inr)\s*\d/i,
      'asks for a fee (real employers never charge you)'],
    ['scam', /\b(paid|guaranteed)\s+(referral|placement|job)s?\b|\breferral\s*(fee|charges?)\b|(₹|rs\.?|inr)\s*\d[\d,]*\s*(for|per)\s*(a\s*)?referral/i,
      'sells referrals or "guaranteed" jobs'],
    ['scam', /t\.me\/|telegram\.me\/|chat\.whatsapp\.com\/|\bjoin (our|my|the) (telegram|whatsapp) (group|channel)\b/i,
      'sends you to a Telegram or WhatsApp group'],
    ['scam', /\b(earn|income|salary)\b.{0,25}\b(daily|per day|a day|per week)\b|\bno (interview|experience)\b.{0,15}\b(needed|required)\b.{0,60}(₹|salary|lpa|per month)/i,
      'too-good pay for no experience'],
    ['fake', /\bcomment\s+(["“'‘#]?[\w-]+["”'’]?\s+)?(or\s+)?["“'‘]?(interested|yes|hiring|cv|resume|referral|done|apply)\b|\b(drop|share|comment) (your )?(cv|resume|email|mail id|email id)s?\s*(in|below)\s*(the )?comments?|\btype\s+["“'‘]?interested\b/i,
      'wants you to comment instead of applying'],
    ['fake', /\b(must|need to|make sure|kindly)\b.{0,20}\bfollow\b|\bfollow (me|us)\b.{0,25}\b(to|for|and)\b.{0,25}\b(dm|referral|details|link|updates|jobs)\b/i,
      'wants you to follow before you get details'],
    ['check', /forms\.gle\/|docs\.google\.com\/forms/i, 'applies through a Google Form, not a careers page'],
    ['check', /\b(dm|inbox|message) me\b|\bdrop (me )?a (dm|message)\b|\bin my (dm|inbox)\b/i, 'asks you to DM for details'],
    ['check', /\bwhatsapp (your |me your )?(cv|resume)\b|\+91[\s-]?\d{5}[\s-]?\d{5}.{0,25}whatsapp|whatsapp.{0,25}\+91/i, 'wants your CV on WhatsApp'],
  ];
  // Bait only counts as job bait when the post is about work.
  const JOB_TALK = /\b(hiring|jobs?|openings?|vacanc\w*|referrals?|cv|resume|freshers?|internships?|placements?|salary|work from home|wfh|part[- ]time|offer letter|interviews?|recruit\w*)\b/i;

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

  // ---------- Is this an opening? Signs for and against, added up (an idea we took from JobLens) ----------
  const ROLE_WORDS = 'engineers?|developers?|writers?|designers?|analysts?|managers?|interns?|leads?(?![ \\t]+[A-Za-z])|specialists?|executives?|associates?|consultants?|scientists?|architects?|marketers?|editors?|recruiters?|creators?|strategists?|directors?|officers?|coordinators?|representatives?|sdrs?|bdrs?|technicians?|modell?ers?|supervisors?|operators?|administrators?|programmers?|testers?|advisors?|advocates?|technologists?|accountants?|nurses?|teachers?|trainers?';
  const LOOKING_ROLE = new RegExp('\\b(looking for|seeking|searching for|hiring|we need)\\s*[:|–-]?\\s*(an?\\s+|our\\s+(first|next)\\s+|(experienced|skilled|talented|passionate|senior|junior|founding)\\s+)*([\\w&+/.-]+\\s+){0,3}(' + ROLE_WORDS + ')\\b', 'i');
  const CV_ASK = /\b(send|share|mail|email|drop|dm|whatsapp)( us| me)?( with)?( your)?( updated| latest)? (cv|resume|résumé|portfolio|profile)s?\b/i;
  const ADVICE = /\bif you'?re (hiring|recruiting|interviewing)\b|\b(hiring|hire|hired) your (first|next)\b|\byour (first|next) ([\w-]+\s+){0,2}hire\b|\bwithout hiring\b|\bbefore (you )?(hire|hiring)\b|\bhow (to|do i|do you|we|i) hire\b|\bwhen hiring\b|\bhiring (process|managers?|mistakes?|is broken|funnel|bar|advice|tips|playbook)\b|\bquestions (i'?d|to|you should) ask\b|\bas a hiring manager\b|\bstop hiring\b|\bdon'?t hire\b/i;
  const NEWS = /\b(aims?|plans?|planning|set|expected|expects?) to hire\b|\bhiring (update|news|spree|trends?|data|report|outlook|freeze)\b|\b(fy|q[1-4])\s?'?\d{2}\b|\bonboarded\b|\breportedly\b|\blay ?offs?\b|\bheadcount\b/i;
  const BRAG = /\b(thrilled|excited|proud|honou?red|humbled|delighted) to (announce|share)\b|\bgot (promoted|selected|placed)\b|\bcleared (the|my) interview\b|\bofficially (joined|started)\b/i;
  const LISTICLE = /\bsave this\b|\bwhich (one|question|tip|of these) (would|do) you\b|\bwhat would you add\b|\b\d+\s+(tips|mistakes|lessons|questions|things|ways|steps|signs|rules|reasons|habits)\b|\bhere'?s (how|what i|why)\b/i;
  const LETTER = /\bissue\s?#?\s?\d+\b|\b(this|today'?s|my latest|this week'?s|the latest|launch|first) (article|edition|issue|newsletter)\b|\bnewsletter\b|\bon (the|our|my) blog\b|\bsubscribe\b/i;
  const NOT_SUBJECT = /^(nobody|everyone|everybody|anyone|anybody|who|someone|somebody|companies|recruiters|people|no|startups|they|it|which|that|this|what|if)$/i;

  function jobScore(t, extra) {
    let s = 0;
    // Saying "we're hiring" counts once, however many ways it is said.
    let said = 0;
    if (WE_HIRE.test(t)) said = 5;
    else {
      const m = t.match(/\b([\w&.-]+)\s+(is|are)\s+(now\s+|actively\s+|currently\s+|still\s+)?hiring\b/i);
      if ((m && !NOT_SUBJECT.test(m[1])) || /^[^\p{L}\p{N}\n]*((now|urgent(ly)?|immediate(ly)?)\s+)?hiring\b|\bhiring\s*[|:–—]/imu.test(t)) said = 3;
      else if (/#(now)?hiring\b/i.test(t)) said = 2;
    }
    s += said;
    if (/\bjob openings?\b|\bopenings?\s+(for|in|at)\b|\b(immediate|current|multiple|new)\s+openings?\b|\b\d+\+?\s+openings\b|\bopen (roles?|positions?|reqs?)\b|\bvacanc(y|ies)\b/i.test(t)) s += 2;
    if (/\bapply (here|now|via|at|through|on|using|today|by|before|below)\b|\bto apply\b|\bapply\s*[:\-–]|\bapplications? (are |is )?(now )?(open|close)|\bhow to appl/i.test(t)) s += 3;
    if (CV_ASK.test(t)) s += 3;
    if (LOOKING_ROLE.test(t)) s += 2;
    if (/\bjoin (our|my|the) ([\w-]+\s+){0,2}team\b|\bjoin us\b|\bcome (work|build) with (us|me)\b/i.test(t)) s += 2;
    if (/\b(dm|inbox|message) me\b|\breach out (to me|directly)\b/i.test(t)) s += 1;
    if (/\b(full[- ]time|part[- ]time|internship|permanent role|contract role)\b/i.test(t)) s += 1;
    if (/\b(remote|hybrid|on-?site|in[- ]office)\b/i.test(t)) s += 1;
    if (/\b\d+\s?(?:[–-]\s?\d+\s?)?\+?\s?(yrs?|years?)\b(\s+of)?\s+(experience|exp)\b|\bexperience\s*[:\-–]\s*\d|\b\d+\+?\s?(yrs?|years?)\s+(in|of)\b/i.test(t)) s += 1;
    if (/\b(responsibilities|requirements|qualifications?|what you'?ll (do|work on|bring|own)|who you are|must[- ]haves?|nice[- ]to[- ]haves?|key skills|skills required|eligibility|job details|job description)\b|\b(role|location)\s*[:\-–]/i.test(t)) s += 1;
    if (/\b(ctc|lpa|salary|stipend|compensation|per annum|pay range)\b/i.test(t)) s += 1;
    if (extra.jobLink) s += 5;
    if (rolesIn(t).length >= 4 && /\b(opportunit(y|ies)|openings?|positions?|vacanc\w+|roles)\b/i.test(t)) s += 3;
    if (ADVICE.test(t)) s -= 4;
    if (NEWS.test(t)) s -= 3;
    if (BRAG.test(t)) s -= 2;
    if (LISTICLE.test(t)) s -= 2;
    if (LETTER.test(t)) s -= 2;
    return s;
  }

  // Freelance gigs: someone wants a piece of work done, not a full-time hire.
  const EXPERT_WANTED = /\b(looking for|seeking|searching for|need|want to hire|hiring|looking to (hire|connect with|collaborate with|work with)|in search of)\s*[:|–-]?\s+(an?\s+|some\s+|skilled\s+|experienced\s+|talented\s+|expert\s+|freelance\s+|reliable\s+|passionate\s+|top\s+)*([\w.&+/-]+\s+){0,3}?(experts?|freelancers?|developers?|specialists?|consultants?|partners?|builders?|agenc(y|ies)|contractors?)\b/i;
  // People selling their own services. Two signs, or one strong one, make a sales pitch.
  const SELLER = [
    /^[^\p{L}]*about me\b/imu,
    /\b(i|we)('re| are)? help(ing)? (businesses|companies|founders|brands|teams|coaches|agencies|startups|creators|b2b|saas|you)\b/i,
    /\binterested\?\s*(comment|dm|message|reach out|book|contact|drop)\b|\b(special|limited[- ]time) offer\b|\b(december|holiday|festive|diwali|new year|year[- ]end) (special|offer|sale)\b/i,
    /\b(my|our) services\b|\bservices (i|we) offer\b|\bwe offer\b|\bwhat i (offer|focus on|do)\b/i,
    /\bbook a (free )?(call|consultation|demo|discovery call)\b|\bfree (audit|consultation|strategy call)\b/i,
    /\bhire me\b|\b(i'?m|i am) (currently )?(available|open) for (new )?(projects|work|clients|freelance|collaborations?)\b|\bdm me (if|for) (you need|your|a free)\b|\blet'?s (work together|build (it|yours) together)\b/i,
    /\b(i'?m|i am) passionate about helping\b|\b(i|we) (build|create|design) (solutions|automations|websites|systems) (that|for) (help )?(businesses|companies|brands)\b/i,
    /\b[Ww]ith [A-Z][\w.-]+( [A-Z][\w.-]+)?,? you get\b/,
    /\bexplore (our|your) (bundle|plans?|packages?|services|offer)\b/i,
    /\bwe handle (the|your|everything)\b/i,
  ];
  const isSeller = t => SELLER.filter(re => re.test(t)).length >= 2 || SELLER[0].test(t) || /\bhire me\b/i.test(t);

  function gigScore(t) {
    let s = 0;
    if (/\b(project[- ]based|per project|paid (project|gig|work|collab\w*)|fixed[- ]price|contract (basis|role|position|project|work|gig)|on (a )?contract\b|short[- ]term (project|contract|engagement))/i.test(t)) s += 4;
    if (/\bfreelanc(e|er|ers)\b/i.test(t)) s += 3;
    if (EXPERT_WANTED.test(t)) s += 3;
    if (/\b(need|looking for|want|seeking) (someone|somebody|help|a hand|people)\b.{0,40}\b(who can|to (build|set up|setup|automate|create|fix|help|design|develop)|with (experience|expertise|skills?))\b/i.test(t)) s += 3;
    if (/\bcollaborate (with (us|me) )?on (an? |our |my )?(upcoming |new |exciting )?(projects?|build)\b|\b(for|on) (my|our) (upcoming|next|ongoing|new) projects?\b/i.test(t)) s += 2;
    if (/\b(dm|send|share|email|mail)( me| us)?( with)?( your)? (portfolio|work samples|samples|examples|past work|case studies)\b/i.test(t)) s += 2;
    if (/\b(contract|freelance)\b.{0,25}\b\d+\s*(months?|weeks?|mos?)\b/i.test(t)) s += 2;
    if (/\b(budget|payment|rate|hourly)\b.{0,20}(₹|\$|usd|inr|per hour|\/hr|negotiable)/i.test(t)) s += 1;
    if (SELLER.filter(re => re.test(t)).length) s -= 6;
    return s;
  }

  // ---------- The details of an opening ----------
  const ACRONYMS = /^(hr|ai|gtm|sdr|bdr|qa|ux|ui|it|ml|seo|api|crm|ae|cx|b2b|llm|poc|rfp)$/i;
  function tidyRole(s) {
    s = s.replace(/\s+/g, ' ').trim()
      .replace(/^((a|an|the|for|with|our|my|freshers?|are|is|we|am|looking|seeking|hiring|and|or|experienced|immediate|urgent|urgently|skilled|passionate|talented|top|first|next|new|founding)\s+)+/i, '')
      .replace(/[^\p{L}\p{N})+#]+$/u, '').replace(/^[^\p{L}\p{N}]+/u, '');
    s = s.replace(/\s+(at|@)\s+[A-Z][\w&.-]*(\s+[A-Z][\w&.-]*)*$/, '');
    if (!s) return null;
    if (s === s.toLowerCase() || s === s.toUpperCase()) s = s.toLowerCase().replace(/[\p{L}\p{N}]+/gu, w => w === 'n8n' ? w : ACRONYMS.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1));
    return s.length > 48 ? null : s;
  }
  const ROLE_END = '(?:' + ROLE_WORDS + '|experts?|freelancers?|contractors?|builders?)';
  const ROLE_PATTERNS = [
    /\brole\s*[:\-–]\s*([^\n|•,]{3,48})/i,
    new RegExp('\\b(?:hiring|looking for|seeking)\\s*[:|–-]?\\s*(?:an?\\s+|our\\s+(?:first|next)\\s+)?((?:[\\w&+./-]+\\s+){0,4}?' + ROLE_END + ')\\b', 'i'),
    new RegExp('[|•]\\s*((?:[\\w&+./-]+\\s+){0,4}?' + ROLE_END + ')\\b', 'i'),
  ];
  const HAS_ROLE = new RegExp('\\b' + ROLE_END + '\\b', 'i');
  function headlineRole(t) {
    for (const ln of t.split('\n').slice(0, 3)) {
      const m = ln.match(/^.{0,30}?\bhiring\b[ \t]*[:|–—-]?[ \t]*(?:for[ \t]+(?:the[ \t]+)?)?(.*)$/i);
      if (!m) continue;
      const r = m[1].split(/[|•📍]|[.!?;](?:\s|$)|\s(?:to|who|for|with|in|at|from)\s/u)[0].trim();
      if (r.length < 3 || r.length > 60 || /^(an?|someone|people|talent|across)\b/i.test(r) || !HAS_ROLE.test(r)) continue;
      return r;
    }
    return null;
  }
  const ROLES_ALL = new RegExp('\\b(?:[\\w&+.-]+\\s+){0,2}(?:' + ROLE_WORDS + ')\\b|\\bhead of [\\w&-]+', 'gi');
  const ROLE_STOP = /^(a|an|the|as|our|your|their|for|with|and|or|of|to|is|are|we|you|hiring|seeking|need|needs|looking|join|senior|junior|lead|experienced|skilled)$/;
  const rolesIn = t => [...new Set((t.match(ROLES_ALL) || []).map(x => {
    const w = x.toLowerCase().replace(/[^\p{L}\p{N}&+ -]+/gu, ' ').trim().split(/\s+/);
    while (w.length > 1 && ROLE_STOP.test(w[0])) w.shift();
    return w.slice(-2).join(' ').replace(/s$/, '');
  }))];
  function roleOf(t) {
    // A post listing many roles gets "several roles", not the first one it mentions.
    if (rolesIn(t).length >= 4) return 'Several roles';
    const h = headlineRole(t);
    if (h) { const r = tidyRole(h); if (r) return r; }
    for (const re of ROLE_PATTERNS) { const m = t.match(re); if (m) { const r = tidyRole(m[1]); if (r) return r; } }
    return null;
  }
  function details(t) {
    const place = [...new Set((t.replace(/\b(hybrid|remote)\s+(search|cloud|approach|models?|architecture|sensing|control)\b/gi, ' ').match(CITIES) || []).map(c => c[0].toUpperCase() + c.slice(1).toLowerCase()))].slice(0, 2).join(' · ');
    const pay = (t.match(/\d+(?:\.\d+)?\s?[–-]\s?\d+(?:\.\d+)?\s?(?:LPA|L)\b|\d+(?:\.\d+)?\s?LPA\b|₹\s?[\d,.]+\s?(?:L|lakh|k|K)?(?:\s?[–-]\s?₹?\s?[\d,.]+\s?(?:L|lakh|k|K)?)?(?:\s?(?:\/|per)\s?(?:month|mo|annum|year))?|\$\s?\d+k(?:\s?[–-]\s?\$?\d+k)?/i) || [])[0];
    const exp = (t.match(/\d+\s?(?:[–-]\s?\d+\s?)?\+?\s?(?:yrs?|years?)/i) || [])[0];
    const url = ((t.match(/https?:\/\/\S+|\b(?:forms\.gle|t\.me|chat\.whatsapp\.com)\/\S+/) || [])[0] || '').replace(/[).,]+$/, '');
    const mail = (t.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [])[0];
    return { role: roleOf(t), roles: rolesIn(t), place, pay, exp, url, mail };
  }

  // What kind of post is this, and if it is an opening, can you act on it?
  // extra (from the page): { mails: [...], urls: [...], jobLink } -- links LinkedIn renders outside the plain text.
  function assess(text, extra = {}) {
    const t = norm(text);
    const weHire = WE_HIRE.test(t);
    if (SEEKER.test(t) && !weHire) return { kind: 'seeker' };
    if (MY_NEWS.test(t) && !weHire) return { kind: 'news' };

    const flags = [];
    for (const [k, re, words] of FLAGS) if (re.test(t)) flags.push({ k, words });
    const talk = JOB_TALK.test(t);
    const pressure = LEADGEN.filter(([re]) => re.test(t)).map(([, w]) => w);
    const scam = talk && flags.some(f => f.k === 'scam');
    const bait = talk && (flags.some(f => f.k === 'fake') || pressure.length >= 3);
    const js = jobScore(t, extra), gs = gigScore(t);
    const gig = gs >= 4 && gs >= js;
    if (!gig && js < 4 && !scam && !bait) return { kind: 'other', js, gs };

    const d = details(t);
    const BADLINK = /forms\.gle|docs\.google\.com\/forms|t\.me|telegram\.me|whatsapp/i;
    const mails = [d.mail, ...(extra.mails || [])].filter(Boolean);
    const urls = [d.url, ...(extra.urls || [])].filter(Boolean);
    if (mails.some(m => PERSONAL_MAIL.test(m)) && !mails.some(m => !PERSONAL_MAIL.test(m))) flags.push({ k: 'check', words: 'personal email, not a company address' });
    const realLink = urls.find(u => !BADLINK.test(u));
    const realMail = mails.find(m => !PERSONAL_MAIL.test(m));
    if (realLink || realMail || extra.jobLink) for (let i = flags.length - 1; i >= 0; i--) if (/^asks you to DM/.test(flags[i].words)) flags.splice(i, 1);
    const applyHref = realLink || extra.jobLink || (realMail ? 'mailto:' + realMail : (mails[0] ? 'mailto:' + mails[0] : ''));
    const applyWord = realLink ? 'Apply' : extra.jobLink ? 'View job' : 'Email CV';
    // Ways to apply that are not a link or an email in the text
    const inComments = /\b(apply |job )?links? (is |are |'?s )?(in|below in) (the )?(first )?comments?\b|\blink in (the )?comments?\b|\bcheck (the )?(first )?comments? for (the )?(link|details)\b/i.test(t);
    const careersPage = /\b(job|req(uisition)?|position) ?(id|code)\b|\b(apply|available) (on|through|via|at) (our|the|their|its) (website|careers?( page| site| portal)?|portal)\b|\bcareers? (page|site|portal)\b|\bapply\b.{0,25}\b(careers?\.)?[\w-]+\.(com|io|in|co|ai|org|net|tech|app)\b/i.test(t);
    const contact = /\b(send|share|drop|mail|email) (me |us )?(your )?(updated )?(cv|resume|profile|portfolio)s?\b(?! (in|below) (the )?comments?)|\breach out (to me|directly)?\b|\bconnect with me\b|\bi ?('ll|will|can) refer\b|\b(dm|inbox|message) me\b|\bdm (us|me) (with|your)\b|\blet'?s talk\b/i.test(t);
    const canApply = !!(realLink || realMail || extra.jobLink || inComments || careersPage);
    const canAct = canApply || contact || mails.length > 0;

    // For gigs, "DM me", a personal email or no apply link is normal, not a warning.
    if (gig) for (let i = flags.length - 1; i >= 0; i--) if (flags[i].k === 'check') flags.splice(i, 1);
    if (pressure.length >= 3) flags.push({ k: 'fake', words: 'reads like a lead-gen post (' + pressure.slice(0, 4).join(', ') + ')', lead: true });

    let level = 'real';
    if (flags.some(f => f.k === 'scam')) level = 'scam';
    else if (flags.some(f => f.lead)) level = 'fake';
    else if (flags.some(f => f.k === 'fake')) level = (realLink || realMail || extra.jobLink) && (js >= 4 || gig) ? 'check' : 'fake'; // on a real opening, a real link outweighs comment-bait
    else if (flags.some(f => f.k === 'check')) level = 'check';
    const order = { scam: 0, fake: 1, check: 2 };
    flags.sort((a, b) => order[a.k] - order[b.k]);

    const routeNote = !(realLink || realMail || extra.jobLink) ? (inComments ? 'apply link is in the comments' : careersPage ? 'apply on their careers page' : '') : '';
    return { kind: 'job', gig, level, flags, d, js, gs, canApply, canAct, routeNote, applyHref: (realLink || realMail || extra.jobLink || mails.length) ? applyHref : '', applyWord };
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
      if (el.closest(SEL.text + ', .gl-top')) continue;
      if (el.childElementCount > 2) continue;
      const t = (el.textContent || '').trim();
      if (!t || t.length > 40) continue;
      const m = t.match(/^(\d{1,2})\s?(mo|yr|m|h|d|w)\b/);
      if (m) { const n = +m[1]; return { m: 0, h: 0, d: n, w: n * 7, mo: n * 30, yr: n * 365 }[m[2]]; }
    }
    return null;
  }

  // ---------- Reading the page ----------
  function feedPosts() {
    const out = new Set();
    document.querySelectorAll(SEL.post).forEach(li => {
      if (li.querySelector(SEL.text) || li.querySelector(SEL.actions)) out.add(li);
    });
    document.querySelectorAll(SEL.oldPost).forEach(el => out.add(el));
    return [...out].filter(el => !el.closest(SEL.outside) && !el.parentElement.closest(SEL.post));
  }
  function linksOf(post) {
    const box = post.querySelector(SEL.text);
    const mails = [], urls = [];
    let jobLink = null;
    post.querySelectorAll('a[href]').forEach(a => {
      let u;
      try { u = new URL(a.getAttribute('href'), location.href); } catch (e) { return; }
      if (u.protocol === 'mailto:') { if (box && box.contains(a)) mails.push(u.pathname); return; }
      if (/(^|\.)linkedin\.com$/.test(u.host)) {
        if (!jobLink && JOB_CARD.test(u.pathname)) jobLink = u.origin + u.pathname;
        return;
      }
      if (box && box.contains(a)) urls.push(u.href);
    });
    return { mails, urls, jobLink };
  }
  // Paid posts are left exactly as LinkedIn shows them: no label, not counted, not listed.
  function isAd(post) {
    const nodes = post.querySelectorAll('span, p, div, a');
    for (let i = 0; i < nodes.length && i < 300; i++) {
      const e = nodes[i];
      if (e.childElementCount) continue;
      const t = (e.textContent || '').trim();
      if (t.length < 60 && AD_LABEL.test(t) && !e.closest(SEL.text)) return true;
    }
    return false;
  }
  const extraFor = post => Object.assign(linksOf(post), { ad: isAd(post) });
  function postText(el) {
    const box = el.querySelector(SEL.text);
    return norm(box ? box.innerText : '').replace(/\s*(…|\.\.\.)\s*more$/i, '').trim();
  }

  // ---------- Bait outside job posts: "comment X and I'll send the PDF" ----------
  const GATED = /\b(i'?ll|i will|we'?ll|we will)\s+(send|dm|share|message|email|drop|give)\b|\bso (i|we) can (send|dm|share)\b|\b(to get|to receive|to unlock|for (instant )?access)\b|\band get (it|the|a|your)\b/i;
  function catchLine(text) {
    const asks = [];
    if (/\bcomment\s+["“'‘]([\w-]{1,20})["”'’]|\bdrop (a|an|your) ["“'‘]?\w+["”'’]? (below|in the comments)|\btype ["“'‘]?\w+["”'’]? (below|in the comments)/i.test(text) || /\b[Cc]omment\s+[A-Z0-9][A-Z0-9-]{1,19}\b/.test(text)) asks.push('comment');
    if (/\bfollow (me|for more|\w+ for)|must be following|make sure (you'?re|you are) following/i.test(text)) asks.push('follow');
    if (/\b(repost|reshare)\b|♻️/i.test(text)) asks.push('repost');
    if (!asks.length || !GATED.test(text)) return null;   // "drop your take in the comments" is a question, not a gate
    let prize = (text.match(/\b(pdf|guide|template|checklist|roadmap|notes|cheat ?sheet|e-?book|playbook|resources?|course|swipe file|blueprint|workflow|prompts?|database|list)\b/i) || [])[0];
    if (!prize) return null;
    prize = /^pdf$/i.test(prize) ? 'PDF' : prize.toLowerCase();
    let line = 'wants you to ' + (asks.length < 2 ? asks[0] : asks.slice(0, -1).join(', ') + ' and ' + asks[asks.length - 1]) + ' to get the ' + prize;
    if (/\bfree\b/i.test(text)) line += '. "Free" posts like this often lead to a paid course';
    return line;
  }

  // ---------- Is it about what you want? Your words, plus the words that travel with them ----------
  // A word you type switches on its family. Your words and a family's core words count 2; nearby words count 1.
  // A post needs 2 to be yours: one strong word, or two nearby ones.
  const FAMILIES = [
    { // Go-to-market
      core: ['gtm', 'go to market', 'gtm engineer', 'gtm engineering', 'growth engineer', 'revops', 'revenue operations', 'sales ops', 'sales operations', 'demand gen', 'demand generation', 'head of growth', 'growth marketer', 'clay'],
      near: ['outbound', 'inbound', 'pipeline', 'lead gen', 'lead generation', 'icp', 'cold email', 'cold outreach', 'outreach', 'reply rate', 'open rate', 'crm', 'hubspot', 'salesforce', 'apollo', 'enrichment', 'b2b', 'saas', 'founder', 'startup', 'prospecting', 'conversion', 'deliverability', 'revenue', 'arr', 'mrr', 'churn', 'sales', 'quota', 'lead routing', 'account executive', 'sdr', 'bdr', 'customer success', 'abm', 'intent data', 'smartlead', 'lemlist'],
    },
    { // Presales and solutions
      core: ['presales', 'pre sales', 'solutions engineer', 'solution engineer', 'sales engineer', 'sales engineering', 'solutions consultant', 'solution consultant', 'solutions architect', 'solution architect', 'technical sales', 'forward deployed engineer', 'value engineer', 'demo engineer', 'customer engineer'],
      near: ['demo', 'poc', 'proof of concept', 'rfp', 'discovery call', 'sales cycle', 'buyer', 'objection', 'stakeholder', 'enterprise sales', 'technical account manager'],
    },
    { // Automation and AI agents
      core: ['n8n', 'zapier', 'make.com', 'automation', 'ai agent', 'agentic', 'workflow automation', 'ai automation', 'power automate', 'automation engineer', 'automation expert', 'automation developer', 'ai engineer', 'prompt engineer', 'langchain', 'langgraph'],
      near: ['workflow', 'automate', 'automated', 'automating', 'llm', 'claude', 'claude code', 'chatgpt', 'openai', 'anthropic', 'gemini', 'gpt', 'mcp', 'api', 'webhook', 'no code', 'low code', 'rag', 'prompt', 'prompting', 'copilot', 'cursor', 'codex', 'voice agent', 'ai model', 'voice model', 'language model', 'model provider', 'vibe coding', 'integration', 'midjourney', 'ai tool', 'airtable', 'retool', 'ai assistant'],
    },
    { // Technical writing
      core: ['technical writer', 'technical writing', 'tech writer', 'documentation', 'api docs', 'api documentation', 'docs as code', 'developer docs', 'technical content writer', 'documentation engineer', 'content designer', 'developer advocate', 'docs engineer'],
      near: ['docs', 'openapi', 'swagger', 'developer experience', 'style guide', 'markdown', 'readme', 'knowledge base', 'release notes', 'user guide', 'mintlify', 'gitbook', 'docusaurus', 'information architecture'],
    },
  ];
  // Words that describe the kind of work, not the subject. They never decide relevance.
  const KIND_WORDS = /^(freelanc\w*|contract\w*|remote|hybrid|on-?site|part[- ]?time|full[- ]?time|internships?|interns?|gigs?|jobs?|roles?|work|openings?)$/i;
  // Posts from another trade (factories, mainframes, testing, cloud infrastructure). There "automation" means
  // something else, and only the exact words you typed count.
  const ELSEWHERE = /\b(plc|scada|conveyors?|material handling|mes (engineer|implementation|platforms?)|controls engineers?|commissioning|mainframe|rexx|hvac|it\/ot|industrial automation|process automation|building automation|test automation|qa automation|automation testing|selenium|infrastructure as code|cloudformation|terraform|ansible)\b/i;
  const AUTO_WORDS = /\bautomat(ion|ions|ed|e|es|ing)\b/gi;
  const canon = s => s.toLowerCase().replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();
  const singular = s => s.replace(/(es|s)$/, '');
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const phraseRe = p => new RegExp('(?<![\\p{L}\\p{N}])' + p.split(' ').map(esc).join('[\\s\\-_/]+') + '(?:s|es)?(?![\\p{L}\\p{N}])', 'iu');

  const wantWords = () => state.want.split(/[,;]+|\s+in\s+|\s+at\s+/i).map(w => w.trim()).filter(w => w.length > 1);
  let topicCache = { key: null };
  function topicList() {
    if (topicCache.key === state.want) return topicCache;
    const typed = wantWords()
      .map(w => canon(w.replace(/\b(roles?|jobs?|positions?|openings?|gigs?|work)\b/gi, '')))
      .filter(w => w.length > 1 && !KIND_WORDS.test(w) && !A_CITY.test(w));
    const items = new Map();
    typed.forEach(w => items.set(w, 3));   // 3 marks your own words; they weigh 2 like core words
    for (const f of FAMILIES) {
      const all = f.core.concat(f.near);
      if (!typed.some(w => all.some(x => x === w || singular(x) === singular(w)))) continue;
      f.core.forEach(x => items.has(x) || items.set(x, 2));
      f.near.forEach(x => items.has(x) || items.set(x, 1));
    }
    topicCache = { key: state.want, typed, list: [...items].map(([p, w]) => ({ p, w: Math.min(w, 2), mine: w === 3, re: phraseRe(p), all: new RegExp(phraseRe(p).source, 'giu') })) };
    return topicCache;
  }
  function relevance(text) {
    const set = topicList();
    if (!set.typed.length) return { any: false, score: 0, topics: [] };
    const elsewhere = ELSEWHERE.test(text);
    const t = elsewhere ? text.replace(AUTO_WORDS, ' ') : text;
    let score = 0;
    const hits = [];
    for (const it of set.list) {
      if (elsewhere && !it.mine) continue;
      const m = t.match(it.re);
      if (!m) continue;
      // What a post is about shows in its opening lines or comes up more than once; one mention deep inside counts less.
      const w = it.w === 2 && m.index > 300 && count1(t, it.all) < 2 ? 1 : it.w;
      score += w;
      hits.push({ w, s: m[0].replace(/\s+/g, ' '), i: m.index });
    }
    hits.sort((a, b) => b.w - a.w || b.s.length - a.s.length || a.i - b.i);
    const topics = [];
    for (const h of hits) {
      const s = h.s.toLowerCase();
      if (topics.some(x => x.toLowerCase().includes(s) || s.includes(x.toLowerCase()))) continue;
      topics.push(h.s);
      if (topics.length === 2) break;
    }
    return { any: true, score, topics };
  }

  // ---------- Four buckets: Apply, Gigs, Worth reading, Noise ----------
  const CATS = [
    ['apply', 'Apply'],
    ['gigs', 'Gigs'],
    ['read', 'Worth reading'],
    ['noise', 'Noise'],
  ];
  const NAME = Object.fromEntries(CATS);

  // The whole judgement for one post. Returns { cat, why, show, a, topics, catch }.
  // show says which single line the post gets: 'job' (a verdict on an opening), 'opening', 'bait', 'read' or 'noise'.
  function classify(text, extra = {}) {
    if (extra.ad) return { cat: 'ad', why: '', show: null };
    const t = norm(text).trim();
    const a = assess(t, extra);
    // An opening is yours when the role is yours. A job description mentions many tools in passing, so an opening
    // is judged by its title when it has one, and otherwise by the roles it names and its first lines.
    const titled = a.kind === 'job' && a.d.role && a.d.role !== 'Several roles';
    const rel = a.kind !== 'job' ? relevance(t) : titled ? relevance(a.d.role) : relevance(a.d.roles.join(' · ') + '\n' + t.slice(0, 200));
    if (a.kind === 'job') {
      if (a.level === 'scam') return { cat: 'noise', why: 'scam signs', show: 'bait', a };
      if (a.level === 'fake') return { cat: 'noise', why: 'bait', show: 'bait', a };
      if (rel.any && rel.score < 2) {
        const what = a.gig ? 'other work' : 'other role';
        const why = a.d.role === 'Several roles' ? 'other roles' : a.d.role ? what + ': ' + a.d.role : what;
        return { cat: 'noise', why, show: 'noise', a };
      }
      if (a.gig) return { cat: 'gigs', why: a.d.role || 'freelance', show: 'job', a, topics: rel.topics };
      if (a.canAct) return { cat: 'apply', why: a.d.role || 'an opening', show: 'job', a, topics: rel.topics };
      return { cat: 'read', why: 'an opening' + (a.d.role ? ' for ' + a.d.role : '') + ', but no way to apply in the post', show: 'opening', a, topics: rel.topics };
    }
    if (a.kind === 'seeker') return { cat: 'noise', why: 'someone looking for work', show: 'noise' };
    if (a.kind === 'news') return { cat: 'noise', why: 'personal news', show: 'noise' };
    const k = catchLine(t);
    if (k) return { cat: 'noise', why: 'bait', show: 'bait', catch: k };
    if (isSeller(t)) return { cat: 'noise', why: 'selling a service', show: 'noise' };
    if (count1(t, /\S+/g) < 20) return { cat: 'noise', why: 'too short to say much', show: 'noise' };
    const j = judge(t);
    if (j.signal === 'red') return { cat: 'noise', why: 'filler' + (j.giveaways[0] ? ', ' + j.giveaways[0].replace(/\s*\(.*\)$/, '') : ''), show: 'noise' };
    if (rel.any) return rel.score >= 2
      ? { cat: 'read', why: rel.topics.join(', '), show: 'read', topics: rel.topics }
      : { cat: 'noise', why: 'not about your topics', show: 'noise' };
    return j.signal === 'green' ? { cat: 'read', why: 'specific and to the point', show: 'read', topics: [] } : { cat: 'noise', why: 'little to it', show: 'noise' };
  }

  // ---------- Drawing ----------
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, fn) { const b = el('button', cls, text); b.type = 'button'; b.onclick = e => { e.preventDefault(); e.stopPropagation(); fn(e); }; return b; }
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  const VERDICT = { real: 'Real opening', check: 'Check first', fake: 'Bait', scam: 'Scam signs' };
  const done = new WeakMap();
  const info = new WeakMap();   // post -> what its card in the panel shows
  let nextId = 1;

  // The words of a post's line, as plain parts. Openings in Apply and Gigs get the fuller verdict below instead.
  function describe(r) {
    if (r.show === 'bait') {
      const scam = r.a?.level === 'scam';
      return { kind: 'bait', name: scam ? 'Scam signs' : 'Bait', why: r.catch || (r.a?.flags || []).filter(f => f.k !== 'check').map(f => f.words).slice(0, 2).join(' · ') };
    }
    if (r.show === 'opening') return { kind: 'read', name: NAME.read, why: r.why };
    if (r.show === 'read') return { kind: 'read', name: NAME.read, why: r.topics?.length ? 'about ' + r.topics.join(', ') : r.why };
    if (r.show === 'noise') return { kind: 'noise', name: NAME.noise, why: r.why };
    return null;
  }

  // One line per post: what bucket it is in, and why.
  function line(kind, name, why, fromImage) {
    const row = el('div', 'gl-line gl-l-' + kind);
    row.append(el('span', 'gl-l-name', name));
    if (why) row.append(el('span', 'gl-l-why', why));
    if (fromImage) row.append(el('span', 'gl-l-why gl-l-img', 'read from the image'));
    return row;
  }

  // ---------- Reading the words in a picture ----------
  // Some posts are only a poster ("We're hiring" on an image). For a post with almost no words and one big picture,
  // Tesseract reads the picture. It runs in Chrome's offscreen page, inside a worker, so LinkedIn's tab never waits
  // for it. One picture at a time; each is read once.
  const FEW_WORDS = 15;
  const words = t => count1(t || '', /[\p{L}\p{N}]{2,}/gu);
  const ocr = { got: new Map(), wait: [], busy: false, n: 0, ms: 0, max: 0, init: 0, fail: 0 };
  const imgKey = u => u.split('?')[0];
  function postImage(post) {
    for (const img of post.querySelectorAll(SEL.image)) {
      if (img.closest(SEL.text + ', .gl-top')) continue;
      const src = img.currentSrc || img.src || '';
      if (!/^https:\/\/media\.licdn\.com\//.test(src) || /profile-|company-logo|school-logo/.test(src)) continue;
      if (img.getBoundingClientRect().width < 300 && img.naturalWidth < 300) continue;
      return src;
    }
    return null;
  }
  // Tesseract's raw output, cut down to the lines that look like words.
  const tidyOcr = s => s.split('\n').map(l => l.replace(/\s+/g, ' ').trim())
    .filter(l => l.length >= 3 && count1(l, /\p{L}/gu) / l.length > 0.6).join('\n');
  // The words in a picture: text once read, '' when there is nothing useful, null while it is being read.
  function readImage(src) {
    const k = imgKey(src);
    if (ocr.got.has(k)) return ocr.got.get(k);
    if (!globalThis.chrome?.runtime?.id) { ocr.got.set(k, ''); return ''; }   // the demo page has no reader
    ocr.got.set(k, null);
    ocr.wait.push(src);
    pump();
    return null;
  }
  function pump() {
    if (ocr.busy || !ocr.wait.length) return;
    ocr.busy = true;
    const src = ocr.wait.shift();
    const end = (r) => {
      const text = r && !r.error && r.conf >= 45 ? tidyOcr(r.text || '') : '';
      ocr.got.set(imgKey(src), words(text) >= 4 ? text : '');
      if (r?.ms) { ocr.n++; ocr.ms += r.ms.ocr; ocr.max = Math.max(ocr.max, r.ms.ocr); ocr.init = Math.max(ocr.init, r.ms.init); }
      else ocr.fail++;
      const avg = ocr.n ? Math.round(ocr.ms / ocr.n) : 0;
      document.documentElement.dataset.glOcr = JSON.stringify({ read: ocr.n, failed: ocr.fail, avgMs: avg, maxMs: ocr.max, startMs: ocr.init, waiting: ocr.wait.length });
      console.info('[Greenlight] picture', r?.error ? 'failed: ' + r.error : (r.ms.ocr + ' ms, confidence ' + r.conf + ', ' + words(text) + ' words'));
      ocr.busy = false;
      tick();
      pump();
    };
    let over = false;
    const finish = r => { if (!over) { over = true; clearTimeout(late); end(r); } };
    const late = setTimeout(() => finish({ error: 'no answer from the reader' }), 45000);
    try { chrome.runtime.sendMessage({ type: 'gl-ocr', url: src }).then(finish, e => finish({ error: String(e?.message || e) })); }
    catch (e) { finish({ error: String(e?.message || e) }); }   // the extension was reloaded under this tab
  }

  // ---------- Is it really about your work? ----------
  // Keywords let in posts that only mention your topics (AI news when your words include "AI agent"). A small model,
  // bundled and run on the reader page, measures how close each Worth-reading post is in meaning to your words.
  // Too far, and it moves to Noise. It only ever moves posts out of Worth reading, never in; openings and gigs are
  // judged by their titles, as before. If the model can't run, the rules alone decide.
  const CLOSE_ENOUGH = 0.28;   // tested on 63 hand-sorted real posts: keeps all 10 useful ones, drops 5 of 22 off-topic.
                               // Stricter drops more off-topic posts but starts losing useful ones; a wrong move to Noise costs more.
  const near = { got: new Map(), wait: [], busy: false, off: false, n: 0, ms: 0 };
  const nearKey = t => state.want + '|' + t.slice(0, 600);
  // A number from 0 to 1 once measured, null while waiting, '' when it can't be measured.
  function closeness(text) {
    if (near.off || !state.want || !globalThis.chrome?.runtime?.id) return '';
    const k = nearKey(text);
    if (near.got.has(k)) return near.got.get(k);
    near.got.set(k, null);
    near.wait.push([k, text.slice(0, 1200)]);
    setTimeout(measure, 0);
    return null;
  }
  function measure() {
    if (near.busy || !near.wait.length) return;
    near.busy = true;
    const batch = near.wait.splice(0, 12);
    const want = state.want;
    let over = false;
    const finish = r => {
      if (over) return; over = true; clearTimeout(late);
      if (r?.scores) { batch.forEach(([k], i) => near.got.set(k, r.scores[i])); near.n += batch.length; near.ms += (r.ms?.each || 0) * batch.length; }
      else { batch.forEach(([k]) => near.got.set(k, '')); if (++near.fail >= 3) near.off = true; console.info('[Greenlight] meaning check failed:', r?.error); }
      document.documentElement.dataset.glMeaning = JSON.stringify({ measured: near.n, avgMs: near.n ? Math.round(near.ms / near.n) : 0, startMs: r?.ms?.start, off: near.off });
      near.busy = false;
      tick();
      measure();
    };
    const late = setTimeout(() => finish({ error: 'no answer' }), 60000);
    try { chrome.runtime.sendMessage({ type: 'gl-meaning', want, texts: batch.map(([, t]) => t) }).then(finish, e => finish({ error: String(e?.message || e) })); }
    catch (e) { finish({ error: String(e?.message || e) }); }
  }
  near.fail = 0;

  // Who wrote it: the last name link before the post's words ("Ananya likes this" comes first, the author after).
  function authorOf(post) {
    const box = post.querySelector(SEL.text);
    const links = [...post.querySelectorAll(SEL.author)].filter(a => !a.closest(SEL.text + ', .gl-top') && (a.innerText || '').trim());
    const before = box ? links.filter(a => a.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING) : [];
    const a = before[before.length - 1] || links.find(a => /•/.test(a.innerText)) || links[0];
    return a ? a.innerText.trim().split('\n')[0].replace(/\s*•.*$/, '').trim().slice(0, 40) : '';
  }
  const firstLine = t => ((t || '').split('\n').map(s => s.trim()).find(s => words(s) >= 2) || '').slice(0, 160);

  function mark(post) {
    const raw = postText(post);
    const src = words(raw) < FEW_WORDS && !isAd(post) ? postImage(post) : null;
    const seen = src ? readImage(src) : '';
    const text = seen ? (raw + '\n' + seen).trim() : raw;
    if (!text) return;   // nothing to read yet: a picture still being read, or a LinkedIn module
    const sig = text + '|' + state.want + '|' + post.querySelectorAll('a[href]').length;
    if (done.get(post) === sig) return;
    let r = classify(text, extraFor(post));
    if (r.show === 'read' && r.topics?.length) {
      const c = closeness(text);
      if (c === null) return;   // still being measured: sorted in a moment
      if (c !== '' && c < CLOSE_ENOUGH) r = { cat: 'noise', why: 'mentions ' + r.topics.join(', ') + ', but not about your work', show: 'noise' };
    }
    const first = !done.has(post);
    done.set(post, sig);
    post.querySelectorAll(':scope > .gl-top').forEach(n => n.remove());
    post.dataset.glCat = r.cat;
    post.dataset.glWhy = r.why || '';
    if (!post.dataset.glId) post.dataset.glId = nextId++;
    if (!r.show) return;

    const card = { author: authorOf(post), first: firstLine(raw) || firstLine(seen), image: !!seen };
    const top = el('div', 'gl-top');
    if (r.show === 'job') {
      const a = r.a, d = a.d;
      const head = el('div', 'gl-job');
      head.append(el('span', 'gl-verdict gl-v-' + a.level, VERDICT[a.level]));
      if (a.gig) head.append(el('span', 'gl-gig', 'Freelance'));
      if (a.applyHref) {
        const link = el('a', 'gl-apply', a.applyWord);
        link.href = a.applyHref; link.target = '_blank'; link.rel = 'noopener';
        link.addEventListener('click', () => buddy()?.cheer(link));
        head.append(link);
        card.href = a.applyHref; card.word = a.applyWord;
      }
      top.append(head);
      const parts = [d.role, d.place, d.pay, d.exp].filter(Boolean);
      if (parts.length) top.append(el('div', 'gl-facts', parts.join('  ·  ')));
      const notes = a.flags.map(f => f.words);
      if (a.routeNote) notes.unshift(a.routeNote);
      const age = ageDays(post);
      if (age != null && age >= 14) notes.push(Math.round(age / 7) + ' weeks old, may be filled');
      if (first || !post.dataset.glFp) { post.dataset.glFp = fingerprint(d, text); remember(post.dataset.glFp); }
      const mem = seenJobs[post.dataset.glFp];
      if (mem && mem.days.length >= 3) notes.push('seen on ' + mem.days.length + ' days since ' + shortDate(mem.first) + ' (repeat posts can mean a ghost job)');
      else if (mem && mem.days.length === 2) notes.push('seen before, on ' + shortDate(mem.first));
      if (seen) notes.push('read from the image');
      if (notes.length) top.append(el('div', 'gl-notes gl-n-' + a.level, cap(notes.slice(0, 3).join(' · '))));
      card.why = [VERDICT[a.level], d.role, d.place, d.pay].filter(Boolean).join(' · ');
      card.tone = a.level;
    } else {
      const d = describe(r);
      top.append(line(d.kind, d.name, d.why, !!seen));
      card.why = (d.kind === 'bait' ? d.name + ' · ' : '') + (d.why || '');
      card.tone = d.kind;
    }
    if (seen) card.why += ' · read from the image';
    info.set(post, card);
    post.prepend(top);
  }

  // ---------- The panel: four tabs in LinkedIn's right column. It stays on screen while you scroll. ----------
  let panel, listKey = null, last = {};
  // The right column is whichever column sits right of the middle of the window. Its class names change; its place doesn't.
  function railOf() {
    let best = null;
    document.querySelectorAll(SEL.rail).forEach(a => {
      const r = a.getBoundingClientRect();
      if (r.width >= 220 && r.left > innerWidth / 2 && (!best || r.left > best.r.left)) best = { a, r };
    });
    return best?.a || null;
  }
  function placePanel() {
    if (!panel) panel = el('section', 'gl-panel');
    const rail = railOf();
    if (rail) {
      panel.classList.remove('gl-inline');
      if (rail.firstElementChild !== panel) rail.prepend(panel);
      unpin(rail);
    } else {
      // A narrow window has no right column: the panel sits on top of the feed instead.
      const first = feedPosts()[0];
      if (!first?.parentElement) return false;
      panel.classList.add('gl-inline');
      if (panel.nextElementSibling !== first) first.parentElement.insertBefore(panel, first);
    }
    fitPanel();
    return true;
  }
  // LinkedIn pins its own block in the right column (an ad and the footer links). Two pinned things would overlap, and
  // the panel would cover the ad. So that block scrolls away like everything else; the ad itself is left as it is.
  const checked = new WeakSet();
  function unpin(rail) {
    for (const e of rail.querySelectorAll('div, section')) {
      if (checked.has(e) || panel.contains(e)) continue;
      checked.add(e);
      if (getComputedStyle(e).position === 'sticky') e.classList.add('gl-unpinned');
    }
  }
  // As tall as the window allows, so the list scrolls inside the panel and the panel never runs off screen.
  function fitPanel() {
    let s = panel.parentElement;
    while (s && s !== document.body && !/(auto|scroll)/.test(getComputedStyle(s).overflowY)) s = s.parentElement;
    const top = s && s !== document.body ? Math.max(0, s.getBoundingClientRect().top) : 0;
    const h = Math.max(280, innerHeight - top - 24) + 'px';
    if (panel.style.maxHeight !== h) panel.style.maxHeight = h;
  }

  function brand() {
    const b = el('span', 'gl-brand');
    const mark = btn('gl-mark' + (state.buddy ? ' is-awake' : ''), null, () => {
      state.buddy = !state.buddy; save();
      mark.classList.toggle('is-awake', state.buddy);
      mark.setAttribute('aria-pressed', String(state.buddy));
      if (globalThis.GreenlightBuddy) state.buddy ? GreenlightBuddy.wake(mark) : GreenlightBuddy.sleep(mark);
    });
    mark.setAttribute('aria-label', 'Greenlight buddy');
    mark.setAttribute('aria-pressed', String(!!state.buddy));
    mark.title = 'Tap to wake the buddy (an experiment)';
    b.append(mark, el('span', 'gl-name', 'Greenlight'));
    return b;
  }

  function drawPanel() {
    if (!placePanel()) return;
    const key = (asking ? 'ask|' : 'tabs|') + state.want + '|' + state.pick;
    if (panel.dataset.key !== key) {
      panel.dataset.key = key;
      panel.replaceChildren();
      listKey = null; last = {};
      asking ? drawAsk() : drawTabs();
    }
    if (!asking) refresh();
  }

  function drawTabs() {
    const head = el('div', 'gl-head');
    head.append(brand(), el('span', 'gl-for', state.want ? 'for ' + state.want : 'for everything'),
      btn('gl-change', 'Edit', () => { asking = true; drawPanel(); }));
    const tabs = el('div', 'gl-tabs');
    for (const [key, name] of CATS) {
      const t = btn('gl-tab gl-t-' + key + (state.pick === key ? ' is-on' : ''), null, () => {
        state.pick = key; save(); drawPanel();
        panel.querySelector('.gl-list').scrollTop = 0;
        const b = buddy(), badge = panel.querySelector('.gl-tab[data-cat="' + key + '"] .gl-n');
        if (b && badge) key === 'noise' ? b.refuse(badge, 'no') : badge.textContent === '0' ? b.refuse(badge, 'empty') : b.hatch(badge);
      });
      t.dataset.cat = key;
      t.append(el('span', 'gl-t-name', name), el('span', 'gl-n', '0'));
      tabs.append(t);
    }
    panel.append(head, tabs, el('div', 'gl-list'));
  }

  // Counts on the tabs, and the cards for the tab you picked. Cards come in feed order.
  function refresh() {
    const posts = feedPosts().filter(p => p.dataset.glCat);
    for (const [key] of CATS) {
      const n = posts.filter(p => p.dataset.glCat === key).length;
      const tab = panel.querySelector('.gl-tab[data-cat="' + key + '"]');
      if (!tab) continue;
      const badge = tab.querySelector('.gl-n');
      if (badge.textContent !== String(n)) {
        badge.textContent = n;
        if (last[key] != null && n > last[key]) {
          tab.classList.remove('gl-bump'); void tab.offsetWidth; tab.classList.add('gl-bump');
          if ((key === 'apply' || key === 'gigs') && buddy()) buddy().peek(badge);
        }
      }
      last[key] = n;
      tab.classList.toggle('gl-zero', n === 0);
    }
    const mine = posts.filter(p => p.dataset.glCat === state.pick && info.has(p));
    const k = mine.map(p => p.dataset.glId + ':' + p.dataset.glWhy).join('|');
    if (k === listKey) return;
    listKey = k;
    const list = panel.querySelector('.gl-list');
    const keep = list.scrollTop;
    list.replaceChildren(...(mine.length ? mine.map(cardFor) : [el('div', 'gl-empty', 'Nothing here in what has loaded so far. Scroll the feed and it keeps counting.')]));
    list.scrollTop = keep;
  }

  function cardFor(p) {
    const i = info.get(p);
    const c = el('div', 'gl-card');
    c.tabIndex = 0;
    c.setAttribute('role', 'button');
    const top = el('div', 'gl-card-top');
    top.append(el('span', 'gl-card-who', i.author || 'Someone'));
    if (i.href) {
      const a = el('a', 'gl-card-apply', i.word);
      a.href = i.href; a.target = '_blank'; a.rel = 'noopener';
      a.onclick = e => { e.stopPropagation(); buddy()?.cheer(a); };
      top.append(a);
    }
    c.append(top);
    if (i.first) c.append(el('div', 'gl-card-text', i.first));
    if (i.why) c.append(el('div', 'gl-card-why gl-w-' + i.tone, i.why));
    const go = () => { jump(p); const line = p.querySelector(':scope > .gl-top'); if (buddy() && line) buddy().fly(c, line); };
    c.onclick = go;
    c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    return c;
  }

  // Tapping a card brings its post into view and lights it up for a moment. The only time Greenlight moves the feed.
  function jump(p) {
    if (!p.isConnected) return;
    p.scrollIntoView({ behavior: 'smooth', block: 'start' });
    p.classList.remove('gl-flash'); void p.offsetWidth; p.classList.add('gl-flash');
    setTimeout(() => p.classList.remove('gl-flash'), 1800);
  }

  function drawAsk() {
    const head = el('div', 'gl-head');
    head.append(brand());
    panel.append(head);
    const box = el('div', 'gl-ask');
    box.append(el('div', 'gl-ask-q', 'What are you looking for?'));
    const f = el('form', 'gl-field');
    const input = el('input');
    input.placeholder = 'e.g. GTM, solutions engineer, n8n';
    input.value = state.want;
    input.setAttribute('aria-label', 'What you are looking for');
    f.append(input, el('button', 'gl-go', 'Sort my feed'));
    f.onsubmit = e => { e.preventDefault(); state.want = input.value.trim(); finish(); };
    box.append(f, el('div', 'gl-alt-note', 'Your words decide what counts as yours. Leave it empty to sort everything.'));
    panel.append(box);
    setTimeout(() => { try { input.focus({ preventScroll: true }); } catch (e) {} }, 0);
  }

  function finish() {
    asking = false; state.mode = 'set'; save();
    feedPosts().forEach(p => { done.delete(p); mark(p); });
    drawPanel();
  }

  // ---------- Run ----------
  function tick() {
    if (!window.__glDemo && !/^\/feed/.test(location.pathname)) { panel?.remove(); return; }
    if (!state.mode) asking = true;
    if (!CATS.some(([k]) => k === state.pick)) state.pick = 'apply';
    if (!asking) feedPosts().forEach(mark);
    drawPanel();
    saveJobs();
  }

  // A read-only hook for checking the rules against a real feed without changing the page.
  if (window.__glProbe) {
    window.__glAPI = { state, feedPosts, postText, assess, classify, describe, relevance, extraFor, ageDays, judge, linksOf, isAd,
      authorOf, postImage, tidyOcr, sort: (text, post) => classify(text, post ? extraFor(post) : {}) };
    return;
  }

  store.get(KEY, saved => {
    if (saved) state = Object.assign(state, saved);
    store.get(JOBS, j => {
      if (j) seenJobs = j;
      tick();
      let pending = false;
      new MutationObserver(muts => {
        if (pending) return;
        if (muts.every(m => [...m.addedNodes, ...m.removedNodes].every(n => n.nodeType === 1 && n.closest?.('.gl-panel, .gl-top, .gl-buddy-layer') || (n.className && /\bgl-/.test(n.className))))) return;
        pending = true;
        setTimeout(() => { pending = false; tick(); }, 300);
      }).observe(document.body, { childList: true, subtree: true });
      let fit = 0;
      addEventListener('resize', () => { clearTimeout(fit); fit = setTimeout(() => panel && drawPanel(), 200); });
    });
  });
})();
