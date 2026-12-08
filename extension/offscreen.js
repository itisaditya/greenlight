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
  line = line.then(() => read(msg.url)).then(reply, e => reply({ error: String(e?.message || e) }));
  return true;
});

async function read(url) {
  const t0 = performance.now();
  const res = await fetch(url, { credentials: 'omit' });
  if (!res.ok) throw new Error('picture did not load (' + res.status + ')');
  const pic = await res.blob();
  const t1 = performance.now();
  const w = await within(reader(), 20000).catch(e => { worker = null; throw e; });
  const t2 = performance.now();
  const { data } = await within(w.recognize(pic), 20000).catch(e => { w.terminate?.(); worker = null; throw e; });
  const t3 = performance.now();
  return { text: data.text, conf: Math.round(data.confidence),
    ms: { fetch: Math.round(t1 - t0), init: Math.round(t2 - t1), ocr: Math.round(t3 - t2) } };
}
