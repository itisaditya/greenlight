// Greenlight's meaning check. It runs on the same hidden reader page as the picture reader, never in LinkedIn's tab.
// A small model (all-MiniLM-L6-v2, bundled in meaning/) turns text into a "meaning fingerprint"; two fingerprints
// that point the same way mean two texts are about the same thing. Nothing is downloaded, nothing leaves the computer.
import { pipeline, env } from './meaning/transformers.min.js';

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = chrome.runtime.getURL('meaning/models/');
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL('meaning/');
env.backends.onnx.wasm.numThreads = 1;

let model = null;
const fingerprints = new Map();   // your words -> one fingerprint per word, worked out once
function load() {
  model = model || pipeline('feature-extraction', 'all-MiniLM-L6-v2', { dtype: 'q8', device: 'wasm' })
    .catch(e => { model = null; throw e; });
  return model;
}
async function fingerprint(text) {
  const run = await load();
  return (await run(text, { pooling: 'mean', normalize: true })).data;
}
const closeness = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

let line = Promise.resolve();   // one batch at a time
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.target !== 'gl-reader' || msg.type !== 'gl-meaning') return;
  if (sender.tab || sender.id !== chrome.runtime.id) return;   // only Greenlight's background passes requests here
  line = line.then(async () => {
    const t0 = performance.now();
    // Each of your words gets its own fingerprint. A post counts as close when it is close to any one of them:
    // one blurred fingerprint for the whole list scored a plain GTM post as far away.
    if (!fingerprints.has(msg.want)) {
      const words = msg.want.split(/;/).flatMap(w => w.includes(':') ? [w] : w.split(',')).map(w => w.trim()).filter(Boolean);
      const prints = [];
      for (const w of words) prints.push(await fingerprint(w));
      fingerprints.set(msg.want, prints);
      // Words you no longer use are forgotten: keep the last few sets only.
      while (fingerprints.size > 3) fingerprints.delete(fingerprints.keys().next().value);
    }
    const mine = fingerprints.get(msg.want);
    const t1 = performance.now();
    const scores = [];
    for (const t of msg.texts) {
      const f = await fingerprint(t);
      scores.push(Math.round(Math.max(...mine.map(m => closeness(f, m))) * 1000) / 1000);
    }
    return { scores, ms: { start: Math.round(t1 - t0), each: Math.round((performance.now() - t1) / Math.max(1, msg.texts.length)) } };
  }).then(reply, e => reply({ error: String(e?.message || e) }));
  return true;
});
