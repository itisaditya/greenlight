# Greenlight: competitor research and the gap (8 Dec 2026)

## What already exists (40+ LinkedIn extensions)
- **Slop filters**: Slop Mop (open source, Jev API), Slop Goggles, CleanedIn, FeedFilter, Cringe Guard (AI), AI Slop Filter, DeSlop and many more. They judge writing quality, not whether a post helps you.
- **Keyword feed filters**: LinkOff (~2K users), LinkedIn Signal (whitelist), FilterOut, ZenFeed, LinkedIn Keyword Blocker.
- **Feed job finders**: JobLens (local scored rules, hiring-only feed), FeedJobs (auto-scrolls, exports CSV), Job Hunter for LinkedIn (dashboard), Jobseekers for LinkedIn, Jobexa (sends posts to its AI). They treat every "hiring" post as a job.
- **Scam / ghost-job checkers**: GhostJob, ScamShield, JobShield AI, JobSniff, GhostCheck, Trouvr, DoubleCheck, Fake Job Detector (scores feed job posts), Fake Job Detector India. Mostly for listings on the Jobs tab, one at a time; many AI-powered.
- **Bait blockers**: LinkedIn Spam Blocker hides "comment X and I'll send the PDF".
- User counts are tiny across the board (single digits to ~2K). Features are not the problem; trust and distribution are.

## The harm (India)
- "Comment interested" hiring posts that farm comments and followers (BOOM, Substack, Blind threads).
- Paid referrals and fake resume reviews (BOOM).
- Registration / training / security-deposit fees, Telegram and WhatsApp group funnels (C9Lab, Quick Heal, Jobrise and others).
- Ghost jobs: roles posted again and again (Wikipedia: Ghost job).

## The gap Greenlight takes
Not a new feature. One quiet layer, in the feed, that does what a job seeker otherwise needs four extensions for:
find hiring posts for *your* role, give each a straight verdict (Real opening / Check first / Bait / Scam signs)
with reasons in plain words, remember reposts, and fold everything else. Local rules, no account, no AI key.

## Tested on real LinkedIn (read-only, nothing on the page changed)
- Your feed (12 posts): selectors work, your profile card never touched, post age found on 8 of 12, no false job detections.
- "hiring technical writer" search (21 posts): 13 Real opening, 8 Check first, 0 Bait.
  Fixed during testing: attached LinkedIn job cards and mail links now count as ways to apply.
- "hiring freshers comment interested" search (12 posts): 8 Bait, 4 Check first, 0 Real.
  Fixed during testing: fancy Unicode bold text is normalized; the mass work-from-home lead-gen pattern (3+ signs) is caught.

## Limits
- Reads words, not intent. A careful scammer can pass; a real recruiter who writes "DM me" gets a warning.
- Doesn't check the recruiter's profile or the company page.
- lnkd.in short links hide their destination; Greenlight can't see where they go.
- LinkedIn's User Agreement prohibits extensions that modify the site's appearance. Accounts using them risk restriction.

## Sources
- https://chromewebstore.google.com/detail/linkoff-filter-and-custom/maanaljajdhhnllllmhmiiboodmoffon
- https://chromewebstore.google.com/detail/oapgdflbakejgimachpcgdfolnehmblc (LinkedIn Signal)
- https://github.com/shekharJugtwan/joblens
- https://chromewebstore.google.com/detail/feedjobs-find-jobs-from-l/afdaeankhmmpkdljifpgpifcddcegijo
- https://www.linkedinjobhunter.com/
- https://www.theregister.com/ai-and-ml/2026/09/23/mop-the-slop-from-your-linkedin-feed-with-a-new-open-source-chrome-extension/5298679
- https://chromewebstore.google.com/detail/eolknfnafdodmaaajdiidaanpjbfolfc (LinkedIn Spam Blocker)
- https://chromewebstore.google.com/detail/fake-job-detector/lmofmknhfigdliimkpfddgbcddhgecgg
- https://chromewebstore.google.com/detail/ghostjob-ghost-job-detect/clbbopifmidceplphamfdfapgacgbhnd
- https://chromewebstore.google.com/detail/scamshield-%E2%80%94-job-scam-det/aehkhjhoheeighogoecdnmmiobdpbfop
- https://www.boomlive.in/decode/linkedin-job-scams-fake-resume-reviews-upskilling-trap-job-seekers-fake-job-offers-recruitment-fraud-26455
- https://theoperatordoctrine.substack.com/p/fake-job-postings-linkedin-2026-scam-works-spreading-job-seekers-linkedin-fix
- https://www.linkedin.com/pulse/fake-job-scams-linkedin-telegram-c9lab-6m74c
- https://en.wikipedia.org/wiki/Ghost_job
- https://www.linkedin.com/help/linkedin/answer/a1341387 (LinkedIn: prohibited software and extensions)
