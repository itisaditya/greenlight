globalThis.window = globalThis; window.__glProbe = true;
require('./extension/engine.js');
require('./extension/linkedin.js');
const { assess } = window.__glAPI;
const cases = [
 ['real', "We're hiring a Technical Writer (2+ yrs) in Bangalore. 14–18 LPA, hybrid. API docs, OpenAPI, Git. Apply: https://razorpay.com/jobs/tw-12 before 20 Dec."],
 ['fake', "Hiring alert 🚨 TCS, Infosys, Wipro hiring freshers. 50+ openings! Comment 'Interested' and follow me, I'll DM you the referral link. #hiring #freshers"],
 ['scam', "Work from home job! Earn ₹2,000 per day. No experience needed. Registration fee ₹499 only. Join our Telegram group: t.me/jobs_daily_99"],
 ['check', "Hiring a Technical Writer (1–2 yrs) for our Pune office. DM me or send your resume to sneha.hr.jobs@gmail.com"],
 ['seeker', "#OpenToWork I was laid off last week. Looking for technical writing roles in Bangalore. Any leads appreciated."],
 ['news', "Thrilled to announce I've started a new position as Senior Manager at Infosys! Grateful for the journey."],
 ['other', "Hiring is broken. Recruiters ghost candidates and nobody talks about it. Agree?"],
 ['other', "My CTC went from 6 LPA to 20 LPA in 3 years. Here is what I learned about negotiating."],
 ['check', "We're hiring SDE-2 at Flipkart! Apply here: https://flipkartcareers.com/sde2 . Comment 'interested' for visibility 🙌"],
 ['scam', "Paid referral available for Amazon, Google, Microsoft. ₹2,999 per referral. DM me."],
 ['check', "We are hiring interns for our marketing team. Fill this form: https://forms.gle/abc123 Stipend 15k/month, Remote."],
 ['real', "Looking for a data analyst with 1–3 yrs of experience. SQL, Excel, Power BI. Remote, India. Send your CV to neha@hirewell.in."],
 ['scam', "Urgent hiring! Data entry job, salary ₹45,000 per month, no interview needed. Pay ₹999 documentation charges to confirm your slot."],
 ['fake', "We're hiring for 20 roles at a top MNC! Make sure you follow me so I can DM you the details. Comment YES."],
 ['check', "Our team is hiring a Product Designer in Hyderabad. WhatsApp your CV to +91 98765 43210."],
 ['other', "As a hiring manager, here are 5 resume mistakes I see every day."],
];
let ok = 0;
for (const [want, t] of cases) {
  const a = assess(t);
  const got = a.kind === 'job' ? a.level : a.kind;
  const pass = got === want; ok += pass;
  console.log((pass ? 'ok  ' : 'FAIL') + ' want=' + want.padEnd(6) + ' got=' + got.padEnd(6) + ' ' + (a.flags ? a.flags.map(f => f.words).join(' | ') : '') + (a.d ? '  [' + [a.d.role, a.d.place, a.d.pay, a.d.exp].filter(Boolean).join(' · ') + ']' : '') + '  :: ' + t.slice(0, 60));
}
console.log(ok + '/' + cases.length);
const more = [
 ['fake', "WORK FROM HOME / REMOTE JOBS / FRESHERS CAN APPLY Urgent Hiring !!! Qualification:- Graduation. Interested candidates can WhatsApp us. Apply: https://lnkd.in/gXyZ12"],
 ['fake', "🚀 URGENT HIRING – WORK FROM HOME OPPORTUNITY We are actively hiring for a USA-based company. Income ₹35,000 per month. Comment 'interested' with your city. https://lnkd.in/abc"],
 ['fake', "𝗨𝗿𝗴𝗲𝗻𝘁 𝗛𝗶𝗿𝗶𝗻𝗴 𝗳𝗼𝗿 𝗳𝗿𝗲𝘀𝗵𝗲𝗿𝘀. Comment 'Interested' and follow me for the link."],
 ['real', "Hybrid role, Bangalore. We're hiring a Senior Technical Writer (5+ yrs). Apply: https://lnkd.in/careers-tw"],
 ['real', "Remote, part-time. We're hiring a freelance technical writer for API docs. Send your CV to jobs@docsmith.io and mention WhatsApp number."],
];
let ok2 = 0;
for (const [want, t] of more) { const a = assess(t); const got = a.kind === 'job' ? a.level : a.kind; ok2 += got === want; console.log((got === want ? 'ok  ' : 'FAIL') + ' want=' + want + ' got=' + got + ' ' + (a.flags || []).map(f => f.words).join(' | ')); }
console.log('extra ' + ok2 + '/' + more.length);
const seekerCase = assess("Know anyone hiring a Technical Content Writer? 👇 I have 3 years of experience in SaaS docs. Reach me at me.writer@gmail.com");
console.log('seeker-case: ' + (seekerCase.kind === 'seeker' ? 'ok' : 'FAIL ' + seekerCase.kind));
const gigs = [
 ['gig', "Looking for a no-code automation partner for my upcoming projects! Someone who enjoys building automations using n8n, Make, Zapier. DM me."],
 ['gig', "Need someone who can build an n8n workflow to sync our CRM with Google Sheets. Paid project, 2 weeks. Message me."],
 ['gig', "Hiring a freelance GTM engineer (contract, 3 months) to set up Clay + HubSpot outbound. Email founders@acme.io"],
 ['nogig', "Our team is hiring a Senior Technical Writer. Apply: https://acme.com/jobs/tw"],
 ['nogig', "#OpenToWork Freelance n8n developer looking for projects."],
];
let g = 0;
for (const [want, t] of gigs) { const a = assess(t); const got = a.kind === 'job' && a.gig ? 'gig' : 'nogig'; g += got === want; console.log((got === want ? 'ok  ' : 'FAIL') + ' ' + want + ' -> ' + got + ' ' + (a.level || a.kind) + ' ' + (a.flags || []).map(f => f.words).join('|')); }
console.log('gigs ' + g + '/' + gigs.length);

