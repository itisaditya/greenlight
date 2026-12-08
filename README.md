# Greenlight for LinkedIn

A Chrome extension for job seekers. It reads your LinkedIn feed and sorts every post into four buckets:

| Bucket | What lands there |
|---|---|
| **Apply** | Real openings that match your words, with a way to apply |
| **Gigs** | Freelance and contract work (e.g. "looking for an n8n expert") |
| **Worth reading** | Posts about your work |
| **Noise** | Everything else, with the reason: other role, someone looking for work, personal news, bait, selling, too short, filler, not your topics |

Each post gets one line that says why it's in its bucket, e.g. `Noise · other role: Data Engineer` or
`Bait · wants you to comment instead of applying`.

A panel in LinkedIn's right column stays on screen while you scroll and answers one question: *is anything here worth
my time?* It uses icons where it used to use sentences:
- **Three tabs, an icon and a count each:** Apply, Gigs, Read. What was skipped is one line at the bottom
  (`14 skipped · 3 min back`); tap it for the receipt.
- **Openings and gigs are tickets:** a coloured light for the verdict (green ✓ real, amber ! check first), the role,
  then the pay, place and experience as small icons. A ghost marks a job posted again and again; a warning says it in
  two words ("personal email"). One round button applies, emails your CV or takes you to the post. Tap the ticket for
  the full sentences.
- **Worth reading is a list of headlines,** best match first (★), with its topic and minutes to read.
- **Skipped is a receipt:** the minutes you got back and each reason with its icon and count. Tap a line to check it.
- **A blue dot** marks what you haven't seen. **A ring** fills as you see the posts worth your time; full, it says
  *Caught up · 26 loaded*. Greenlight only sees the posts LinkedIn has loaded, so that's all it claims; LinkedIn loads
  more as you scroll and Greenlight keeps sorting. While a picture or the meaning check is still working, the ring
  becomes *"Sorting 3 more…"*.
- The sliders icon shows your words, with **Edit**.

Tap anything and the feed jumps to that post. The feed itself is never folded or hidden. If LinkedIn has unloaded a
post from the page, its card stays (dimmed) and still counts.

