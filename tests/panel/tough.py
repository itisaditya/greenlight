# The panel, tested hard: a made-up feed of 26 posts in a real Chrome with the extension loaded.
# Run: pip install playwright && python3 tests/panel/tough.py [window width]   (needs Google Chrome; CHROME=path to override)
import asyncio, json, sys, os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); EXT = os.path.abspath(os.path.join(HERE, '..', '..', 'extension'))
CHROME = os.environ.get('CHROME') or next((c for c in ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] if os.path.exists(c)), None)
from playwright.async_api import async_playwright
WANT="GTM, presales, solutions engineer, n8n, automation, AI agent, Clay"
W = int(sys.argv[1]) if len(sys.argv) > 1 else 1440
fails=[]
def check(ok, what):
    print(('PASS ' if ok else 'FAIL ') + what); (None if ok else fails.append(what))
async def route(r):
    u=r.request.url
    if u.endswith('feed.js'): await r.fulfill(path=os.path.join(HERE, 'feed.js'), content_type='text/javascript')
    else: await r.fulfill(path=os.path.join(HERE, 'feed.html'), content_type='text/html')
async def main():
    async with async_playwright() as p:
        ctx=await p.chromium.launch_persistent_context(tempfile.mkdtemp(prefix='gl-test-'),executable_path=CHROME,headless=False,viewport={'width':W,'height':820},
            args=['--headless=new','--disable-extensions-except='+EXT,'--load-extension='+EXT,'--no-sandbox'])
        await ctx.route('https://www.linkedin.com/**', route)
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker', timeout=15000)
        await sw.evaluate("w => chrome.storage.local.set({glLinkedIn9:{mode:'set',want:w,pick:'apply',buddy:false}})", WANT)
        pg = ctx.pages[0] if ctx.pages else await ctx.new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await pg.goto('https://www.linkedin.com/feed/')
        await pg.evaluate("window.__lt=[]; new PerformanceObserver(l=>l.getEntries().forEach(e=>__lt.push(e.duration))).observe({type:'longtask'})")
        await pg.wait_for_function("[...document.querySelectorAll('[role=listitem]')].filter(p=>p.dataset.exp!=='ad').every(p=>p.dataset.glCat)", timeout=30000)
        await pg.wait_for_timeout(600)
        got = await pg.evaluate("[...document.querySelectorAll('[role=listitem]')].map(p=>({exp:p.dataset.exp, cat:p.dataset.glCat||'', why:p.dataset.glWhy||'', top:!!p.querySelector('.gl-top'), name:p.querySelector('.au a').textContent.split(' •')[0]}))")
        ad=[g for g in got if g['exp']=='ad'][0]
        check(ad['cat'] in ('ad','') and not ad['top'], 'the ad is left alone (no line, not sorted)')
        wrong=[g for g in got if g['exp']!='ad' and g['exp']!=g['cat']]
        check(len(wrong)<=2, f"sorted right: {len(got)-1-len(wrong)}/{len(got)-1}" + ('' if not wrong else '  misses: ' + '; '.join(f"{w['name']}: want {w['exp']} got {w['cat']} ({w['why']})" for w in wrong)))
        truth={k:sum(1 for g in got if g['cat']==k) for k in ['apply','gigs','read','noise']}
        ph = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('.gl-ph')].map(b=>[b.dataset.cat,b.querySelector('.gl-n').textContent]))")
        check(all(ph[k]==str(truth[k]) for k in truth), f"counts match the feed: {ph} vs {truth}")
        shots={}
        for k in ['apply','gigs','read','noise']:
            await pg.click(f'.gl-ph[data-cat={k}]'); await pg.wait_for_timeout(250)
            v = await pg.evaluate("""(k)=>({n:document.querySelector('.gl-ph[data-cat='+k+'] .gl-n').textContent, w:'', s:document.querySelector('.gl-done').textContent,
              tickets:[...document.querySelectorAll('.gl-ticket')].map(t=>t.innerText.replace(/\\n+/g,' | ')),
              reads:[...document.querySelectorAll('.gl-read')].map(t=>t.innerText.replace(/\\n+/g,' | ')),
              rc:[...document.querySelectorAll('.gl-rc-line')].map(t=>t.innerText.replace(/\\s+/g,' ')), total:document.querySelector('.gl-rc-total')?.innerText.replace(/\\s+/g,' ')})""", k)
            print(f"--- {k}: {v['n']} {v['w']} | {v['s']}")
            for t in v['tickets']+v['reads']: print('    ', t[:170])
            for t in v['rc']: print('    ', t)
            if k in ('apply','gigs'): check(len(v['tickets'])==truth[k] and v['n']==str(truth[k]), f'{k}: one ticket per post, hero says {v["n"]}')
            if k=='read': check(len(v['reads'])==truth[k], 'read: one headline per post')
            if k=='noise':
                s=sum(int(x.split()[-1]) for x in v['rc'])
                check(s==truth['noise'] and v['total'].endswith(str(truth['noise'])), f'receipt adds up: lines {s}, total "{v["total"]}", noise {truth["noise"]}')
                await pg.click('.gl-rc-line'); await pg.wait_for_timeout(200)
                n_open = await pg.evaluate("document.querySelectorAll('.gl-rc-post').length"); first_n = int(v['rc'][0].split()[-1])
                check(n_open==first_n, f'opening a receipt line lists its {first_n} posts ({n_open})')
            await pg.screenshot(path=os.path.join(tempfile.gettempdir(), f'gl_{k}_{W}.png'), clip=await pg.evaluate("(()=>{const r=document.querySelector('.gl-panel').getBoundingClientRect();return {x:r.x-8,y:Math.max(0,r.y-8),width:r.width+16,height:Math.min(r.height+16,800)}})()"))
        gig = await pg.evaluate("[...document.querySelectorAll('.gl-ph')].find(b=>b.dataset.cat==='gigs').click()")
        await pg.wait_for_timeout(200)
        gt = await pg.evaluate("[...document.querySelectorAll('.gl-ticket')].map(t=>t.innerText)")
        check(any('2-3 weeks' in t or '2–3 weeks' in t for t in gt) and any('₹40,000' in t for t in gt), 'gig tickets show how long or how much')
        late = await pg.evaluate("document.querySelectorAll('.gl-ticket .gl-c-late').length")
        check(any('early' in t.lower() for t in gt) and late >= 1, 'gig tickets say how fresh (early, or an hourglass when it may be taken)')
        await pg.click('.gl-ticket .gl-tk-main'); await pg.wait_for_timeout(200)
        more = await pg.evaluate("document.querySelector('.gl-tk-more')?.innerText || ''")
        check('DM' in more and 'portfolio' in more, f'opening a gig ticket says how to answer ("{more[:80]}")')
        await pg.click('.gl-ph[data-cat=apply]')
        check(not await pg.evaluate("document.querySelector('.gl-done').classList.contains('is-on')"), 'not "caught up" before you have looked')
        # scroll through the whole feed like a person
        await pg.evaluate("""async()=>{const sc=document.querySelector('main#workspace'); for(let y=0;y<=sc.scrollHeight;y+=260){sc.scrollTop=y; await new Promise(r=>setTimeout(r,1500));} }""")
        await pg.wait_for_timeout(1500)
        seen = await pg.evaluate("[...document.querySelectorAll('[role=listitem]')].filter(p=>p.dataset.glCat&&p.dataset.glCat!=='noise'&&p.dataset.glCat!=='ad').map(p=>!!p.dataset.glSeen)")
        check(all(seen), f'every worthwhile post counted as seen after scrolling ({sum(seen)}/{len(seen)})')
        done = await pg.evaluate("document.querySelector('.gl-done').classList.contains('is-on') ? document.querySelector('.gl-done').textContent : ''")
        check(bool(done), 'caught up: ' + done)
        await pg.screenshot(path=os.path.join(tempfile.gettempdir(), f'gl_done_{W}.png'), clip=await pg.evaluate("(()=>{const r=document.querySelector('.gl-panel').getBoundingClientRect();return {x:r.x-8,y:Math.max(0,r.y-8),width:r.width+16,height:Math.min(r.height+16,800)}})()"))
        # LinkedIn can throw away post boxes and build new ones: counts, "seen" and "caught up" must not change
        before = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('.gl-ph')].map(b=>[b.dataset.cat,b.querySelector('.gl-n').textContent]))")
        await pg.evaluate("""()=>{const L=document.getElementById('L'); window.__gone=[...L.children].slice(0,6); __gone.forEach(n=>n.remove())}""")
        await pg.wait_for_timeout(900)
        after_rm = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('.gl-ph')].map(b=>[b.dataset.cat,b.querySelector('.gl-n').textContent]))")
        check(after_rm==before, f'boxes removed: counts unchanged {after_rm}')
        check(await pg.evaluate("document.querySelector('.gl-done').classList.contains('is-on')"), 'boxes removed: still caught up')
        await pg.evaluate("""()=>{const L=document.getElementById('L'); for(const n of __gone.reverse()){const c=n.cloneNode(true); c.querySelectorAll('.gl-top').forEach(x=>x.remove());
            for(const k of Object.keys(c.dataset)) if(k.startsWith('gl')) delete c.dataset[k]; L.prepend(c);} }""")
        await pg.wait_for_timeout(2500)
        after_add = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('.gl-ph')].map(b=>[b.dataset.cat,b.querySelector('.gl-n').textContent]))")
        check(after_add==before, f'boxes rebuilt: no double counting {after_add}')
        rebuilt_seen = await pg.evaluate("[...document.getElementById('L').children].slice(0,6).filter(p=>p.dataset.glCat&&p.dataset.glCat!=='noise'&&p.dataset.glCat!=='ad').map(p=>!!p.dataset.glSeen)")
        check(all(rebuilt_seen), f'boxes rebuilt: still marked seen ({sum(rebuilt_seen)}/{len(rebuilt_seen)})')
        check(await pg.evaluate("document.querySelector('.gl-done').classList.contains('is-on')"), 'boxes rebuilt: still caught up')
        self_links = await pg.evaluate("[...document.querySelectorAll('a.gl-act, a.gl-apply')].filter(a => !a.getAttribute('href') || a.href.startsWith(location.origin + '/feed')).length")
        check(self_links == 0, f'every Apply button goes somewhere real ({self_links} point back at the feed)')
        layout = await pg.evaluate("""(()=>{const p=document.querySelector('.gl-panel').getBoundingClientRect(); const ad=document.querySelector('.adx'); const a=ad.getBoundingClientRect(); const over=!(p.bottom<=a.top||a.bottom<=p.top||p.right<=a.left||a.right<=p.left) && getComputedStyle(ad).display!=='none';
          return {inline:document.querySelector('.gl-panel').classList.contains('gl-inline'), over, unpinned:document.querySelectorAll('.gl-unpinned').length}})()""")
        print('layout', layout)
        check(not layout['over'], 'panel never sits on the ad')
        lt = await pg.evaluate("({n:__lt.length,total:Math.round(__lt.reduce((a,b)=>a+b,0)),max:Math.round(Math.max(0,...__lt))})")
        print('long tasks', lt)
        check(not errs, 'no errors' + ('' if not errs else ': ' + '; '.join(errs[:3])))
        await ctx.close()
    print('FAILED:', len(fails)); [print('  -', f) for f in fails]
    sys.exit(1 if fails else 0)
asyncio.run(main())
