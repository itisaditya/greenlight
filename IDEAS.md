# Ideas parking lot (version 2+)
Anything new goes here until day 7. Not into the code.

## Greenlight App (version 2, after day 7)
Standalone app with buttons: Instagram Reels, LinkedIn, Facebook, X, YouTube Shorts.
Each opens the site inside the app with the Greenlight engine built in, so signals + Forecast work
on the phone and on reels. Android: WebView app (free, Android Studio). Desktop: Electron.
Risks: Meta may limit logins/reels inside embedded browsers; third-party wrappers sit in a ToS grey zone.

## Reset my algorithm (6 Dec, high priority)
One button: "Reset to Career" / "Reset to Dark humour" after a night of memes.
1. Trigger the platform's own reset where it exists (Instagram suggested-content reset; YouTube watch-history pause/clear, "Not interested").
2. Greenlight retrains: skip off-mode items in <1s, linger on on-mode ones. Read-only.
Mission: users get the power, not the platforms.

## Comment-bait price check
"Comment X to get Y" reels: flag it, read the promise, check creator's link-in-bio (Topmate/Gumroad/Linktree) for ₹ price vs free. Label: likely paid / free / can't verify.

## Purpose before scroll (6 Dec night)
Before the feed opens, Greenlight asks: "What are you here for?" Serious / Career / Dark humour / just killing time.
Turns an impulse into a choice. Even if users skip it, the question alone changes behaviour.

## Scroller problems to solve
- You open the app and don't find what you came for.
- Distraction, no stopping point, time limits get blown.
- LinkedIn: you see AI slop, know it's slop, and click anyway because it's persuasive.

## LinkedIn = career-centric core
Make Greenlight's LinkedIn mode career-first: jobs, real data, skills. Slop hidden by default.

## Open question: free vs paid
What's free, what's paid (tiers)? Decide later.

## Vision locked (6 Dec, after the live LinkedIn test)
- Core: take control from the algorithm and give it to the user. Purpose pop-up ("What are we here for?") -> read ahead -> label + DIM what's not needed. User loved the dimming.
- Metric to decide: how long to scan vs how much the user needs to know (8 posts / 15s on LinkedIn today; reels ~0.5s each).
- Scanning should happen in the BACKGROUND (hidden tab), not in front of the user. Test whether a background tab still loads LinkedIn posts.
- Order: LinkedIn first (proof), then Instagram Reels + YouTube Shorts (the big goal: where users get stuck most).
- LinkedIn job-hunt mode: "Hey, check out this post" when a hiring post matches the user's skill set.
- Known fixes: "mentions AI" != worth it (add a "says nothing" filter); smarter scrolling for lazy-loaded feeds; catch "AI-generated profile" label on Instagram.
- Tomorrow: rewrite the 7-day plan around this.

## Three-question judge (brainstorm, 6 Dec night)
Every post gets 3 answers: TYPE (what it is) x TOPIC (what it's about) x QUALITY (substance or slop).
Types: Info/explainer, News, Job/opportunity, Meme/humour, Story/opinion, Promo/ad, Announcement/humblebrag, Bait/slop.
A mode is just a recipe: which types+topics shine, which dim.
- Career: Info, Job, News on career topics shine; Meme, Humblebrag, Bait dim.
- Dark humour: Memes (dark) shine; everything else dims.
- Chill: Memes, travel, stories shine; jobs, news, bait dim.
Label explains itself: "🟢 Job · AI · matches your skills", "🔴 Meme · off-mode".