**Version:** 0.17 · **Cost:** ₹0 · **Data sent anywhere:** none · **[Case study](https://claude.ai/artifact/92UyWjBVATnR9ou9186qqJ)**

## Why
LinkedIn's feed mixes real openings with "comment *interested*" bait, paid-referral offers, fee scams and lead-gen
posts dressed up as hiring. Around 40 extensions each fix one slice of this (slop filters, job finders, scam checkers,
bait blockers). Greenlight does the job seeker's version of all four in one quiet layer. See [RESEARCH.md](RESEARCH.md).

## Install (unpacked, 2 minutes)
1. Download or clone this repo.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `extension` folder.
4. Open linkedin.com/feed. The panel on the right asks what you're looking for (e.g. `GTM, solutions engineer, n8n`).
   Leave it empty to sort everything. Change it any time with **Edit**.

No LinkedIn account handy? Open `demo/index.html` in any browser for a sample feed.

## How it decides
Rules in JavaScript, plus one small model that ships inside the extension. No API key, no server.
1. **Ads** are left exactly as LinkedIn shows them: not labelled, not counted, not listed.
2. **Opening or gig?** Signs for and against are added up. Advice about hiring, hiring news and listicles count against.
   Bait and scam signs win: fees, paid referrals, Telegram/WhatsApp funnels, "comment to get the link", follow-first.
3. **Is it yours?** An opening counts when its *title* matches your words or their family
   (GTM, presales, automation and AI agents, docs), not when its description mentions a tool you know.
4. **Everything else** goes to Worth reading if it's about your topics, or to Noise with its reason.
5. **Meaning check.** Keywords alone let in posts that only *mention* your topics (every AI-news post, if your words
   include "AI agent"). So a Worth-reading post must also be close in meaning to one of your words, or to a plain
   description of the field your words belong to (e.g. *"go-to-market: outbound sales, pipeline, cold email…"*).
   If not, it moves to Noise: *"mentions ChatGPT, but not about your work"*. The model is
   [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) via Transformers.js, on a hidden
   page outside LinkedIn's tab. On 63 hand-sorted real posts: all 10 useful ones kept, 7 of 22 off-topic ones dropped.
   In a test browser it took about 1.6 s to start, then ~0.15 s a post; your computer may differ.
   - A long post is read as its opening, the sentences that name your words, a role or pay, and its ending, so a job
     buried under a long story still counts.
   - If the model fails three times in a row, it rests for 1 to 10 minutes and tries again. Meanwhile your words alone
     decide, and the panel says so.
6. **Posters.** A post that is mostly a picture ("We're hiring" on an image) gets up to three of its pictures read by
   [Tesseract](https://github.com/naptha/tesseract.js), bundled and run on your computer. If a picture can't be read,
   the post's line says *"couldn't read the picture"* rather than pretending it was understood.
7. **Links.** Only ordinary web and email links become an Apply button. A link or email that borrows a big company's
   name on a site it doesn't own (`infosys-careers.in`, `g00gle-jobs.com`) gets a warning: *"infosys-careers.in is
   not infosys.com"*. Hiring platforms like Workday, Greenhouse and Lever are fine. A warning never hides a post.

Writing quality (filler, slop patterns, specifics) is judged in `extension/engine.js`.
Everything else is in `extension/linkedin.js`; every LinkedIn selector sits in `SEL` at the top, so a markup change is a one-place fix.

**Experiment:** tap the green light next to "Greenlight" to wake a small buddy. It hatches out of a tab's count,
refuses to come out for Noise, flies to the post you tap, and cheers when you apply. Off by default: its few KB of code
load with the page, but nothing moves until you wake it. No library.

## Hard rules
- **Read-only.** Never likes, follows, comments, messages or submits. Never opens a link or scrolls on its own
  (tapping a card is you asking it to).
- **Never hides or folds posts.** The feed stays whole; the panel does the sorting.
- **Never covers an ad.** LinkedIn pins an ad block in the right column; Greenlight unpins it so the panel can't sit on
  top of it. Ads are found by LinkedIn's "Promoted" label; if LinkedIn renames it, an ad would be sorted like a post.
- **Never says "this is AI-written".** It reports patterns and information quality.
- **Nothing leaves the browser.** No external AI service or server. Settings live in Chrome's local extension storage.
  The picture reader only fetches pictures from LinkedIn's own picture server (`media.licdn.com`), as your browser
  already did, and refuses anything else.

## Testing
- `node test_rules.js` runs 66 rule tests on made-up posts: verdicts, reasons, posters as Tesseract reads them,
  borrowed-name links, unsafe links and long posts.
- `python3 tests/panel/tough.py [width]` loads the extension in real Chrome on a made-up feed of 26 posts and checks
  every number the panel shows: buckets (25/25 right), counts, the receipt's sum, gig details, "seen" and "caught up",
  that counts and "caught up" survive LinkedIn throwing post boxes away and rebuilding them, and that the ad is
  untouched and never covered. Run it at 1440 (wide) and 1000 (narrow). v0.16: all checks pass at both.
- `python3 tests/panel/empty.py [width]` checks that an empty feed still gets a panel that says what's wrong.
- v0.11 was checked read-only against 117 hand-labelled real posts (kept out of the repo). On 56 posts the rules
  hadn't seen: v0.10 sorted 73% correctly, v0.11 77%. Job verdicts on posts that weren't openings: 10 → 0.
- v0.11.1, live on 30 new feed posts labelled blind: 21 of 22 organic posts in the right bucket, 8 of 8 ads untouched.

## Limits
- Reads words, not intent. A careful scammer can pass; an honest recruiter who writes "DM me" gets a caution.
- English only. The meaning model and the picture reader are both English; Hindi or other scripts in a poster come out
  as nothing, and the post is sorted on its caption alone.
- Knows only what LinkedIn has loaded. It can't tell you the feed has ended, only that you've seen what's loaded.
- Doesn't check the poster's profile or company page, and can't see where `lnkd.in` short links go.
- Depends on LinkedIn's page structure. If LinkedIn changes it, posts may stop being found; the panel then says it
  can't find any posts instead of showing zeros.
- Tested on one person's feed. Numbers are small-sample, not a benchmark.
- **LinkedIn's User Agreement prohibits extensions that change how the site looks.** Accounts using them risk
  restriction. Use at your own risk.

## Project layout
```
extension/         the extension (manifest, engine.js, linkedin.js, linkedin.css, buddy.js, icons)
extension/ocr/     Tesseract.js 7.0.0 + English data, bundled (Apache 2.0); run by offscreen.html in a worker
extension/meaning/ Transformers.js + all-MiniLM-L6-v2 (quantized), bundled (Apache 2.0 / MIT); run by meaning.js
demo/index.html    sample feed, self-contained; rebuild it with `python3 demo/build.py` after changing the extension
test_rules.js      rule tests
tests/panel/       the panel in real Chrome (tough.py, empty.py)
RESEARCH.md        competitor scan, the harm, the gap
IDEAS.md           parked ideas (Reels, Shorts, "reset my algorithm")
```
`firefox/` and `build-firefox.sh` are left over from the multi-site v0.5 build and aren't maintained.

## History
Every version (v0.5 → v0.17) is a commit; its message says what changed and why.
v0.5 tried to judge every site; v0.7 cut to LinkedIn only; v0.10 replaced labels with four buckets;
v0.12 moved the buckets into a side panel and stopped folding the feed; v0.13 added the meaning check;
v0.14 the buddy; v0.15 redesigned the panel around one answer; v0.16 fixed what an outside code review found
(an over-eager "caught up", caches that never forgot, a model that gave up for good) and hardened links and pictures;
v0.17 swapped most of the panel's words for icons (three tabs, a ring, one line for what was skipped).

Built with Claude Code by Aditya Mishra.
