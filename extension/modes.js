// Greenlight modes. Each mode = segments (keyword groups) the user can toggle.
// A post is judged for quality by engine.js, then for relevance to the active mode here.
(function (root) {
  const MODES = {
    career: {
      label: 'Career', ready: true,
      segments: {
        jobs:     { label: 'Jobs & hiring', on: true,  re: /\b(hiring|job|role|opening|vacanc|apply|interview|recruit|position|internship|referral)\w*/i },
        industry: { label: 'Industry data', on: true,  re: /\b(revenue|market|funding|raised|layoffs?|growth rate|valuation|quarter|q[1-4]|report|survey|salary|ctc|lpa)\b/i },
        howto:    { label: 'How-tos & tools', on: true, re: /\b(how to|step|guide|tutorial|template|framework|tool|workflow|tip|lesson from|case study)\w*/i },
        skills:   { label: 'Skills & tech', on: true,  re: /\b(ai|python|sql|postgres|database|automation|n8n|api|cloud|code|software|engineering|latency|cost|design|writing|product|sales|marketing|data)\b/i },
      },
      hide: { humblebrag: { label: 'Hide humblebrags', on: true } },
    },
    learning: {
      label: 'Learning', ready: true,
      segments: {
        explain:  { label: 'Explainers', on: true, re: /\b(because|why|how|means|explained|works|the reason|in short)\b/i },
        research: { label: 'Research & papers', on: true, re: /\b(study|paper|research|arxiv|journal|experiment|evidence|data)\b/i },
        history:  { label: 'History & stories', on: true, re: /\b(in (1[0-9]{3}|20[0-2][0-9])|century|history|founded|invented|origin)\b/i },
      },
      hide: { humblebrag: { label: 'Hide humblebrags', on: true } },
    },
    news: {
      label: 'News', ready: true,
      segments: {
        events: { label: 'What happened', on: true, re: /\b(today|yesterday|announced|launched|reported|according to|confirmed|breaking|said on)\b/i },
        policy: { label: 'Policy & economy', on: true, re: /\b(government|policy|rbi|budget|tax|law|court|election|inflation|gdp|rupee)\b/i },
        tech:   { label: 'Tech news', on: true, re: /\b(launch|release|update|version|startup|acquire|acquisition|openai|anthropic|google|apple)\b/i },
      },
      hide: { humblebrag: { label: 'Hide humblebrags', on: true } },
    },
    nohustle: {
      label: 'No hustle', ready: true,
      segments: {}, // anything goes, as long as it isn't slop or hustle-bro content
      hide: { humblebrag: { label: 'Hide humblebrags', on: true }, motivation: { label: 'Hide motivational posts', on: true } },
    },
    darkhumour: { label: 'Dark humour', ready: false, segments: {}, hide: {} },
    chill:      { label: 'Chill', ready: false, segments: {}, hide: {} },
  };

  const HUMBLEBRAG = /\b(humbled|thrilled|excited|honou?red|proud) to (announce|share)|\bnew (position|role) as\b|\bgrateful for the journey\b/i;
  const MOTIVATION = /\b(never give up|keep going|believe in yourself|mindset|hustle|grind|success is|consistency is key|rise and grind)\b/i;

  // settings: { mode: 'career', segments: { career: { jobs: true, ... } }, hide: { career: { humblebrag: true } } }
  function isOn(settings, mode, kind, key) {
    const v = settings?.[kind]?.[mode]?.[key];
    return v === undefined ? MODES[mode][kind][key].on : v;
  }

  function judgeForMode(text, settings) {
    const base = root.GreenlightEngine.judge(text);
    const mode = MODES[settings?.mode] ? settings.mode : 'career';
    const m = MODES[mode];
    const out = { ...base, mode: m.label, reasons: [...base.reasons] };

    if (m.hide.humblebrag && isOn(settings, mode, 'hide', 'humblebrag') && HUMBLEBRAG.test(text)) {
      return { ...out, signal: 'red', reasons: ['Humblebrag (hidden in ' + m.label + ')', ...out.reasons] };
    }
    if (m.hide.motivation && isOn(settings, mode, 'hide', 'motivation') && MOTIVATION.test(text)) {
      return { ...out, signal: 'red', reasons: ['Motivational filler (hidden in ' + m.label + ')', ...out.reasons] };
    }

    const active = Object.entries(m.segments).filter(([k]) => isOn(settings, mode, 'segments', k));
    if (active.length) {
      const hits = active.filter(([, s]) => s.re.test(text)).map(([, s]) => s.label);
      if (!hits.length) {
        return { ...out, signal: base.signal === 'green' ? 'yellow' : 'red',
                 reasons: ['Off-mode: nothing for ' + m.label, ...out.reasons] };
      }
      out.reasons.unshift('Matches: ' + hits.join(', '));
    }
    return out;
  }

  // Short videos (YouTube Shorts, later Reels): only the title/caption is readable, so judge on that.
  const BAIT = /wait for it|follow for part|part \d|link in bio|comment ["“]?yes|tag \d|giveaway|you won'?t believe|watch till the end|#shorts?\s*$|🔥🔥|💀\s*$/i;
  function judgeShort(text, settings) {
    const mode = MODES[settings?.mode] ? settings.mode : 'career';
    const m = MODES[mode];
    const base = { words: (text.match(/\S+/g) || []).length, specifics: 0, slop: 0, giveaways: [], mode: m.label };
    if (BAIT.test(text)) return { ...base, signal: 'red', giveaways: ['engagement bait'], reasons: ['Bait title ("wait for it", part 2, giveaways)'] };
    if (MOTIVATION.test(text) && mode !== 'career') return { ...base, signal: 'red', reasons: ['Motivational filler'] };
    const active = Object.entries(m.segments).filter(([k]) => isOn(settings, mode, 'segments', k));
    const hits = active.filter(([, sg]) => sg.re.test(text)).map(([, sg]) => sg.label);
    if (hits.length) return { ...base, signal: 'green', reasons: ['Fits ' + m.label + ': ' + hits.join(', ')] };
    const clean = text.replace(/#\w+/g, '').match(/\S+/g) || [];
    if (clean.length < 5) return { ...base, signal: 'yellow', reasons: ["Can't tell: title too vague to judge without watching"] };
    if (!active.length) return { ...base, signal: 'yellow', reasons: ['No slop found'] };
    return { ...base, signal: 'red', reasons: ['Off-mode for ' + m.label] };
  }

  root.GreenlightModes = { MODES, judgeForMode, judgeShort };
})(typeof globalThis !== 'undefined' ? globalThis : this);
