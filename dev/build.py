#!/usr/bin/env python3
"""Assemble parts/ into one self-contained dist/index.html.
Order: head → <style>(all *.css sorted) → shell → each *.js sorted as its own <script> → end.
Each JS part gets its own <script> so a syntax error in one module cannot take down the others."""
import glob, os, sys, subprocess, argparse
ap = argparse.ArgumentParser()
ap.add_argument('--out', default='dist/index.html', help='output path relative to build/')
ap.add_argument('--only', default='', help='comma-separated module prefixes to include besides core/data/boot, e.g. 41-workout (default: all)')
args = ap.parse_args()
HERE = os.path.dirname(os.path.abspath(__file__))
P = os.path.join(HERE, 'parts')
def read(n): return open(os.path.join(P, n), encoding='utf-8').read()
head = read('00-head.html')
icons_path = os.path.join(P, '01-icons.html')
if os.path.exists(icons_path):
    head = head.replace('</script>\n', '</script>\n' + open(icons_path, encoding='utf-8').read(), 1) if '<!--ICONS-->' not in head else head.replace('<!--ICONS-->', open(icons_path, encoding='utf-8').read())
CORE = ('10-', '30-', '31-', '32-', '99-')
only = [x.strip() for x in args.only.split(',') if x.strip()]
def keep(f):
    if not only or f.startswith(CORE): return True
    return any(f.startswith(o) for o in only)
css_files = sorted(f for f in os.listdir(P) if f.endswith('.css') and keep(f))
js_files = sorted(f for f in os.listdir(P) if f.endswith('.js') and keep(f))
out = [head, '<style>\n']
for f in css_files:
    out.append(f'/* ===== {f} ===== */\n' + read(f) + '\n')
out.append('</style>\n')
out.append(read('20-shell.html'))
for f in js_files:
    src = read(f)
    if '</script' in src.lower():
        sys.exit(f'ERROR: {f} contains a literal </script> — escape it as <\\/script>')
    out.append(f'<script>/* ===== {f} ===== */\n{src}\n</script>\n')
out.append('</body>\n</html>\n')
html = ''.join(out)
os.makedirs(os.path.join(HERE, 'dist'), exist_ok=True)
dst = os.path.join(HERE, args.out)
os.makedirs(os.path.dirname(dst), exist_ok=True)
open(dst, 'w', encoding='utf-8').write(html)
# syntax check every JS part with node
bad = False
for f in js_files:
    r = subprocess.run(['node', '--check', os.path.join(P, f)], capture_output=True, text=True)
    if r.returncode != 0:
        bad = True
        print(f'SYNTAX ERROR in {f}:\n{r.stderr}')
print(f'built {dst}  ({len(html)/1024:.1f} KB; css={css_files}; js={js_files})')
sys.exit(1 if bad else 0)
