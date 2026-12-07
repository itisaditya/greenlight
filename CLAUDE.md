# Greenlight

Traffic signals for your feed: 🟢 Read · 🟡 Skim · 🔴 Skip.
For people who refuse to be manipulated by their feed.

## Owner
Builds with Claude Code, no programming background. Explain the *why* behind changes (Feynman style), briefly. When a terminal command is needed, say what each part does.

## Core concept: the Feed Forecast (locked 6 Dec)
1. User picks a MODE (what they want right now): Career, Learning, News, No hustle, Dark humour, Chill.
   Modes are made of SEGMENTS the user can toggle (e.g. Career = jobs, industry data, how-tos; hide humblebrags).
2. User hits Forecast. The extension scrolls the feed itself for a set time (default 1 minute, human pace, read-only),
   judges everything against the mode, then scrolls back to the top.
3. Shows the forecast: "47 posts · 6 worth your time · 41 distraction", and every post on screen gets
   🟢 worth it / 🟡 skim / 🔴 distraction FOR THIS MODE.
4. Honest limit: rules can judge Career/Learning/News/No hustle (keywords + specifics + slop patterns).
   Dark humour and Chill need taste, so they arrive with the AI layer (day 6) or user-picked creator/keyword lists.
5. Targets: LinkedIn + YouTube Shorts first (v0.4). Shorts judged on title via judgeShort(); Instagram Reels later.
   mood-based skipping trains the algorithm via watch time.

## Hard rules
- READ-ONLY on every site. Allowed: read text, scroll, expand "…see more". Never like, follow, comment, message, open links or submit anything.
- Human-paced scrolling only (natural, slightly random speed). LinkedIn is strictest.
- ₹0. Free libraries only, no paid APIs, no API keys.
- Never claim "this is AI-written". Report AI-style *patterns* and information quality. Clusters matter, single giveaways don't.
- Scope lock until day 7: new ideas go in IDEAS.md, not into the code.

## Structure
- extension/engine.js   judging rules (pure function judge(text)); runs in browser and Node
- extension/content.js  finds posts per site, adds badges, answers the side panel
- extension/panel.*     side panel with counts and reasons
- test-feed.html        fake feed for testing without logging in anywhere
- Test the engine: `node -e "const {judge}=require('./extension/engine.js'); console.log(judge('text'))"`

## 7-day plan
- Day 1: engine + 🟢🟡🔴 on posts (LinkedIn, X, Reddit, test feed) + side panel. DONE in v0.1, verify on real LinkedIn.
- Day 2: modes + segments in the side panel; engine judges per mode. DONE in v0.2 (modes.js).
- Day 3: Forecast button: timed auto-scroll (default 1 min), auto-expand "…see more", reset to top, forecast summary.
- Day 4: "Is this worth my time?" prompt on any page + greens-only list + giveaway highlights inside posts.
- Day 5: Gmail, 👍/👎 on signals that tunes the rules.
- Day 6: Android share-button web app using the same engine; test Chrome's built-in on-device AI for one-line summaries.
- Day 7: polish, icon, demo.

## Phone build (v0.5)
- `bash build-firefox.sh` makes firefox/greenlight.xpi (Manifest V2, same engine) for Firefox Nightly on Android.
- floatbar.js = bottom bar "Next 10: X worth it, Y distraction" + mode/time chips (phone has no side panel).
- Shorts player: judged from document.title on each swipe (robust to YouTube DOM changes); bar shows "Last 10 Shorts".
- firefox/zi7QksdF is a stray temp file from a failed zip (deletion not allowed in this folder); safe to delete by hand.
