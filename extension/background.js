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
// Only Greenlight's own LinkedIn tab may ask, and only for a LinkedIn picture or a short list of texts.
const linkedInPicture = u => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'media.licdn.com'; } catch (e) { return false; } };
const fair = msg => msg.type === 'gl-ocr' ? typeof msg.url === 'string' && linkedInPicture(msg.url)
  : typeof msg.want === 'string' && msg.want.length <= 4000 && Array.isArray(msg.texts) && msg.texts.length <= 12 &&
    msg.texts.every(t => typeof t === 'string' && t.length <= 2000);
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== 'gl-ocr' && msg?.type !== 'gl-meaning') return;
  if (msg.target || sender.id !== chrome.runtime.id) return;   // meant for the reader page, or not from Greenlight
  if (!fair(msg)) { reply({ error: 'refused: not a LinkedIn picture or a fair request' }); return; }
  ensureReader()
    .then(() => ask(msg))
    .then(reply, e => reply({ error: String(e?.message || e) }));
  return true;   // the answer comes later
});
