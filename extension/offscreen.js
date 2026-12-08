// Greenlight's picture reader. Chrome keeps this page out of sight; Tesseract runs in a worker started from here.
// Everything it needs ships inside the extension (ocr/): nothing is downloaded, nothing leaves the computer.
let worker = null;
function reader() {
  worker = worker || Tesseract.createWorker('eng', 1, {
    workerPath: chrome.runtime.getURL('ocr/worker.min.js'),
    corePath: chrome.runtime.getURL('ocr/tesseract-core-simd-lstm.wasm.js'),
    langPath: chrome.runtime.getURL('ocr'),
    workerBlobURL: false,
    cacheMethod: 'none',
    gzip: true,
  }).catch(e => { worker = null; throw e; });
  return worker;
}

// If Tesseract stops answering, give up on that picture and start a fresh reader next time.
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('reader took too long')), ms))]);

let line = Promise.resolve();   // one picture at a time
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.target !== 'gl-reader' || msg.type !== 'gl-ocr') return;
  if (sender.tab || sender.id !== chrome.runtime.id) return;   // only Greenlight's background passes requests here
  line = line.then(() => read(msg.url)).then(reply, e => reply({ error: String(e?.message || e) }));
  return true;
});

// The reader opens LinkedIn's pictures and nothing else, and refuses anything too big to be a post picture.
const MAX_BYTES = 15 * 1024 * 1024;
function linkedInPicture(u) {
  try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'media.licdn.com'; } catch (e) { return false; }
}
async function read(url) {
  if (!linkedInPicture(url)) throw new Error('not a LinkedIn picture');
  const t0 = performance.now();
  const res = await fetch(url, { credentials: 'omit' });
  if (!res.ok) throw new Error('picture did not load (' + res.status + ')');
  if (!linkedInPicture(res.url)) throw new Error('picture moved off LinkedIn');
  if (!/^image\//.test(res.headers.get('content-type') || '')) throw new Error('not a picture');
  if (+(res.headers.get('content-length') || 0) > MAX_BYTES) throw new Error('picture too big');
  const pic = await res.blob();
  if (pic.size > MAX_BYTES) throw new Error('picture too big');
  const t1 = performance.now();
  const w = await within(reader(), 20000).catch(e => { worker = null; throw e; });
  const t2 = performance.now();
  const { data } = await within(w.recognize(pic), 20000).catch(e => { w.terminate?.(); worker = null; throw e; });
  const t3 = performance.now();
  return { text: data.text, conf: Math.round(data.confidence),
    ms: { fetch: Math.round(t1 - t0), init: Math.round(t2 - t1), ocr: Math.round(t3 - t2) } };
}
