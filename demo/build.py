# Puts the extension's current css and js into demo/index.html (the demo page inlines them so it works on its own).
# Run after changing the extension: python3 demo/build.py
import os, re
HERE = os.path.dirname(os.path.abspath(__file__)); EXT = os.path.join(HERE, '..', 'extension')
page = open(os.path.join(HERE, 'index.html'), encoding='utf-8').read()
read = lambda f: open(os.path.join(EXT, f), encoding='utf-8').read().rstrip('\n')
# The page's first <style> holds linkedin.css, then the demo's own styles, which start at "*{box-sizing:border-box}".
start = page.index('<style>\n') + len('<style>\n'); end = page.index('\n*{box-sizing:border-box}', start)
page = page[:start] + read('linkedin.css') + '\n' + page[end:]
# Each extension script sits in its own <script> block, recognised by its first comment line.
for f, first in [('engine.js', '// Greenlight judging engine'), ('buddy.js', "// Greenlight's buddy"), ('linkedin.js', '// Greenlight for LinkedIn')]:
    s = page.index('<script>' + first) + len('<script>'); e = page.index('</script>', s)
    page = page[:s] + read(f) + '\n' + page[e:]
open(os.path.join(HERE, 'index.html'), 'w', encoding='utf-8').write(page)
print('demo/index.html rebuilt from extension/')