// v0.11: posts about hiring are not openings. None of these may get a job verdict, in any bucket.
const { classify, state } = window.__glAPI;
const notJobs = [
 "If you're hiring your first GTM engineer, give them two weeks to read before they build anything. The first month decides the next year.",
 "Hiring your first automation person? Ask them what happens when a step fails at 3am. If they don't mention retries and alerts, keep looking.",
 "Most founders can scale outbound without hiring a team of ten. Build the engine first, then hire someone to run it.",
 "After 9 years I stepped away from my role to care for my family. I'm looking for operations roles now. If your team is hiring, please share a referral.",
 "Freshers keep paying fees for internships that teach nothing. Companies, please stop charging students to learn. This has to change.",
 "Save this for your next n8n hire: 7 questions I ask every automation developer before I give them access to production.",
];
// v0.11, from the live check: a question for the comments is not bait, a vendor pitch is selling, a milestone is personal news.
state.want = 'GTM, pre-sales, n8n, automation, AI agent, Clay';
const reasons = [
 ['not bait', "Asked in an AI engineer interview: your agent has a send_email tool and a user uploads a PDF with hidden instructions. How do you stop it? Treat documents as data, allow-list recipients, confirm side effects, and keep the tool away from the model that reads untrusted files. Drop your take in the comments."],
 ['selling a service', "Finish the year strong. At Northwind Data, we're helping businesses with B2B data, enrichment and email campaigns so your 2027 pipeline starts full. December Special: explore our data before the year ends. Interested? Comment \"2027\" or send us a DM."],
 ['personal news', "Grateful today! Upwork just congratulated me on reaching $10,000 in total earnings. Two years of proposals, rejections and learning AI automation, CRM systems and voice agents for clients. One milestone done, many more to go! #Upwork #AIAutomation"],
];
let rs = 0;
for (const [want, t] of reasons) {
  const r = classify(t, {});
  const got = r.show === 'bait' ? 'bait' : r.why;
  const okR = want === 'not bait' ? r.show !== 'bait' : got === want;
  rs += okR;
  console.log((okR ? 'ok  ' : 'FAIL') + ' ' + want + ' -> ' + r.cat + ' / ' + (r.why || '') + '  :: ' + t.slice(0, 50));
}
console.log('reasons ' + rs + '/' + reasons.length);
let nj = 0;
for (const t of notJobs) {
  const r = classify(t, {});
  const okNJ = !['job', 'opening'].includes(r.show);
  nj += okNJ;
  console.log((okNJ ? 'ok  ' : 'FAIL') + ' not-a-job -> ' + r.cat + ' / ' + r.show + ' / ' + r.why + '  :: ' + t.slice(0, 60));
}
console.log('not-jobs ' + nj + '/' + notJobs.length);

