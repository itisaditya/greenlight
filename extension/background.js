// Greenlight's background: it opens the offscreen page (the picture reader and the meaning check) and passes requests to it.
// The LinkedIn tab asks; this makes sure the reader exists; the reader answers.
let opening = null;
async function ensureReader() {
  if (await chrome.offscreen.hasDocument()) return;
  opening = opening || chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['WORKERS'],
    justification: 'Reads the words in post pictures (Tesseract) and checks what posts are about (a small bundled model), in workers, on this computer.',
  }).finally(() => { opening = null; });
  await opening;
}
// A reader page that has only just opened may not be listening yet: try again a few times.
async function ask(msg, tries = 5) {
  try { return await chrome.runtime.sendMessage({ ...msg, target: 'gl-reader' }); }
  catch (e) {
    if (tries <= 1 || !/Receiving end does not exist/.test(String(e?.message))) throw e;
    await new Promise(r => setTimeout(r, 200));
    return ask(msg, tries - 1);
  }
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== 'gl-ocr' && msg?.type !== 'gl-meaning') return;
  ensureReader()
    .then(() => ask(msg))
    .then(reply, e => reply({ error: String(e?.message || e) }));
  return true;   // the answer comes later
});
