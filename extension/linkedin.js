// Greenlight for LinkedIn, v0.17.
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

  // A memory that keeps only its newest entries, so a long LinkedIn session can't grow it without end.
  function lru(max) {
    const m = new Map();
    return {
      has: k => m.has(k),
      get(k) { if (!m.has(k)) return undefined; const v = m.get(k); m.delete(k); m.set(k, v); return v; },
      set(k, v) { m.delete(k); m.set(k, v); if (m.size > max) m.delete(m.keys().next().value); },
      delete: k => m.delete(k),
      keys: () => [...m.keys()],
      get size() { return m.size; },
    };
  }

  // Only ordinary web addresses and email links ever become buttons. Anything else (javascript:, data:, file:) is dropped.
  function safeHref(h) {
    if (!h || !String(h).trim()) return '';
    try {
      const u = new URL(h, globalThis.location?.href || 'https://www.linkedin.com/');
      return /^(https?|mailto):$/.test(u.protocol) && !u.username && !u.password ? u.href : '';
    } catch (e) { return ''; }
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

  // ---------- Links that borrow a famous company's name ----------
  // "infosys-careers.in" or "g00gle-jobs.com" puts a big name on a site the company doesn't own. The company's own
  // addresses and the big hiring platforms (Workday, Greenhouse, Lever...) are fine. A warning only: nothing is hidden.
  const BRANDS = [
    ['google', 'Google', 'google.com google.co.in withgoogle.com googleusercontent.com googleapis.com googleblog.com goo.gl g.co'],
    ['microsoft', 'Microsoft', 'microsoft.com microsoftonline.com microsoft365.com'],
    ['amazon', 'Amazon', 'amazon.com amazon.in amazon.jobs aboutamazon.com aboutamazon.in amazon.science amazonaws.com'],
    ['linkedin', 'LinkedIn', 'linkedin.com lnkd.in licdn.com'],
    ['tcs', 'TCS', 'tcs.com tcsion.com'],
    ['infosys', 'Infosys', 'infosys.com infosysbpm.com'],
    ['wipro', 'Wipro', 'wipro.com'],
    ['accenture', 'Accenture', 'accenture.com'],
    ['deloitte', 'Deloitte', 'deloitte.com'],
    ['cognizant', 'Cognizant', 'cognizant.com'],
    ['capgemini', 'Capgemini', 'capgemini.com'],
    ['hcl', 'HCL', 'hcltech.com hcl.com hclsoftware.com'],
    ['ibm', 'IBM', 'ibm.com'],
    ['oracle', 'Oracle', 'oracle.com oraclecloud.com'],
    ['adobe', 'Adobe', 'adobe.com adobe.io'],
    ['salesforce', 'Salesforce', 'salesforce.com'],
    ['hubspot', 'HubSpot', 'hubspot.com'],
    ['zoho', 'Zoho', 'zoho.com zoho.in zohocorp.com zohorecruit.com zohorecruit.in'],
    ['freshworks', 'Freshworks', 'freshworks.com'],
    ['flipkart', 'Flipkart', 'flipkart.com flipkartcareers.com'],
    ['razorpay', 'Razorpay', 'razorpay.com'],
    ['paytm', 'Paytm', 'paytm.com'],
    ['swiggy', 'Swiggy', 'swiggy.com swiggy.in'],
    ['zomato', 'Zomato', 'zomato.com'],
    ['airtel', 'Airtel', 'airtel.in airtel.com'],
    ['netflix', 'Netflix', 'netflix.com netflix.net'],
    ['nvidia', 'NVIDIA', 'nvidia.com'],
    ['openai', 'OpenAI', 'openai.com chatgpt.com'],
    ['anthropic', 'Anthropic', 'anthropic.com claude.ai claude.com'],
  ].map(([key, name, own]) => {
    // Letters that pass for others in a web address: g00gle, rnicrosoft, amaz0n. Short names must match exactly, at the start.
    const LOOKS = { o: '[o0]', i: '[i1l]', l: '[l1i]', e: '[e3]', a: '[a4]', s: '[s5]', t: '[t7]', m: '(?:m|rn)', w: '(?:w|vv)', g: '[g9q]', b: '[b8]' };
    const re = key.length >= 5 ? new RegExp(key.split('').map(c => LOOKS[c] || c).join('')) : new RegExp('^' + key);
    return { key, name, own: own.split(' '), re };
  });
  // Hiring platforms host every company's jobs at company.platform.com: a big name there is normal.
  const PLATFORMS = ['myworkdayjobs.com', 'myworkdaysite.com', 'workday.com', 'greenhouse.io', 'lever.co', 'ashbyhq.com', 'smartrecruiters.com',
    'icims.com', 'taleo.net', 'successfactors.com', 'successfactors.eu', 'workable.com', 'keka.com', 'darwinbox.in', 'darwinbox.com',
    'naukri.com', 'instahyre.com', 'wellfound.com', 'cutshort.io', 'hirist.tech', 'iimjobs.com', 'freshteam.com', 'recruitee.com',
    'teamtailor.com', 'bamboohr.com', 'jobvite.com', 'eightfold.ai', 'phenompeople.com'];
  const TLD = 'com|in|co|io|net|org|ai|app|tech|xyz|top|site|online|live|info|biz|me|us|uk|cc|ly|gl|link|click|store|shop|jobs|careers|work|today|club|space|website|pro|dev|cloud|digital|global|world|news|support|services|solutions|agency|group|team|life|one|vip|icu|buzz|fun';
  const DOMAINS = new RegExp('(?<![\\w.-])(?:https?:\\/\\/)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:' + TLD + '))(?![\\w-])', 'gi');
  const under = (host, d) => host === d || host.endsWith('.' + d);
  const hostOf = u => { try { return new URL(/^[a-z]+:/i.test(u) ? u : 'https://' + u).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return ''; } };
  // Every web address and email domain in the post (and its links) that uses a big name it doesn't own.
  function lookalikes(text, urls = []) {
    const hosts = new Set();
    for (const m of (text || '').matchAll(DOMAINS)) hosts.add(m[1].toLowerCase().replace(/^www\./, ''));
    for (const u of urls) { const h = /^mailto:/i.test(u) ? u.split('@')[1] || '' : hostOf(u); if (h) hosts.add(h.toLowerCase()); }
    const out = [];
    for (const host of hosts) {
      if (PLATFORMS.some(d => under(host, d))) continue;
      const parts = host.split(/[.-]+/).slice(0, -1);   // the name, without its ending (.com, .in)
      const b = BRANDS.find(b => !b.own.some(d => under(host, d)) && parts.some(p => b.re.test(p)));
      if (b) out.push({ host, brand: b.name, own: b.own[0] });
    }
    return out;
  }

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
    if (/\b\d+\s*(?:[–-]\s*\d+\s*)?(weeks?|months?)\s+(contract|project|engagement|gig)\b/i.test(t)) s += 2;
    if (/(^|[.!\n]\s*)paid[.!]?(\s|$)/im.test(t)) s += 1;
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
      const r = m[1].replace(/^[\s!.:;|–—-]+/, '').split(/[|•📍,]|[.!?;](?:\s|$)|\s(?:to|who|for|with|in|at|from)\s/u)[0].trim();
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
    // A site or email that borrows a big company's name: a warning, never a reason to hide the post
    const fakes = lookalikes(t, urls.concat(mails.map(m => 'mailto:' + m)));
    for (const x of fakes.slice(0, 2)) flags.push({ k: 'link', words: x.host + ' is not ' + x.own });
    const borrowed = h => fakes.some(x => x.host === h);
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
    else if (flags.some(f => f.k === 'fake')) {
      // On a real opening, a real link outweighs comment-bait. A link that borrows a big name doesn't count as real.
      const trusted = (realLink && !borrowed(hostOf(realLink))) || (realMail && !borrowed((realMail.split('@')[1] || '').toLowerCase())) || extra.jobLink;
      level = trusted && (js >= 4 || gig) ? 'check' : 'fake';
    }
    else if (flags.some(f => f.k === 'check' || f.k === 'link')) level = 'check';
    const order = { scam: 0, fake: 1, link: 2, check: 3 };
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
  function ageDays(post) { return ageOf(post)?.days ?? null; }
  function ageOf(post) {
    const nodes = post.querySelectorAll('span, time, p, a, div');
    for (let i = 0; i < nodes.length && i < 400; i++) {
      const el = nodes[i];
      if (el.closest(SEL.text + ', .gl-top')) continue;
      if (el.childElementCount > 2) continue;
      const t = (el.textContent || '').trim();
      if (!t || t.length > 40) continue;
      const m = t.match(/^(\d{1,2})\s?(mo|yr|m|h|d|w)\b/);
      if (m) { const n = +m[1]; return { days: { m: 0, h: 0, d: n, w: n * 7, mo: n * 30, yr: n * 365 }[m[2]], label: n + m[2] }; }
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
      if (!/^https?:$/.test(u.protocol)) return;   // only ordinary web addresses can become an Apply button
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
      about: 'go-to-market: outbound sales, pipeline, cold email, ICP, lead generation and revenue',
      core: ['gtm', 'go to market', 'gtm engineer', 'gtm engineering', 'growth engineer', 'revops', 'revenue operations', 'sales ops', 'sales operations', 'demand gen', 'demand generation', 'head of growth', 'growth marketer', 'clay'],
      near: ['outbound', 'inbound', 'pipeline', 'lead gen', 'lead generation', 'icp', 'cold email', 'cold outreach', 'outreach', 'reply rate', 'open rate', 'crm', 'hubspot', 'salesforce', 'apollo', 'enrichment', 'b2b', 'saas', 'founder', 'startup', 'prospecting', 'conversion', 'deliverability', 'revenue', 'arr', 'mrr', 'churn', 'sales', 'quota', 'lead routing', 'account executive', 'sdr', 'bdr', 'customer success', 'abm', 'intent data', 'smartlead', 'lemlist'],
    },
    { // Presales and solutions
      about: 'presales and solutions engineering: demos, discovery calls, POCs, RFPs and technical buyers',
      core: ['presales', 'pre sales', 'solutions engineer', 'solution engineer', 'sales engineer', 'sales engineering', 'solutions consultant', 'solution consultant', 'solutions architect', 'solution architect', 'technical sales', 'forward deployed engineer', 'value engineer', 'demo engineer', 'customer engineer'],
      near: ['demo', 'poc', 'proof of concept', 'rfp', 'discovery call', 'sales cycle', 'buyer', 'objection', 'stakeholder', 'enterprise sales', 'technical account manager'],
    },
    { // Automation and AI agents
      about: 'business automation: workflows with n8n, Zapier and AI agents built for clients',
      core: ['n8n', 'zapier', 'make.com', 'automation', 'ai agent', 'agentic', 'workflow automation', 'ai automation', 'power automate', 'automation engineer', 'automation expert', 'automation developer', 'ai engineer', 'prompt engineer', 'langchain', 'langgraph'],
      near: ['workflow', 'automate', 'automated', 'automating', 'llm', 'claude', 'claude code', 'chatgpt', 'openai', 'anthropic', 'gemini', 'gpt', 'mcp', 'api', 'webhook', 'no code', 'low code', 'rag', 'prompt', 'prompting', 'copilot', 'cursor', 'codex', 'voice agent', 'ai model', 'voice model', 'language model', 'model provider', 'vibe coding', 'integration', 'midjourney', 'ai tool', 'airtable', 'retool', 'ai assistant'],
    },
    { // Technical writing
      about: 'technical writing: documentation, API docs and developer guides',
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
    const abouts = FAMILIES.filter(f => typed.some(w => f.core.concat(f.near).some(x => x === w || singular(x) === singular(w)))).map(f => f.about);
    topicCache = { key: state.want, typed, abouts, list: [...items].map(([p, w]) => ({ p, w: Math.min(w, 2), mine: w === 3, re: phraseRe(p), all: new RegExp(phraseRe(p).source, 'giu') })) };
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
  const done = new WeakMap();   // post box -> what it was last sorted on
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
  function line(kind, name, why, fromImage, pic) {
    const row = el('div', 'gl-line gl-l-' + kind);
    row.append(el('span', 'gl-l-name', name));
    if (why) row.append(el('span', 'gl-l-why', why));
    if (fromImage) row.append(el('span', 'gl-l-why gl-l-img', 'read from the image'));
    else if (PIC_NOTE[pic]) row.append(el('span', 'gl-l-why gl-l-img', PIC_NOTE[pic]));
    return row;
  }

  // ---------- Reading the words in a picture ----------
  // Some posts are only a poster ("We're hiring" on an image). For a post with almost no words and big pictures,
  // Tesseract reads up to three of them (the job is sometimes on the second). It runs in Chrome's offscreen page,
  // inside a worker, so LinkedIn's tab never waits for it. One picture at a time. English only: other scripts come
  // out as nothing, and the post is sorted on its own words.
  const FEW_WORDS = 15;
  const words = t => count1(t || '', /[\p{L}\p{N}]{2,}/gu);
  // got: picture -> its words ('' when none, null while reading). how: 'read', 'none' (no words in it), 'unclear'
  // (words, but too blurry to trust) or 'failed' (the reader broke). Both forget the oldest pictures past 200.
  const ocr = { got: lru(200), how: lru(200), wait: [], busy: false, n: 0, ms: 0, max: 0, init: 0, fail: 0 };
  const imgKey = u => u.split('?')[0];
  function postImages(post) {
    const out = [];
    for (const img of post.querySelectorAll(SEL.image)) {
      if (img.closest(SEL.text + ', .gl-top')) continue;
      const src = img.currentSrc || img.src || '';
      if (!/^https:\/\/media\.licdn\.com\//.test(src) || /profile-|company-logo|school-logo/.test(src)) continue;
      if (img.getBoundingClientRect().width < 300 && img.naturalWidth < 300) continue;
      if (!out.some(s => imgKey(s) === imgKey(src))) out.push(src);
      if (out.length === 3) break;
    }
    return out;
  }
  const postImage = post => postImages(post)[0] || null;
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
      const text = r && !r.error ? tidyOcr(r.text || '') : '';
      const ok = r && !r.error && r.conf >= 45 && words(text) >= 4;
      ocr.got.set(imgKey(src), ok ? text : '');
      ocr.how.set(imgKey(src), ok ? 'read' : !r || r.error ? 'failed' : words(text) >= 4 ? 'unclear' : 'none');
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
  const CLOSE_ENOUGH = 0.32;   // tested on 63 hand-sorted real posts, comparing with your words and their fields' descriptions:
                               // keeps all 10 useful ones, drops 7 of 22 off-topic. 0.34 starts losing useful ones.
  // got: what the model read -> its closeness (forgets the oldest past 400). ok: it has answered at least once.
  // Three failures in a row pause it for 1, 2, 4... up to 10 minutes; then it tries again. Meanwhile the rules decide.
  const near = { got: lru(400), wait: [], busy: false, ok: false, fails: 0, offUntil: 0, pauses: 0, round: 0, n: 0, ms: 0 };
  // What a post is compared with: each of your words, plus a plain description of each field your words belong to.
  const probes = () => wantWords().concat(topicList().abouts || []).join(';');
  // What the model reads. A long post becomes its opening, the sentences that name your words, a role or pay, and its
  // ending, so a job buried under a long story still counts. Reading every word would be slower, not better.
  const MEANING_MAX = 1200;
  function meaningInput(text) {
    const t = (text || '').trim();
    if (t.length <= MEANING_MAX) return t;
    const head = t.slice(0, 450), tail = t.slice(-250);
    const mine = topicList().list || [];
    const keep = [];
    let room = MEANING_MAX - head.length - tail.length - 10;
    for (const s of t.slice(450, -250).split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean)) {
      if (room < 40) break;
      const yours = mine.some(it => it.w === 2 && it.re.test(s));
      const job = HAS_ROLE.test(s) && /\b(hiring|looking for|seeking|role|position|opening|join)\b/i.test(s);
      const terms = /\b(lpa|ctc|salary|stipend|budget|per (month|hour|project)|remote|hybrid)\b|₹|\$\s?\d/i.test(s);
      if (yours || job || terms) { const piece = s.slice(0, room); keep.push(piece); room -= piece.length + 3; }
    }
    return [head, ...keep, tail].join(' … ');
  }
  const meaningOn = () => !!state.want && !!globalThis.chrome?.runtime?.id;
  const meaningPaused = () => Date.now() < near.offUntil;
  // A number from 0 to 1 once measured, null while waiting, '' when it can't be measured (the rules decide).
  function closeness(text) {
    if (!meaningOn() || meaningPaused()) return '';
    const input = meaningInput(text);
    const k = probes() + '|' + input;   // the exact words the model reads: two posts never share an answer
    if (near.got.has(k)) return near.got.get(k);
    near.got.set(k, null);
    near.wait.push([k, input]);
    setTimeout(measure, 0);
    return null;
  }
  function measure() {
    if (near.busy || !near.wait.length || meaningPaused()) return;
    near.busy = true;
    const batch = near.wait.splice(0, 12);
    const want = probes();
    let over = false;
    const finish = r => {
      if (over) return; over = true; clearTimeout(late);
      if (r?.scores) {
        batch.forEach(([k], i) => near.got.set(k, r.scores[i]));
        near.n += batch.length; near.ms += (r.ms?.each || 0) * batch.length;
        near.ok = true; near.fails = 0; near.pauses = 0;
      } else {
        batch.forEach(([k]) => near.got.set(k, ''));
        console.info('[Greenlight] meaning check failed:', r?.error);
        if (++near.fails >= 3) pauseMeaning();
      }
      document.documentElement.dataset.glMeaning = JSON.stringify({ measured: near.n, avgMs: near.n ? Math.round(near.ms / near.n) : 0, startMs: r?.ms?.start, paused: meaningPaused() });
      near.busy = false;
      tick();
      measure();
    };
    // The first answer includes starting the model (a few seconds); after that a batch takes a second or two.
    const late = setTimeout(() => finish({ error: 'no answer' }), near.ok ? 15000 : 30000);
    try { chrome.runtime.sendMessage({ type: 'gl-meaning', want, texts: batch.map(([, t]) => t) }).then(finish, e => finish({ error: String(e?.message || e) })); }
    catch (e) { finish({ error: String(e?.message || e) }); }
  }
  function pauseMeaning() {
    near.fails = 0;
    const ms = Math.min(10, 2 ** near.pauses++) * 60000;
    near.offUntil = Date.now() + ms;
    near.wait.splice(0).forEach(([k]) => near.got.set(k, ''));   // posts still waiting: the rules decide for now
    setTimeout(() => {
      near.offUntil = 0;
      near.got.keys().forEach(k => { if (near.got.get(k) === '') near.got.delete(k); });
      near.round++;   // every post is looked at again, so the ones the rules sorted alone get measured now
      tick();
    }, ms + 50);
  }

  // Who wrote it: the last name link before the post's words ("Ananya likes this" comes first, the author after).
  function authorOf(post) {
    const box = post.querySelector(SEL.text);
    const links = [...post.querySelectorAll(SEL.author)].filter(a => !a.closest(SEL.text + ', .gl-top') && (a.innerText || '').trim());
    const before = box ? links.filter(a => a.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING) : [];
    const a = before[before.length - 1] || links.find(a => /•/.test(a.innerText)) || links[0];
    return a ? norm(a.innerText).trim().split('\n')[0].replace(/\s*•.*$/, '').trim().slice(0, 40) : '';
  }
  const firstLine = t => ((t || '').split('\n').map(s => s.trim()).find(s => words(s) >= 2) || '').slice(0, 160);
  const clip = (s, n) => s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n - 1) > n * .6 ? s.lastIndexOf(' ', n - 1) : n - 1).replace(/[\s,.;:–-]+$/, '') + '…';
  // The post's opening sentence, without leading emoji or decoration: what a reader sees as its headline.
  function headline(t) {
    const line = firstLine(t).replace(/^[^\p{L}\p{N}"“'‘(]+/u, '');
    const sentence = (line.match(/^.{20,}?[.!?](?=\s|$)/) || [line])[0];
    return clip(sentence.trim(), 110);
  }
  const minutesOf = n => Math.max(1, Math.round(n / 230));      // reading at about 230 words a minute
  // For a gig: what they need, how long or how much, and how to answer.
  function gigFacts(t) {
    const sentences = t.split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean);
    const ask = (sentences.find(x => /\b(looking for|need|needs|seeking|hiring|want(ed)?|in search of)\b/i.test(x)) || headline(t))
      .replace(/^[^\p{L}\p{N}]+/u, '').replace(/^(freelance|contract|gig|hiring|need help)\s*[:–-]\s*/i, '').replace(/[.!]+$/, '').trim();
    const money = (t.match(/(₹|\$|rs\.?\s?|inr\s?)\s?[\d,.]+\s?(k|l|lakh|lpa)?(\s?[–-]\s?(₹|\$)?\s?[\d,.]+\s?(k|l|lakh)?)?(\s?(\/|per)\s?(hr|hour|month|project|day))?/i) || [])[0];
    const span = (t.match(/\b\d+\s*(?:[–-]\s*\d+\s*)?(?:weeks?|months?|days?)\b/i) || [])[0];
    const reach = /\b(dm|inbox|message) me\b|\bdrop (me )?a (dm|message)\b|\bdm (us|me) (with|your)\b/i.test(t) ? 'They want a DM'
      : /\bcomment\b/i.test(t) ? 'They ask for a comment' : '';
    const proof = /\b(portfolio|work samples|samples|past work|case stud(y|ies))\b/i.test(t) ? 'with your portfolio' : '';
    return { ask: cap(clip(ask, 96)), terms: (money || span || (/\bpaid\b/i.test(t) ? 'Paid' : '')).trim().replace(/[.,]+$/, ''), reach: [reach, proof].filter(Boolean).join(' ') };
  }
  // A warning in two words, for the card. The full sentence shows when you open it.
  const SHORT_WARN = [[/personal email/, 'personal email'], [/ is not /, 'lookalike link'], [/DM for details/, 'DM only'],
    [/Google Form/, 'Google Form'], [/WhatsApp/, 'WhatsApp'], [/comment instead/, 'comment bait'], [/follow before/, 'follow first'],
    [/weeks old/, 'old post'], [/in the comments/, 'link in comments'], [/careers page/, 'careers page']];
  const shortWarn = w => (SHORT_WARN.find(([re]) => re.test(w)) || [null, 'check'])[1];
  // How fresh a gig is matters: the first good replies usually win it.
  function freshness(age) {
    if (!age) return '';
    if (age.days <= 1) return age.label + ' ago · early';
    if (age.days <= 4) return age.label + ' ago';
    return age.label + ' ago · may be taken';
  }
  // Noise, grouped the way you'd explain it to a friend.
  function groupOf(why, show) {
    if (show === 'bait') return 'Bait and scams';
    if (/^mentions /.test(why)) return 'Your topics, but not your work';
    if (/^other (role|roles|work)/.test(why)) return 'Openings, not yours';
    if (why === 'someone looking for work') return 'People looking for work';
    if (why === 'personal news') return 'Personal news';
    if (why === 'selling a service') return 'Selling something';
    if (/^(filler|too short|little to it)/.test(why)) return 'Filler';
    if (why === 'not about your topics') return 'Not your topics';
    return 'Other';
  }

  // ---------- Every post Greenlight has sorted, kept by who wrote it and how it starts ----------
  // LinkedIn can throw away a post's box as you scroll and build a new one later. The panel keeps its own list, so its
  // counts, "seen" and "caught up" don't depend on which boxes happen to be on the page right now.
  const ledger = new Map();   // key -> { id, key, cat, why, seen, info, node }
  const LEDGER_MAX = 1000;
  let waiting = 0;            // posts still being read (a picture, or the meaning check), counted on every pass
  const URN = /urn:li:(activity|ugcPost|share):\d+/;
  function keyOf(post) {
    if (post.dataset.glKey) return post.dataset.glKey;
    const own = post.getAttribute('data-urn') || post.querySelector('[data-urn*="urn:li:activity"], [data-urn*="urn:li:ugcPost"], [data-urn*="urn:li:share"]')?.getAttribute('data-urn') || '';
    const link = post.querySelector('a[href*="urn:li:activity:"], a[href*="urn:li:ugcPost:"], a[href*="urn:li:share:"]')?.getAttribute('href') || '';
    const urn = (own.match(URN) || link.match(URN) || [])[0];
    const start = postText(post).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 12).join(' ');
    const k = urn ? 'u:' + urn : 'a:' + authorOf(post) + '|' + start + (words(start) < 12 ? '|' + imgKey(postImage(post) || '') : '');
    post.dataset.glKey = k;
    return k;
  }
  function entry(post) {
    const key = keyOf(post);
    let e = ledger.get(key);
    if (!e) {
      e = { id: nextId++, key, cat: '', why: '', seen: false, info: null, node: null };
      ledger.set(key, e);
      if (ledger.size > LEDGER_MAX) ledger.delete(ledger.keys().next().value);
    }
    e.node = post;
    if (post.dataset.glSeen) e.seen = true;
    if (e.seen) post.dataset.glSeen = '1';   // a box LinkedIn rebuilt keeps what you've seen
    return e;
  }
  // The post's box on the page, if LinkedIn still has it.
  function boxOf(e) {
    if (e.node?.isConnected) return e.node;
    e.node = feedPosts().find(p => p.dataset.glKey === e.key) || null;
    return e.node;
  }

  // ---------- Which posts you have actually seen ----------
  // A post counts as seen once at least half of it (or half your screen of it) has been in view for a second and a bit.
  // That is what "caught up" is built on: every post worth your time, among those loaded so far, has been in front of you.
  const SEEN_MS = 1200;
  const seenTimer = new WeakMap();
  const seenWatch = 'IntersectionObserver' in globalThis ? new IntersectionObserver(es => {
    for (const e of es) {
      const p = e.target;
      const enough = e.isIntersecting && (e.intersectionRatio >= .5 || e.intersectionRect.height >= innerHeight * .5);
      if (enough && !p.dataset.glSeen && !seenTimer.has(p)) {
        seenTimer.set(p, setTimeout(() => {
          seenTimer.delete(p);
          p.dataset.glSeen = '1';
          const en = ledger.get(p.dataset.glKey);
          if (en) en.seen = true;
          if (panel && !asking) refresh();
        }, SEEN_MS));
      } else if (!enough && seenTimer.has(p)) { clearTimeout(seenTimer.get(p)); seenTimer.delete(p); }
    }
  }, { threshold: [0, .25, .5, .75, 1] }) : null;

  const PIC_NOTE = { failed: 'couldn’t read the picture', unclear: 'picture too unclear to read' };
  function mark(post) {
    const raw = postText(post);
    const srcs = words(raw) < FEW_WORDS && !isAd(post) ? postImages(post) : [];
    const pics = srcs.map(readImage);
    const reading = pics.some(x => x === null);
    if (reading) waiting++;
    const seen = pics.filter(Boolean).join('\n');
    // What became of the pictures: '' (none, or still reading), 'read', 'none', 'unclear' or 'failed'
    const pic = reading || !srcs.length ? '' : seen ? 'read' : srcs.map(s => ocr.how.get(imgKey(s))).find(h => PIC_NOTE[h]) || 'none';
    const text = seen ? (raw + '\n' + seen).trim() : raw;
    if (!text) return;   // nothing to read yet: a picture still being read, or a LinkedIn module
    const sig = text + '|' + state.want + '|' + post.querySelectorAll('a[href]').length + '|' + near.round + '|' + pic;
    if (done.get(post) === sig) return;
    let r = classify(text, extraFor(post));
    if (r.show === 'read' && r.topics?.length) {
      const c = closeness(text);
      if (c === null) { waiting++; return; }   // still being measured: sorted in a moment
      if (c !== '' && c < CLOSE_ENOUGH) r = { cat: 'noise', why: 'mentions ' + r.topics.join(', ') + ', but not about your work', show: 'noise' };
    }
    const first = !done.has(post);
    done.set(post, sig);
    post.querySelectorAll(':scope > .gl-top').forEach(n => n.remove());
    post.dataset.glCat = r.cat;
    post.dataset.glWhy = r.why || '';
    if (!r.show) return;
    const en = entry(post);
    en.cat = r.cat;
    en.why = r.why || '';

    if (seenWatch && !post.dataset.glWatch) { post.dataset.glWatch = '1'; seenWatch.observe(post); }
    const age = ageOf(post);
    const card = { author: authorOf(post), first: firstLine(raw) || firstLine(seen), image: !!seen, pic, kind: r.cat, words: words(text),
      age: age?.label || '', headline: headline(raw || seen) };
    const top = el('div', 'gl-top');
    if (r.show === 'job') {
      const a = r.a, d = a.d;
      const head = el('div', 'gl-job');
      head.append(el('span', 'gl-verdict gl-v-' + a.level, VERDICT[a.level]));
      if (a.gig) head.append(el('span', 'gl-gig', 'Freelance'));
      const href = safeHref(a.applyHref);
      if (href) {
        const link = el('a', 'gl-apply', a.applyWord);
        link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.addEventListener('click', () => buddy()?.cheer(link));
        head.append(link);
        card.href = href; card.word = a.applyWord;
      }
      top.append(head);
      const parts = [d.role, d.place, d.pay, d.exp].filter(Boolean);
      if (parts.length) top.append(el('div', 'gl-facts', parts.join('  ·  ')));
      const notes = a.flags.map(f => f.words);
      if (a.routeNote) notes.unshift(a.routeNote);
      if (age && age.days >= 14) notes.push(Math.round(age.days / 7) + ' weeks old, may be filled');
      if (first || !post.dataset.glFp) { post.dataset.glFp = fingerprint(d, text); remember(post.dataset.glFp); }
      const mem = seenJobs[post.dataset.glFp];
      if (mem && mem.days.length >= 3) notes.push('seen on ' + mem.days.length + ' days since ' + shortDate(mem.first) + ' (repeat posts can mean a ghost job)');
      else if (mem && mem.days.length === 2) notes.push('seen before, on ' + shortDate(mem.first));
      if (seen) notes.push('read from the image');
      else if (PIC_NOTE[pic]) notes.push(PIC_NOTE[pic]);
      if (notes.length) top.append(el('div', 'gl-notes gl-n-' + a.level, cap(notes.slice(0, 3).join(' · '))));
      card.why = [VERDICT[a.level], d.role, d.place, d.pay].filter(Boolean).join(' · ');
      card.tone = a.level;
      card.level = a.level;
      card.role = d.role || (a.gig ? '' : 'An opening');
      card.pay = d.pay || '';
      card.where = [d.place, d.exp ? d.exp + ' experience' : ''].filter(Boolean).join(' · ');
      const warn = a.flags.filter(f => f.k !== 'real').map(f => f.words);
      if (a.routeNote) warn.unshift(a.routeNote);
      if (age && age.days >= 14) warn.push(Math.round(age.days / 7) + ' weeks old, may be filled');
      card.note = warn.length ? cap(warn.slice(0, 2).join('; ')) : '';
      card.seenTimes = mem ? mem.days.length : 1;
      // For the icon ticket: short facts on the card, the full sentences only when you open it
      card.place = d.place || '';
      card.exp = d.exp || '';
      const risks = warn.filter(w => w !== a.routeNote);   // how to apply is not a warning
      card.warnShort = risks.length ? shortWarn(risks[0]) : '';
      card.detail = [VERDICT[a.level] + '.', ...warn.map(w => cap(w) + '.'),
        mem && mem.days.length >= 2 ? 'Seen on ' + mem.days.length + ' days since ' + shortDate(mem.first) + (mem.days.length >= 3 ? ': a repeat post can mean a ghost job.' : '.') : '',
        seen ? 'Read from the picture.' : PIC_NOTE[pic] ? cap(PIC_NOTE[pic]) + '.' : ''].filter(Boolean).join(' ');
      if (a.gig) {
        const g = gigFacts(text);
        card.role = d.role || 'A paid project';
        card.pay = g.terms;
        card.where = g.ask;
        card.reach = g.reach;
        card.fresh = freshness(age);
        card.age = age?.label || '';
        card.early = !!age && age.days <= 1;
        card.late = !!age && age.days > 4;
        card.dm = /\bDM\b/.test(g.reach);
        card.detail = [g.ask ? g.ask + '.' : '', g.reach ? g.reach + '.' : '', card.late ? 'Posted ' + age.label + ' ago: it may be taken.' : ''].filter(Boolean).join(' ');
        if (card.href) card.word = /^mailto:/.test(card.href) ? 'Email' : 'Open link';
      }
    } else {
      const d = describe(r);
      top.append(line(d.kind, d.name, d.why, !!seen, pic));
      card.why = (d.kind === 'bait' ? d.name + ' · ' : '') + (d.why || '');
      card.tone = d.kind;
      card.reason = d.why || '';
      card.topics = r.topics || [];
      if (r.cat === 'read') { const c = closeness(text); card.near = typeof c === 'number' ? c : null; }
      if (r.cat === 'noise') card.group = groupOf(r.why || '', r.show);
    }
    if (seen) card.why += ' · read from the image';
    en.info = card;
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
      if (first?.parentElement) {
        panel.classList.add('gl-inline');
        if (panel.nextElementSibling !== first) first.parentElement.insertBefore(panel, first);
      } else {
        // No posts and no right column. After a while, say so at the top of the page rather than not at all.
        const main = document.querySelector('main');
        if (!main || Date.now() - born < 15000) return false;
        panel.classList.add('gl-inline');
        if (main.firstElementChild !== panel) main.prepend(panel);
      }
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
    if (!placePanel()) return false;
    const key = (asking ? 'ask|' : 'tabs|') + state.want + '|' + state.pick;
    if (panel.dataset.key !== key) {
      panel.dataset.key = key;
      panel.replaceChildren();
      listKey = null; last = {};
      asking ? drawAsk() : drawTabs();
    }
    if (!asking) refresh();
    return true;
  }

  // ---------- Icons: drawn here in one stroke style, no emoji, no icon font ----------
  const ICONS = {
    apply: 'M21 3 3 10.5l7 2.5 2.5 7L21 3ZM10 13l4.5-4.5',
    gigs: 'M13 2 4.5 13.5H12L11 22l8.5-11.5H12L13 2Z',
    read: 'M3 5.5c2.5-1 5.5-1 9 1 3.5-2 6.5-2 9-1V19c-2.5-1-5.5-1-9 1-3.5-2-6.5-2-9-1V5.5ZM12 6.5V20',
    noise: 'M6 3h12v18l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4L6 21V3ZM9 8h6M9 12h6',
    check: 'm7 12.5 3.2 3.2L17 9', excl: 'M12 6.5v7M12 17.5v.1', cross: 'M8.5 8.5l7 7M15.5 8.5l-7 7',
    pin: 'M12 21s-6-5.3-6-10.5a6 6 0 0 1 12 0C18 15.7 12 21 12 21ZM9.8 10.5a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0',
    bag: 'M5.5 7h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3.5 12.5h17',
    clock: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M12 7.5V12l3 2',
    sprout: 'M12 20v-7M12 13c0-3.5-2.5-6-6.5-6 0 3.5 2.5 6 6.5 6ZM12 11c0-3 2-5.5 6-5.5 0 3-2 5.5-6 5.5Z',
    hourglass: 'M7 3h10M7 21h10M8 3v2.5a4 4 0 0 0 1.5 3.1L12 10.5l2.5-1.9A4 4 0 0 0 16 5.5V3M8 21v-2.5a4 4 0 0 1 1.5-3.1l2.5-1.9 2.5 1.9a4 4 0 0 1 1.5 3.1V21',
    ghost: 'M6 20V10a6 6 0 0 1 12 0v10l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 20ZM10 10.5v.1M14 10.5v.1',
    warn: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M12 8v4.5M12 15.8v.1',
    star: 'm12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4-3.9-3.8 5.4-.8L12 4Z',
    image: 'M5.5 4.5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2ZM7.4 10a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M4 18l5-5 4 4 3-3 4 4',
    arrow: 'M7 17 17 7M9 7h8v8', mail: 'M5.5 5.5h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM4 7l8 6 8-6',
    dm: 'M5 18.5V6.5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3Z', down: 'M12 5v14M6 13l6 6 6-6',
    tune: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M8 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
    lock: 'M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2ZM8 11V8a4 4 0 0 1 8 0v3',
    chevron: 'm9 6 6 6-6 6',
    hook: 'M16 3v10.5a5 5 0 0 1-10 0V11M6 11 3.8 13.5M14 3h4', wind: 'M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h7',
    hash: 'M9 4 7 20M17 4l-2 16M4.5 9h15M3.5 15h15', off: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M6 6l12 12',
    tag: 'M3.5 12.5v-8a1 1 0 0 1 1-1h8l8 8-9 9-8-8ZM7.1 8.5a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0',
    search: 'M4.5 10.5a6 6 0 1 0 12 0a6 6 0 1 0-12 0M15 15l5 5',
    confetti: 'M4 20 8.5 8l7.5 7.5L4 20ZM13 4.5c.5 1.5 0 3-1.5 3.5M19.5 11c-1.5-.5-3 0-3.5 1.5M17 4l.5 1.5M20 7.5l-1.5.5',
  };
  const SVG = 'http://www.w3.org/2000/svg';
  function icon(name, cls) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('class', 'gl-ic' + (cls ? ' ' + cls : ''));
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', ICONS[name]);
    s.append(p);
    return s;
  }
  // Words a screen reader says, that the eye gets from an icon instead
  const quiet = text => el('span', 'gl-sr', text);

  // The panel: three icon tabs with counts, a ring for what you've seen, the list, and one line for what was skipped.
  const VIEWS = {
    apply: { color: '#1f7a4d', label: 'Apply' },
    gigs: { color: '#2b59c3', label: 'Gigs' },
    read: { color: '#8a5300', label: 'Read' },
    noise: { color: '#3a3a3a', label: 'Skipped' },
  };
  const GROUP_ICON = { 'Bait and scams': 'hook', 'Your topics, but not your work': 'hash', 'Openings, not yours': 'bag',
    'People looking for work': 'search', 'Personal news': 'confetti', 'Selling something': 'tag', 'Filler': 'wind', 'Not your topics': 'off', 'Other': 'off' };
  let openGroup = null;   // which line of the receipt is unfolded
  let openCard = null;    // which ticket shows its full sentences
  let showWords = false;  // the row of your words under the header
  function drawTabs() {
    const head = el('div', 'gl-head');
    const words = el('div', 'gl-words');
    words.hidden = !showWords;
    (state.want ? wantWords() : ['everything']).forEach(w => words.append(el('span', 'gl-chip', w)));
    words.append(btn('gl-change', 'Edit', () => { asking = true; drawPanel(); }));
    const tune = btn('gl-tune', null, () => {
      showWords = !showWords;
      words.hidden = !showWords;
      tune.setAttribute('aria-expanded', String(showWords));
    });
    tune.append(icon('tune'));
    tune.setAttribute('aria-label', 'Your words');
    tune.setAttribute('aria-expanded', String(showWords));
    tune.title = 'Your words';
    head.append(brand(), el('span', 'gl-sp'), tune);

    const tabs = el('div', 'gl-tabs');
    tabs.setAttribute('role', 'tablist');
    for (const key of ['apply', 'gigs', 'read']) {
      const t = btn('gl-ph gl-tab' + (state.pick === key ? ' is-on' : ''), null, () => pick(key));
      t.dataset.cat = key;
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-selected', String(state.pick === key));
      t.style.setProperty('--gl-c', VIEWS[key].color);
      t.append(icon(key), el('span', 'gl-n', '0'), el('span', 'gl-tab-w', VIEWS[key].label));
      tabs.append(t);
    }
    // What was skipped is one line, not a tab: tap it to read the receipt, tap again to go back.
    const skip = btn('gl-ph gl-skip' + (state.pick === 'noise' ? ' is-on' : ''), null, () => pick(state.pick === 'noise' ? 'apply' : 'noise'));
    skip.dataset.cat = 'noise';
    skip.setAttribute('aria-expanded', String(state.pick === 'noise'));
    skip.append(icon('noise'), el('span', 'gl-n', '0'), el('span', 'gl-skip-w', 'skipped'), icon('chevron', 'gl-chev'));
    const foot = el('div', 'gl-foot');
    foot.append(icon('lock', 'gl-ic-s'), el('span', 'gl-foot-t', 'Sorted on this computer'));
    panel.append(head, words, tabs, el('div', 'gl-done'), el('div', 'gl-list'), skip, foot);
  }
  function pick(key) {
    state.pick = key; openGroup = null; openCard = null; save(); drawPanel();
    panel.querySelector('.gl-list').scrollTop = 0;
    const b = buddy(), n = panel.querySelector('.gl-ph[data-cat="' + key + '"] .gl-n');
    if (b && n) key === 'noise' ? b.refuse(n, 'no') : n.textContent === '0' ? b.refuse(n, 'empty') : b.hatch(n);
  }

  // What an empty view says, told apart: still loading, no posts found at all, only ads so far, or nothing yours yet.
  function emptyText(all) {
    if (!all.length) {
      if (waiting) return 'Sorting your feed…';
      if (!feedPosts().length) return Date.now() - born < 15000 ? 'Waiting for your feed to load…'
        : 'Can’t find any posts on this page. If your feed is showing, LinkedIn may have changed its layout.';
      return 'Only ads and LinkedIn’s own boxes so far. Scroll and it keeps sorting.';
    }
    return state.pick === 'noise' ? 'Nothing skipped yet.' : 'Nothing here yet. Scroll the feed and it keeps counting.';
  }

  // A ring that fills as you see the posts worth your time
  function ring(done, total) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 22 22');
    s.setAttribute('class', 'gl-ring');
    s.setAttribute('aria-hidden', 'true');
    const c = (stroke, dash) => {
      const e = document.createElementNS(SVG, 'circle');
      e.setAttribute('cx', '11'); e.setAttribute('cy', '11'); e.setAttribute('r', '9');
      e.setAttribute('fill', 'none'); e.setAttribute('stroke', stroke); e.setAttribute('stroke-width', '3');
      if (dash) { e.setAttribute('stroke-linecap', 'round'); e.setAttribute('stroke-dasharray', dash); }
      return e;
    };
    const len = 2 * Math.PI * 9, part = total ? Math.max(.001, done / total) * len : 0;
    s.append(c('#e7e4dd'), c('#1f7a4d', part.toFixed(1) + ' ' + len.toFixed(1)));
    return s;
  }

  function refresh() {
    const all = [...ledger.values()].filter(e => e.info);
    const of = key => all.filter(e => e.cat === key);
    const skipped = of('noise');
    const back = minutesOf(skipped.reduce((n, e) => n + (e.info.words || 0), 0));
    // Counts, with a small bump when one grows
    for (const key of Object.keys(VIEWS)) {
      const n = of(key).length, ph = panel.querySelector('.gl-ph[data-cat="' + key + '"]');
      if (!ph) continue;
      const num = ph.querySelector('.gl-n');
      if (num.textContent !== String(n)) {
        num.textContent = String(n);
        if (last[key] != null && n > last[key]) {
          ph.classList.remove('gl-bump'); void ph.offsetWidth; ph.classList.add('gl-bump');
          if ((key === 'apply' || key === 'gigs') && buddy()) buddy().peek(ph);
        }
      }
      last[key] = n;
      ph.classList.toggle('gl-zero', n === 0);
      ph.setAttribute('aria-label', n + ' ' + (key === 'noise' ? 'skipped' : key === 'read' ? 'worth reading' : key === 'apply' ? 'to apply' : n === 1 ? 'gig' : 'gigs'));
    }
    const skipW = panel.querySelector('.gl-skip-w');
    const skipText = skipped.length ? 'skipped · ' + back + ' min back' : 'skipped';
    if (skipW && skipW.textContent !== skipText) skipW.textContent = skipText;

    // The ring, said only as far as it is true: Greenlight knows the posts loaded so far, not the whole feed.
    const worth = all.filter(e => e.cat !== 'noise');
    const seenN = worth.filter(e => e.seen).length;
    const caught = !waiting && all.length >= 8 && seenN === worth.length;
    const doneEl = panel.querySelector('.gl-done');
    const doneKey = waiting ? 'w' + waiting : caught ? 'c' + all.length + '|' + worth.length : worth.length ? 's' + seenN + '/' + worth.length : '';
    if (doneEl.dataset.k !== doneKey) {
      doneEl.dataset.k = doneKey;
      doneEl.replaceChildren();
      doneEl.className = 'gl-done' + (caught ? ' is-on' : waiting ? ' is-busy' : worth.length ? ' is-ring' : '');
      doneEl.removeAttribute('title');
      if (waiting) doneEl.append(el('span', 'gl-spin'), el('span', 'gl-done-w', 'Sorting ' + waiting + ' more…'));
      else if (caught) {
        const tick = el('span', 'gl-done-tick');
        tick.append(icon('check'));
        doneEl.append(tick, el('span', 'gl-done-w', worth.length ? 'Caught up' : 'Nothing for you'), el('span', 'gl-done-of', '· ' + all.length + ' loaded'));
        doneEl.title = (worth.length ? 'You’ve seen every post worth your time among the ' : 'Nothing worth your time among the ') + all.length +
          ' posts loaded so far. LinkedIn loads more as you scroll, and Greenlight keeps sorting.';
        if (buddy()) buddy().cheer(doneEl);
      } else if (worth.length) {
        doneEl.append(ring(seenN, worth.length), el('span', 'gl-done-w', seenN + ' of ' + worth.length), el('span', 'gl-done-of', 'seen'));
        doneEl.title = 'Posts worth your time that have been on your screen';
      }
    }
    // If the meaning check is resting after errors, say so: the sorting is plainer until it comes back.
    const footT = panel.querySelector('.gl-foot-t');
    const footText = meaningPaused() ? 'Meaning check resting: your words alone decide for a few minutes' : 'Sorted on this computer';
    if (footT && footT.textContent !== footText) footT.textContent = footText;

    // The list, rebuilt only when what it shows has changed
    const mine = of(state.pick);
    const k = state.pick + '|' + openGroup + '|' + openCard + '|' + mine.map(e => e.id + ':' + e.why + ':' + e.seen + ':' + (e.info.near ?? '') + ':' + !!e.node?.isConnected).join('|') + '|' + (mine.length ? '' : emptyText(all));
    if (k === listKey) return;
    listKey = k;
    const list = panel.querySelector('.gl-list');
    const keep = list.scrollTop;
    let items;
    if (!mine.length) items = [el('div', 'gl-empty', emptyText(all))];
    else if (state.pick === 'apply' || state.pick === 'gigs') items = mine.map(ticket);
    else if (state.pick === 'read') {
      const sorted = mine.slice().sort((a, b) => (b.info.near ?? -1) - (a.info.near ?? -1));
      items = sorted.map((e, i) => readRow(e, i === 0 && e.info.near != null && sorted.length > 2));
    } else items = receipt(mine, back);
    list.replaceChildren(...items);
    list.scrollTop = keep;
  }

  // Tap a card: its post comes into view. If LinkedIn has unloaded that post's box, the card says so instead.
  function goTo(e, from) {
    const p = boxOf(e);
    if (!p) {
      from.classList.add('is-gone');
      from.title = 'LinkedIn has unloaded this post. Scroll back up the feed to find it.';
      return;
    }
    jump(p);
    const line = p.querySelector(':scope > .gl-top');
    if (buddy() && line) buddy().fly(from, line);
  }
  function pressable(node, fn) {
    node.tabIndex = 0;
    node.setAttribute('role', 'button');
    node.onclick = fn;
    node.onkeydown = ev => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === node) { ev.preventDefault(); fn(); } };
    return node;
  }
  const unseenDot = () => { const d = el('span', 'gl-dot'); d.setAttribute('role', 'img'); d.setAttribute('aria-label', 'Not seen yet'); d.title = 'Not seen yet'; return d; };
  function chip(box, ic, text, cls, tip) {
    const c = el('span', 'gl-c' + (cls ? ' ' + cls : ''));
    if (ic) c.append(icon(ic, 'gl-ic-s'));
    c.append(text);
    if (tip) c.title = tip;
    box.append(c);
  }

  // An opening or a gig, as a ticket: a light for the verdict, the role, a few facts as icons, and one round button.
  // Tap the ticket for the full sentences.
  function ticket(e) {
    const i = e.info, gig = i.kind === 'gigs', gone = !e.node?.isConnected, open = openCard === e.key;
    const t = el('article', 'gl-ticket' + (e.seen ? ' is-seen' : '') + (gig ? ' is-gig' : '') + (gone ? ' is-gone' : '') + (open ? ' is-open' : ''));
    if (!e.seen) t.append(unseenDot());
    const row = el('div', 'gl-tk-row');
    const main = btn('gl-tk-main', null, () => { openCard = open ? null : e.key; listKey = null; refresh(); });
    main.setAttribute('aria-expanded', String(open));
    const level = gig ? 'gig' : i.level;
    const light = el('span', 'gl-light gl-light-' + level);
    light.append(icon(gig ? 'gigs' : level === 'real' ? 'check' : level === 'check' ? 'excl' : 'cross'), quiet(gig ? 'Paid project: ' : VERDICT[i.level] + ': '));
    light.title = gig ? 'Paid project' : VERDICT[i.level];
    const text = el('span', 'gl-tk-text');
    text.append(el('span', 'gl-tk-role', i.role || (gig ? 'A paid project' : 'An opening')));
    const chips = el('span', 'gl-chips');
    if (i.pay) chip(chips, null, i.pay, 'gl-c-pay');
    if (gig) {
      if (i.age) chip(chips, i.early ? 'sprout' : i.late ? 'hourglass' : 'clock', i.early ? 'early · ' + i.age : i.age, i.early ? 'gl-c-ok' : i.late ? 'gl-c-warn gl-c-late' : '',
        i.early ? 'Posted ' + i.age + ' ago: early, reply first' : i.late ? 'Posted ' + i.age + ' ago: it may be taken' : 'Posted ' + i.age + ' ago');
    } else {
      if (i.place) chip(chips, 'pin', i.place, '', 'Where');
      if (i.exp) chip(chips, 'bag', i.exp, '', 'Experience');
    }
    if (i.seenTimes >= 3) chip(chips, 'ghost', '×' + i.seenTimes, 'gl-c-warn', 'Posted again and again: can mean a ghost job');
    if (i.warnShort) chip(chips, 'warn', i.warnShort, 'gl-c-warn', i.note);
    if (i.image) chip(chips, 'image', 'poster', '', 'Read from the picture');
    else if (PIC_NOTE[i.pic]) chip(chips, 'image', 'unread', 'gl-c-warn', cap(PIC_NOTE[i.pic]));
    text.append(chips, el('span', 'gl-tk-who', [i.author || 'Someone', gig ? '' : i.age].filter(Boolean).join(' · ')));
    main.append(light, text);
    row.append(main);
    if (i.href) {
      const a = el('a', 'gl-act');
      a.href = i.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', i.word); a.title = i.word;
      a.append(icon(/^mailto:/.test(i.href) ? 'mail' : 'arrow'));
      a.onclick = ev => { ev.stopPropagation(); buddy()?.cheer(a); };
      row.append(a);
    } else {
      const go = btn('gl-act is-quiet', null, () => goTo(e, t));
      const label = gig && i.dm ? 'Go to the post to reply' : 'Go to the post';
      go.setAttribute('aria-label', label); go.title = label;
      go.append(icon(gig && i.dm ? 'dm' : 'down'));
      row.append(go);
    }
    t.append(row);
    if (open) {
      const more = el('div', 'gl-tk-more');
      more.append(el('div', 'gl-tk-detail', i.detail || ''), btn('gl-link', gone ? 'Scrolled away' : 'Show the post', () => goTo(e, t)));
      t.append(more);
    }
    return t;
  }

  // A post worth reading, as a headline: what it is about, its opening line, who and how long. Tap to read it.
  function readRow(e, best) {
    const i = e.info;
    const r = btn('gl-read' + (e.seen ? ' is-seen' : '') + (e.node?.isConnected ? '' : ' is-gone'), null, () => goTo(e, r));
    if (!e.seen) r.append(unseenDot());
    const top = el('span', 'gl-read-top');
    if (best) { top.append(icon('star', 'gl-ic-s gl-star'), quiet('Best match: ')); }
    top.append(el('span', 'gl-pill', i.topics?.length ? i.topics.join(' · ') : 'to the point'));
    const meta = el('span', 'gl-read-meta');
    meta.append(el('span', 'gl-av', (i.author || '?').trim().charAt(0).toUpperCase()), i.author || 'Someone');
    if (i.age) meta.append(' · ' + i.age);
    meta.append(icon('clock', 'gl-ic-s gl-read-clock'), minutesOf(i.words) + ' min');
    if (i.image) meta.append(icon('image', 'gl-ic-s gl-read-clock'));
    r.append(top, el('span', 'gl-read-line', i.headline || i.first || ''), meta);
    return r;
  }

  // Skipped, as a receipt: the time you got back, each reason with its icon and count. Tap a line to check it.
  function receipt(mine, back) {
    const groups = new Map();
    for (const e of mine) { const g = e.info.group || 'Other'; groups.set(g, (groups.get(g) || []).concat(e)); }
    const box = el('div', 'gl-receipt');
    const head = el('div', 'gl-rc-head');
    head.append(el('span', 'gl-rc-big', back + ' min'), el('span', 'gl-rc-sub', 'back from ' + mine.length + (mine.length === 1 ? ' post' : ' posts')));
    box.append(head);
    const lines = [...groups].sort((a, b) => b[1].length - a[1].length);
    for (const [name, ps] of lines) {
      const open = openGroup === name;
      const line = btn('gl-rc-line' + (open ? ' is-open' : ''), null, () => { openGroup = open ? null : name; listKey = null; refresh(); });
      line.setAttribute('aria-expanded', String(open));
      const ic = el('span', 'gl-rc-ic' + (name === 'Bait and scams' ? ' is-bait' : ''));
      ic.append(icon(GROUP_ICON[name] || 'off', 'gl-ic-s'));
      line.append(ic, el('span', 'gl-rc-name', name), el('span', 'gl-rc-dots'), el('span', 'gl-rc-n', String(ps.length)));
      box.append(line);
      if (open) {
        const sub = el('div', 'gl-rc-posts');
        for (const e of ps) {
          const i = e.info;
          const r = el('div', 'gl-rc-post');
          r.append(el('div', 'gl-rc-who', i.author || 'Someone'), el('div', 'gl-rc-line2', i.headline || i.first || ''), el('div', 'gl-rc-why', i.reason));
          sub.append(pressable(r, () => goTo(e, r)));
        }
        box.append(sub);
      }
    }
    const total = el('div', 'gl-rc-total');
    total.append(el('span', null, 'Skipped'), el('span', null, String(mine.length)));
    box.append(el('div', 'gl-rc-cut'), total);
    return [box];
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
    ledger.clear();   // new words: every post is sorted again
    feedPosts().forEach(p => done.delete(p));
    tick();
  }

  // ---------- Run ----------
  const born = Date.now();
  let tries = 0, retry = 0;
  function tick() {
    if (!window.__glDemo && !/^\/feed/.test(location.pathname)) { panel?.remove(); return; }
    if (!state.mode) asking = true;
    if (!CATS.some(([k]) => k === state.pick)) state.pick = 'apply';
    waiting = 0;
    if (!asking) feedPosts().forEach(mark);
    const placed = drawPanel();
    saveJobs();
    // Nowhere to put the panel yet, or nothing sorted yet: look again shortly, even if the page stays still.
    clearTimeout(retry);
    if ((!placed || (!asking && !ledger.size)) && tries < 40) retry = setTimeout(() => { tries++; tick(); }, 1500);
    else if (placed && ledger.size) tries = 0;
  }

  // A read-only hook for checking the rules against a real feed without changing the page.
  if (window.__glProbe) {
    window.__glAPI = { state, feedPosts, postText, assess, classify, describe, relevance, extraFor, ageDays, judge, linksOf, isAd,
      authorOf, postImage, tidyOcr, meaningInput, safeHref, lookalikes, lru, sort: (text, post) => classify(text, post ? extraFor(post) : {}) };
    return;
  }

  store.get(KEY, saved => {
    if (saved) state = Object.assign(state, saved);
    store.get(JOBS, j => {
      if (j) seenJobs = j;
      tick();
      let pending = false;
      const ours = n => n.nodeType === 1 && n.closest?.('.gl-panel, .gl-top, .gl-buddy-layer') || (n.className && /\bgl-/.test(n.className));
      // Our own changes don't count. A picture in a post that swaps its address (LinkedIn loads a sharper one) does.
      const matters = m => m.type === 'attributes'
        ? m.target.tagName === 'IMG' && !ours(m.target) && !!m.target.closest(SEL.post)
        : ![...m.addedNodes, ...m.removedNodes].every(ours);
      new MutationObserver(muts => {
        if (pending || !muts.some(matters)) return;
        pending = true;
        setTimeout(() => { pending = false; tick(); }, 300);
      }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset'] });
      let fit = 0;
      addEventListener('resize', () => { clearTimeout(fit); fit = setTimeout(() => panel && drawPanel(), 200); });
    });
  });
})();