// Posts that are only a poster: the line under "#hiring" is what the picture reader read (made-up posters, read by Tesseract)
const { tidyOcr } = window.__glAPI;
state.want = 'GTM, solutions engineer, n8n, technical writer';
const pictures = [
  ['apply', "#hiring\nWE'RE HIRING\nGTM Engineer\nRemote, India\n3+ yrs - Clay, HubSpot, n8n\nApply: careers.ledgerline.io"],
  ['apply', "#hiring\nSolutions Engineer (Presales)\nBengaluru - Hybrid\nSend your CV to jobs@orbitly.io\nn A] ( \\"],
  ['gigs', "Freelance project\nLooking for an n8n expert\nAutomate our lead routing\nPaid, 4 weeks\nDM with your portfolio"],
  ['noise', "#hiring\nURGENT HIRING\nWork from home\nEarn Rs 2000 per day\nNo experience needed\nComment INTERESTED"],
];
let pc = 0;
for (const [want, t] of pictures) {
  const r = classify(tidyOcr(t), {});
  pc += r.cat === want;
  console.log((r.cat === want ? 'ok  ' : 'FAIL') + ' picture ' + want + ' -> ' + r.cat + ' / ' + r.why);
}
console.log('pictures ' + pc + '/' + pictures.length);

// Links that borrow a big company's name (a warning only), and links that may become a button
const { lookalikes, safeHref, meaningInput } = window.__glAPI;
const borrowed = [
  ['https://infosys-careers.in/apply', 'infosys-careers.in'], ['mail hr@tcs-recruitment.co.in', 'tcs-recruitment.co.in'],
  ['apply on g00gle-jobs.com', 'g00gle-jobs.com'], ['rnicrosoft-careers.net', 'rnicrosoft-careers.net'],
  ['https://linkedin-jobs-hiring.in/x', 'linkedin-jobs-hiring.in'],
  ['https://careers.infosys.com/job/1', ''], ['https://amazon.jobs/en/1', ''], ['deloitte.wd1.myworkdayjobs.com/x', ''],
  ['boards.greenhouse.io/openai/1', ''], ['visit pineapple.com', ''], ['Node.js and Next.js', ''], ['at Amazon.Next week', ''],
  ['careers at tcsion.com', ''], ['hcinsights.com', ''], ['flipkartcareers.com/sde', ''],
];
let lk = 0;
for (const [t, want] of borrowed) {
  const got = lookalikes(t).map(x => x.host).join(',');
  lk += got === want;
  console.log((got === want ? 'ok  ' : 'FAIL') + ' lookalike ' + JSON.stringify(t) + ' -> ' + (got || '-'));
}
console.log('lookalikes ' + lk + '/' + borrowed.length);
const hrefs = [['', ''], ['javascript:alert(1)', ''], ['JaVaScRiPt:x', ''], ['data:text/html,hi', ''], ['file:///etc/passwd', ''],
  ['https://u:p@a.com', ''], ['https://a.com/x', 'https://a.com/x'], ['mailto:x@y.com', 'mailto:x@y.com']];
let hs = 0;
for (const [h, want] of hrefs) { const got = safeHref(h); hs += got === want; console.log((got === want ? 'ok  ' : 'FAIL') + ' safeHref ' + h + ' -> ' + JSON.stringify(got)); }
console.log('links ' + hs + '/' + hrefs.length);
const lk2 = [
  ['check', "We're hiring a Solutions Engineer at Infosys. Apply: https://infosys-careers.in/se-12 Bangalore, 4+ yrs."],
  ['real', "We're hiring a Solutions Engineer. Apply: https://careers.infosys.com/se-12 Bangalore, 4+ yrs."],
  ['fake', "Hiring SDE-2! Apply: https://amaz0n-careers.com/sde Comment 'interested' for visibility"],
];
let l2 = 0;
for (const [want, t] of lk2) { const a = assess(t); l2 += a.level === want; console.log((a.level === want ? 'ok  ' : 'FAIL') + ' ' + want + ' -> ' + a.level + ' ' + a.flags.map(f => f.words).join(' | ')); }
console.log('borrowed links in openings ' + l2 + '/' + lk2.length);

// A long post: the meaning check sees the job buried in the middle, and reads exactly what its answer is kept under
state.want = 'GTM, solutions engineer, n8n';
const story = 'I grew up in a small town. '.repeat(60) + 'Anyway, we are hiring a GTM Engineer to run Clay and outbound. Pay 25 LPA, remote. ' + 'Thanks for reading. '.repeat(20);
const mi = meaningInput(story);
const longOk = mi.length <= 1300 && /GTM Engineer/.test(mi) && /25 LPA/.test(mi) && meaningInput('short post') === 'short post';
console.log((longOk ? 'ok  ' : 'FAIL') + ' long post: ' + story.length + ' characters -> ' + mi.length + ', keeps the opening that was buried');
