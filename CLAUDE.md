# Greenlight for LinkedIn

A Chrome extension (Manifest V3) for job seekers. It reads the LinkedIn feed in the browser and sorts every post into
four buckets: Apply, Gigs, Worth reading, Noise. Every post gets one line saying why. A panel in LinkedIn's right column
stays on screen while you scroll and answers one question: is anything here worth my time? Icons over words (v0.17):
three tabs (icon, count, one word: Apply, Gigs, Read), a ring of what you've seen, the list, and one line at the bottom
for what was skipped (tap it for the receipt). Openings and gigs are tickets: a coloured light for the verdict, the role,
facts as icon chips, one round button; tap a ticket for the full sentences. Worth reading is headlines (best match
first), skipped is a receipt (minutes back, reasons with icons and counts). A blue dot marks unseen posts. When every
worthwhile post among those loaded so far has been on screen, the ring says "Caught up · N loaded"
(never that the feed has ended: it can't know). The feed itself is never folded or hidden.

## Owner
Builds with Claude Code, no programming background. Explain the *why* behind changes (Feynman style), briefly.
When a terminal command is needed, say what each part does.
On product and design: think like Steve Jobs. Keep it radically simple; letting go of good ideas is the test.

## Hard rules
- Read-only. The extension never likes, follows, comments, messages or submits anything, and never opens a link or
  scrolls on its own.
- Ads stay exactly as LinkedIn shows them: no label, not counted, never folded (LinkedIn's terms forbid obscuring ads).
- Never hide or fold feed posts. The panel lists them; the feed stays whole (folding fought LinkedIn's loading, v0.11).
- Greenlight never scrolls on its own. The one exception is yours: tapping a card brings that post into view.
- LinkedIn pins its own block in the right column (an ad and footer links). The panel unpins it (unpin()) so the two
  never overlap and the panel never covers the ad. The ad's content and look are untouched.
- ₹0. No paid APIs, no API keys. Nothing leaves the browser. The picture reader (Tesseract) and the meaning model ship
  inside the extension; they download nothing and send nothing anywhere.
- Never claim "this is AI-written". Report patterns and information quality.
- Real people's posts used for testing never go into this repo.

## Structure
- extension/engine.js     judge(text): writing quality (filler, slop patterns, specifics). Runs in browser and Node.
- extension/linkedin.js   everything else: what a post is (opening, gig, seeker, bait), whether it's about your words,
                          the four buckets, the line on each post, the panel and its cards. Every LinkedIn selector is
                          in SEL at the top. The panel goes in whichever column sits right of the window's middle.
- extension/linkedin.css
- extension/buddy.js      an experiment, off by default: tap the green light next to "Greenlight" to wake a small
                          creature that hatches out of the counts, refuses Noise, flies to the post you tap and
                          cheers on Apply. One SVG, moved with the browser's animation engine (transform and opacity
                          only), no library. Does nothing when the system asks for reduced motion. Its code loads with
                          the page (it's a content script); while off, nothing moves.
- extension/background.js opens the offscreen page and passes requests to it. It refuses requests that aren't from
                          Greenlight, pictures not on media.licdn.com, and oversized meaning requests.
- extension/offscreen.html, offscreen.js
                          the picture reader: Tesseract.js in a worker, off LinkedIn's tab. Only for posts with fewer
                          than 15 words (FEW_WORDS in linkedin.js); up to 3 big pictures a post, one at a time. Fetches
                          only media.licdn.com pictures under 15 MB. English only. Each result is 'read', 'none',
                          'unclear' or 'failed'; unclear and failed are said on the post ("couldn't read the picture").
- extension/ocr/          Tesseract.js 7.0.0, its SIMD core, and English data (best_int). Apache 2.0, licences inside.
- extension/meaning.js    the meaning check, also on the offscreen page: a small bundled model (all-MiniLM-L6-v2,
                          quantized, via Transformers.js) gives each of your words and each Worth-reading post a
                          "fingerprint"; the post's best match against your words is its closeness (0 to 1).
- extension/meaning/      Transformers.js 3.8.1, ONNX Runtime Web's wasm, and the model files (~45 MB). NOTICE.md.
- demo/index.html         a sample feed that shows how it works (inlines the extension's css and js; no picture reader).
                          After changing the extension: `python3 demo/build.py`
- test_rules.js           rule tests on made-up posts: `node test_rules.js`
- tests/panel/            the panel tested hard in real Chrome: 26 made-up posts, every number checked, both a wide and a
                          narrow window, and post boxes thrown away and rebuilt: `python3 tests/panel/tough.py 1440`
                          (and 1000). `empty.py`: an empty feed still gets a panel that says so. Needs Playwright + Chrome.
- build-firefox.sh, firefox/  left over from the v0.5 phone build; not kept up to date

## How a post is sorted (classify in linkedin.js)
1. A paid post is left alone.
2. Is it an opening or a gig? Signs for and against are added up (jobScore, gigScore). Bait and scam signs win.
3. An opening is yours when its title matches your words, or the family they belong to (GTM, presales, automation, docs).
4. Anything else goes to Noise with its reason (someone looking for work, personal news, bait, selling, too short,
   filler, not your topics), or to Worth reading when it is about your topics.
5. A Worth-reading post must also be close in meaning to one of your words, or to a plain description of a field your
   words belong to (FAMILIES[].about), CLOSE_ENOUGH = 0.32. If not, it goes to Noise: "mentions X, but not about your
   work". This only moves posts out of Worth reading. Tested on 63 hand-sorted real posts: all 10 useful kept, 7 of 22
   off-topic dropped. The model reads meaningInput(text): the whole post up to 1,200 characters, else its opening, the
   sentences naming your words, a role or pay, and its ending. Its answer is cached under exactly that input. If the
   model fails 3 times in a row it pauses 1, 2, 4… up to 10 minutes, then tries again (near.round re-sorts every post);
   meanwhile the rules alone decide and the panel's footer says so.
6. Links: only http(s) and mailto become buttons (safeHref). lookalikes() warns when a site or email borrows a big
   company's name it doesn't own (BRANDS; hiring platforms in PLATFORMS are fine). A warning, level 'check', never Noise.
7. The ledger: every sorted post is kept by its key (LinkedIn's urn if the page has one, else author + first 12 words),
   not by its box. LinkedIn may unload and rebuild boxes; counts, "seen" and "caught up" come from the ledger, and a
   rebuilt box gets its "seen" back. Caches are bounded (lru): pictures 200, meaning answers 400, ledger 1000.
8. "Seen": a post that has been at least half on screen for 1.2 s. The panel uses it for "New" marks and "caught up".
   "Caught up" needs 8+ sorted posts, nothing still being read ("Sorting N more…" shows instead), and every
   worthwhile post seen. It says "loaded so far", because Greenlight can't know where the feed ends.

## History
Every version is a commit; most are tagged (v0.5 to v0.15).
