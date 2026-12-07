// Greenlight judging engine. Pure rules, no AI, no network.
// judge(text) -> { signal: 'green'|'yellow'|'red', words, specifics, slop, giveaways[], reasons[] }
(function (root) {
  const PHRASES = [
    [/\bdelve\b/i, 'says "delve"'],
    [/in today'?s (fast[- ]paced|digital|ever[- ]changing)/i, '"in today\'s fast-paced world"'],
    [/here'?s the (thing|truth|kicker)/i, '"here\'s the thing"'],
    [/let that sink in/i, '"let that sink in"'],
    [/\bagree\s*\?/i, 'ends with "Agree?"'],
    [/\bthoughts\s*\?/i, 'asks "Thoughts?" for engagement'],
    [/comment ["']?(yes|below|\w+)["']? (below|and i'?ll|to get)/i, 'comment-bait'],
    [/\b(repost|reshare)\b|♻️/i, 'asks for reposts'],
    [/\bgame[- ]?changer\b/i, '"game-changer"'],
    [/\b(unlock|elevate|supercharge|skyrocket)\b/i, 'hype verbs (unlock/elevate/skyrocket)'],
    [/\b(humbled|thrilled|excited) to (announce|share)\b/i, '"thrilled to announce"'],
    [/\bnobody (talks|is talking) about\b/i, '"nobody talks about this"'],
    [/\b(unpopular opinion|hot take)\b/i, '"unpopular opinion" framing'],
    [/\bmost people\b/i, '"most people" framing'],
    [/\bfollow (me|for more)\b/i, 'asks you to follow'],
    [/\b(it'?s|this is|that'?s) not (just )?[^.!?\n]{1,40}[,;—–-]\s*(it'?s|this is|that'?s)\b/i, '"it\'s not X, it\'s Y" construction'],
    [/\bp\.?s\.?\b/i, 'P.S. tacked on'],
  ];
  const GENERIC = [
    /consistency is key/i, /never give up/i, /hard work (pays|beats)/i, /\bmindset\b/i,
    /\bgrowth\b/i, /\bjourney\b/i, /success is/i, /keep going/i, /believe in yourself/i,
    /the (secret|key) to/i, /\blessons? (i )?learned\b/i,
  ];
  const EMOJI_LINE = /^\s*(\p{Extended_Pictographic}|✅|👉|🔹|🔸|➡️|•|→)/u;

  function judge(raw) {
    const text = (raw || '').replace(/ /g, ' ').trim();
    const words = (text.match(/\S+/g) || []).length;
    const giveaways = [];
    const reasons = [];

    if (words < 15) {
      return { signal: 'yellow', words, specifics: 0, slop: 0, giveaways, reasons: ['Too short to judge'] };
    }

    // --- Slop giveaways ---
    for (const [re, label] of PHRASES) if (re.test(text)) giveaways.push(label);

    const dashes = (text.match(/—/g) || []).length;
    const dashRate = dashes / (words / 100);
    if (dashes >= 3 && dashRate > 1.5) giveaways.push(`heavy em dash use (${dashes})`);

    const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
    const shortLines = lines.filter(l => (l.match(/\S+/g) || []).length <= 10).length;
    if (lines.length >= 6 && shortLines / lines.length > 0.7) giveaways.push('broetry (one short line after another)');

    const emojiLines = lines.filter(l => EMOJI_LINE.test(l)).length;
    if (emojiLines >= 3) giveaways.push(`emoji bullets (${emojiLines})`);

    if (lines.length >= 3 && (lines[0].match(/\S+/g) || []).length <= 8 && /[.!?:]$/.test(lines[0]))
      giveaways.push('hook line on its own');

    const genericHits = GENERIC.filter(re => re.test(text)).length;
    if (genericHits >= 2) giveaways.push('generic self-help language');

    // --- Specifics (real information) ---
    const numbers = (text.match(/\b\d[\d,.]*\s?(%|k|m|cr|lakh|crore|x|hrs?|days?|years?|km|kg|₹|\$)?/gi) || []).length;
    const money = (text.match(/[₹$€£]\s?\d/g) || []).length;
    const links = (text.match(/https?:\/\/|www\./gi) || []).length;
    const sourced = (text.match(/\b(according to|source:|study|report|data|paper|survey)\b/gi) || []).length;
    const proper = (text.match(/(?<=[a-z,;] )[A-Z][a-zA-Z]{2,}/g) || []).length;
    const hard = numbers + money + links * 2 + sourced; // facts you could check
    const specifics = hard + Math.min(proper, 6) * 0.5;
    const density = specifics / (words / 100);

    const slop = giveaways.length;

    // --- Verdict ---
    let signal;
    if (slop >= 4 || (slop >= 2 && density < 1.5) || (genericHits >= 2 && density < 1)) signal = 'red';
    else if (hard >= 2 && density >= 3 && slop <= 1) signal = 'green';
    else if (hard >= 3 && density >= 4 && slop <= 2) signal = 'green';
    else signal = 'yellow';

    reasons.push(`${Math.round(specifics)} specifics in ${words} words`);
    if (slop) reasons.push(`${slop} slop giveaway${slop > 1 ? 's' : ''}`);
    else reasons.push('no slop patterns');

    return { signal, words, specifics: Math.round(specifics), slop, giveaways, reasons };
  }

  root.GreenlightEngine = { judge };
  if (typeof module !== 'undefined') module.exports = { judge };
})(typeof globalThis !== 'undefined' ? globalThis : this);
