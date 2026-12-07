# Greenlight for LinkedIn

A Chrome extension (Manifest V3) for job seekers. It reads the LinkedIn feed in the browser and sorts every post into
four buckets: Apply, Gigs, Worth reading, Noise. Every post gets one line saying why. Tap a bucket to see only that.

## Owner
Builds with Claude Code, no programming background. Explain the *why* behind changes (Feynman style), briefly.
When a terminal command is needed, say what each part does.
On product and design: think like Steve Jobs. Keep it radically simple; letting go of good ideas is the test.

## Hard rules
- Read-only. The extension never likes, follows, comments, messages, opens links, scrolls or submits anything.
- Ads stay exactly as LinkedIn shows them: no label, not counted, never folded (LinkedIn's terms forbid obscuring ads).
- Never hide feed posts with display:none. A folded post keeps a slim row, or LinkedIn stops loading more posts.
  Even slim rows can leave LinkedIn's "end of feed" marker in view after a load, and LinkedIn waits for it to leave
  and come back. nudge() handles that: while you are at the end with a bucket picked, it stretches our own tail element
  for a moment. It never scrolls the page and stops when the end is off screen.
- ₹0. No paid APIs, no API keys. Nothing leaves the browser.
- Never claim "this is AI-written". Report patterns and information quality.
- Real people's posts used for testing never go into this repo.

## Structure
- extension/engine.js    judge(text): writing quality (filler, slop patterns, specifics). Runs in browser and Node.
- extension/linkedin.js  everything else: what a post is (opening, gig, seeker, bait), whether it's about your words,
                         the four buckets, the bar, the lines, folding. Every LinkedIn selector is in SEL at the top.
- extension/linkedin.css
- demo/index.html        a sample feed that shows how it works
- test_rules.js          rule tests on made-up posts: `node test_rules.js`
- build-firefox.sh, firefox/  left over from the v0.5 phone build; not kept up to date

## How a post is sorted (classify in linkedin.js)
1. A paid post is left alone.
2. Is it an opening or a gig? Signs for and against are added up (jobScore, gigScore). Bait and scam signs win.
3. An opening is yours when its title matches your words, or the family they belong to (GTM, presales, automation, docs).
4. Anything else goes to Noise with its reason (someone looking for work, personal news, bait, selling, too short,
   filler, not your topics), or to Worth reading when it is about your topics.

## History
Every version is a git tag (v0.5 to v0.11).
