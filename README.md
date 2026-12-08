# Greenlight for LinkedIn

A Chrome extension for job seekers. It reads your LinkedIn feed and sorts every post into four buckets:

| Bucket | What lands there |
|---|---|
| **Apply** | Real openings that match your words, with a way to apply |
| **Gigs** | Freelance and contract work (e.g. "looking for an n8n expert") |
| **Worth reading** | Posts about your topics |
| **Noise** | Everything else, with the reason: other role, someone looking for work, personal news, bait, selling, too short, filler, not your topics |

Each post gets one line that says why it's in its bucket, e.g. `Noise · other role: Data Engineer` or
`Bait · wants you to comment instead of applying`.

A panel in LinkedIn's right column stays on screen while you scroll and answers one question: *is anything here worth
my time?* One big number, then four phrases you can tap: `3 to apply · 2 gigs · 5 worth reading · 14 skipped`.
- **Openings and gigs are tickets:** the verdict, the role and the pay; who posted and one button. Gigs also say what
  they need, how long or how much, how fresh ("5h ago · early") and how to answer.
- **Worth reading is a list of headlines,** best match first.
- **Skipped is a receipt:** the minutes you got back and each reason with its count. Tap a line to check it.
- **You're caught up:** once every post worth your time has been on your screen, Greenlight says so.

Tap anything and the feed jumps to that post. The feed itself is never folded or hidden.

Keywords alone let in posts that only mention your topics (every AI-news post, if your words include "AI agent").
So each Worth-reading post is also checked for meaning by a small model bundled in the extension
([all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) via Transformers.js). Posts that
aren't close to any of your words move to Noise, with the reason.

**Experiment:** tap the green light next to "Greenlight" to wake a small buddy. It hatches out of a tab's count,
refuses to come out for Noise, flies to the post you tap, and cheers when you apply. Off by default; a few KB, no library.

Posts that are just a poster ("We're hiring" on an image, a few words of caption) get their picture read by
[Tesseract](https://github.com/naptha/tesseract.js), which ships inside the extension and runs on your computer.

**Version:** 0.15 · **Cost:** ₹0 · **Data sent anywhere:** none · **[Case study](https://claude.ai/artifact/92UyWjBVATnR9ou9186qqJ)**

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
Plain rules in JavaScript. No AI model, no API key, no server.
1. **Ads** are left exactly as LinkedIn shows them: not labelled, not counted, not listed.
2. **Opening or gig?** Signs for and against are added up. Advice about hiring, hiring news and listicles count against.
   Bait and scam signs win: fees, paid referrals, Telegram/WhatsApp funnels, "comment to get the link", follow-first.
3. **Is it yours?** An opening counts when its *title* matches your words or their family
   (GTM, presales, automation and AI agents, docs), not when its description mentions a tool you know.
4. **Everything else** goes to Worth reading if it's about your topics, or to Noise with its reason.
5. **Meaning check.** A Worth-reading post must also be close in meaning to one of your words, or it moves to Noise.
   On 63 hand-sorted real posts: all 10 useful ones kept, 5 of 22 off-topic ones dropped. About 1.6 s to start,
   then ~0.15 s per post, on a hidden page outside LinkedIn's tab.

Writing quality (filler, slop patterns, specifics) is judged in `extension/engine.js`.
Everything else is in `extension/linkedin.js`; every LinkedIn selector sits in `SEL` at the top, so a markup change is a one-place fix.

## Hard rules
- **Read-only.** Never likes, follows, comments, messages or submits. Never opens a link or scrolls on its own
  (tapping a card is you asking it to).
- **Never hides or folds posts.** The feed stays whole; the panel does the sorting.
- **Never covers an ad.** LinkedIn pins an ad block in the right column; Greenlight unpins it so the panel can't sit on top of it.
- **Never says "this is AI-written".** It reports patterns and information quality.
- **Nothing leaves the browser.** Settings live in Chrome's local extension storage. The picture reader downloads
  nothing and sends nothing; it only fetches the post's own picture from LinkedIn, as your browser already did.

## Testing
- `node test_rules.js` runs 40 rule tests on made-up posts, including four "poster" posts as Tesseract reads them.
- `python3 tests/panel/tough.py` loads the extension in real Chrome on a made-up feed of 26 posts and checks every
  number the panel shows: buckets (25/25 right), counts, the receipt's sum, gig details, "seen" and "caught up", that
  the ad is untouched and never covered, in a wide and a narrow window. v0.15: all checks pass.
- v0.11 was checked read-only against 117 hand-labelled real posts (kept out of the repo). On 56 posts the rules
  hadn't seen: v0.10 sorted 73% correctly, v0.11 77%. Job verdicts on posts that weren't openings: 10 → 0.
- v0.11.1, live on 30 new feed posts labelled blind: 21 of 22 organic posts in the right bucket, 8 of 8 ads untouched.
  The feed kept loading with a bucket picked (90 → 95 → 100 posts, no scrolling by the extension).

## Limits
- Reads words, not intent. A careful scammer can pass; an honest recruiter who writes "DM me" gets a caution.
- Doesn't check the poster's profile or company page, and can't see where `lnkd.in` short links go.
- Tested on one person's feed. Numbers are small-sample, not a benchmark.
- **LinkedIn's User Agreement prohibits extensions that change how the site looks.** Accounts using them risk
  restriction. Use at your own risk.

## Project layout
```
extension/        the extension (manifest, engine.js, linkedin.js, linkedin.css, icons)
extension/ocr/    Tesseract.js 7.0.0 + English data, bundled (Apache 2.0); run by offscreen.html in a worker
extension/meaning/ Transformers.js + all-MiniLM-L6-v2 (quantized), bundled (Apache 2.0 / MIT); run by meaning.js
demo/index.html   sample feed, self-contained
test_rules.js     rule tests
RESEARCH.md       competitor scan, the harm, the gap
IDEAS.md          parked ideas (Reels, Shorts, "reset my algorithm")
```
`firefox/` and `build-firefox.sh` are left over from the multi-site v0.5 build and aren't maintained.

## History
Every version (v0.5 → v0.13) is a commit; its message says what changed and why.
v0.5 tried to judge every site; v0.7 cut to LinkedIn only; v0.10 replaced labels with four buckets;
v0.12 moved the buckets into a side panel and stopped folding the feed; v0.13 added the meaning check.

Built with Claude Code by Aditya Mishra.
