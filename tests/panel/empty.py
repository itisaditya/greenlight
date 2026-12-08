# An empty feed: the panel must still appear, first saying it is waiting, then that it can't find posts.
# Run: python3 tests/panel/empty.py [window width]   (needs Playwright and Chrome, like tough.py)
import asyncio, sys, os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); EXT = os.path.abspath(os.path.join(HERE, '..', '..', 'extension'))
CHROME = os.environ.get('CHROME') or next((c for c in ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] if os.path.exists(c)), None)
from playwright.async_api import async_playwright
W = int(sys.argv[1]) if len(sys.argv) > 1 else 1440
fails = []
def check(ok, what):
    print(('PASS ' if ok else 'FAIL ') + what); (None if ok else fails.append(what))
async def route(r):
    if r.request.url.endswith('feed.js'): await r.fulfill(body='window.POSTS = [];', content_type='text/javascript')
    else: await r.fulfill(path=os.path.join(HERE, 'feed.html'), content_type='text/html')
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(prefix='gl-empty-'), executable_path=CHROME, headless=False, viewport={'width': W, 'height': 820},
            args=['--headless=new', '--disable-extensions-except=' + EXT, '--load-extension=' + EXT, '--no-sandbox'])
        await ctx.route('https://www.linkedin.com/**', route)
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker', timeout=15000)
        await sw.evaluate("() => chrome.storage.local.set({glLinkedIn9:{mode:'set',want:'GTM, n8n',pick:'apply',buddy:false}})")
        pg = ctx.pages[0] if ctx.pages else await ctx.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('https://www.linkedin.com/feed/')
        await pg.wait_for_timeout(4000)
        early = await pg.evaluate("document.querySelector('.gl-panel .gl-empty')?.textContent || ''")
        if W >= 1180: check('Waiting' in early, f'wide, early: says it is waiting ("{early}")')
        await pg.wait_for_timeout(15000)
        late = await pg.evaluate("document.querySelector('.gl-panel .gl-empty')?.textContent || ''")
        check('find any posts' in late, f'after 15 s: says it can’t find posts ("{late}")')
        check(not errs, 'no errors' + ('' if not errs else ': ' + '; '.join(errs[:3])))
        await ctx.close()
    print('FAILED:', len(fails)); [print('  -', f) for f in fails]
asyncio.run(main())
