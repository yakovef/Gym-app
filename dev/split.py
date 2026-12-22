#!/usr/bin/env python3
"""split.py - the exact inverse of build.py: one built index.html  ->  parts/.

build.py glues the files of parts/ together like this (nothing else is added or changed):

    00-head.html                      with the line <!--ICONS--> replaced by the text of 01-icons.html
    <style>\\n
      /* ===== NAME.css ===== */\\n  + NAME.css + \\n        for every *.css, sorted by name
    </style>\\n
    20-shell.html
      <script>/* ===== NAME.js ===== */\\n + NAME.js + \\n</script>\\n     for every *.js, sorted by name
    </body>\\n</html>\\n

split.py reads such a file and writes the fragments back, byte for byte:

    python3 split.py --in /home/user/Gym-app/index.html      # regenerate parts/ from the shipped file
    python3 split.py --in FILE --parts SOMEDIR               # ... into another directory
    python3 split.py --check                                 # prove the round trip, change nothing

Safety
  * Before anything is written the fragments are glued together again in memory with the same rules
    as build.py; if that does not reproduce the input byte for byte, split.py stops.
  * Existing part files with DIFFERENT content are never overwritten silently: split.py stops and lists
    them. With --force they are first copied to parts.bak/<UTC time>/ and then replaced; *.css / *.js
    parts that are not in the input (build.py would pick them up) are moved there as well.
  * Fragment names come from the labels inside the input file; anything that is not a plain file name
    ending in .css / .js is rejected.

--check [--in FILE]   (default FILE: /home/user/Gym-app/index.html)
  1. splits FILE into a temporary directory below dist/,
  2. runs a copy of the real build.py on those fragments and compares the result with FILE (sha256),
  3. tells whether the live parts/ are identical to the fragments of FILE, and
  4. runs the real build.py on the live parts/ (into a temporary file below dist/) and compares that as well.
  Exit status 0 = the split -> build round trip of FILE is byte-identical (steps 1-2).
  With --strict, steps 3 and 4 must hold as well (parts/ in sync with FILE).
"""
import argparse
import hashlib
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SHIPPED = '/home/user/Gym-app/index.html'
END = '</body>\n</html>\n'
ICONS_MARK = '<!--ICONS-->'
NAME_OK = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:css|js)$')
STYLE_OPEN = re.compile(r'<style>\n(?=/\* ===== [^\n]+?\.css ===== \*/\n|</style>\n)')
CSS_LABEL = re.compile(r'/\* ===== ([^\n]+?\.css) ===== \*/\n')
CSS_NEXT = re.compile(r'\n(?=/\* ===== [^\n]+?\.css ===== \*/\n|</style>\n)')
JS_OPEN = re.compile(r'<script>/\* ===== ([^\n]+?\.js) ===== \*/\n')
JS_CLOSE = '\n</script>\n'
# the text of 01-icons.html inside the head: a run of <link rel="icon" ...> / <link rel="apple-touch-icon" ...> lines
ICONS_RUN = re.compile(r'(?:<link rel="(?:icon|apple-touch-icon|shortcut icon|mask-icon)"[^\n]*\n)+')


class SplitError(Exception):
    pass


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def split_html(html):
    """Built document (str) -> ordered dict {part name: text}. Raises SplitError when it is not a build.py file."""
    if not html.endswith(END):
        raise SplitError('the file does not end with </body>\\n</html>\\n')
    m = STYLE_OPEN.search(html)
    if not m:
        raise SplitError('no <style> block with part labels found')
    head_built = html[:m.start()]
    pos = m.end()
    parts = {}
    css_names = []
    while not html.startswith('</style>\n', pos):
        lm = CSS_LABEL.match(html, pos)
        if not lm:
            raise SplitError('expected a /* ===== NAME.css ===== */ label at offset %d' % pos)
        nm = CSS_NEXT.search(html, lm.end())
        if not nm:
            raise SplitError('unterminated CSS part %s' % lm.group(1))
        css_names.append(lm.group(1))
        parts[lm.group(1)] = html[lm.end():nm.start()]
        pos = nm.end()
    pos += len('</style>\n')
    body_end = len(html) - len(END)
    jm = JS_OPEN.search(html, pos)
    shell = html[pos:jm.start()] if jm else html[pos:body_end]
    js_names = []
    pos = jm.start() if jm else body_end
    while pos < body_end:
        jm = JS_OPEN.match(html, pos)
        if not jm:
            raise SplitError('expected <script>/* ===== NAME.js ===== */ at offset %d' % pos)
        close = html.find(JS_CLOSE, jm.end())          # build.py guarantees that a part holds no </script
        if close < 0 or close + len(JS_CLOSE) > body_end:
            raise SplitError('unterminated JS part %s' % jm.group(1))
        js_names.append(jm.group(1))
        parts[jm.group(1)] = html[jm.end():close]
        pos = close + len(JS_CLOSE)
    for n in css_names + js_names:
        if not NAME_OK.match(n):
            raise SplitError('refusing part name %r' % n)
    for names in (css_names, js_names):
        if names != sorted(set(names)):
            raise SplitError('part labels are not unique and sorted: %s' % names)
    # head: take the icon links out again
    if ICONS_MARK in head_built:
        raise SplitError('the built head still contains %s' % ICONS_MARK)
    im = ICONS_RUN.search(head_built)
    out = {}
    if im:
        out['00-head.html'] = head_built[:im.start()] + ICONS_MARK + head_built[im.end():]
        out['01-icons.html'] = im.group(0)
    else:
        out['00-head.html'] = head_built
    for n in css_names:
        out[n] = parts[n]
    out['20-shell.html'] = shell
    for n in js_names:
        out[n] = parts[n]
    return out


def _as_read_by_build(text):
    """build.py reads the parts in text mode: universal newlines turn \\r\\n and \\r into \\n."""
    return text.replace('\r\n', '\n').replace('\r', '\n')


def assemble(parts):
    """The rules of build.py, in memory (used to prove that a split is lossless before writing it)."""
    rd = lambda n: _as_read_by_build(parts[n])
    head = rd('00-head.html')
    if '01-icons.html' in parts:
        icons = rd('01-icons.html')
        head = head.replace('</script>\n', '</script>\n' + icons, 1) if ICONS_MARK not in head else head.replace(ICONS_MARK, icons)
    css = sorted(n for n in parts if n.endswith('.css'))
    js = sorted(n for n in parts if n.endswith('.js'))
    out = [head, '<style>\n']
    for f in css:
        out.append('/* ===== %s ===== */\n' % f + rd(f) + '\n')
    out.append('</style>\n')
    out.append(rd('20-shell.html'))
    for f in js:
        src = rd(f)
        if '</script' in src.lower():
            raise SplitError('%s contains a literal </script>: build.py refuses such a part' % f)
        out.append('<script>/* ===== %s ===== */\n%s\n</script>\n' % (f, src))
    out.append(END)
    return ''.join(out)


def load(path):
    data = open(path, 'rb').read()
    try:
        return data, data.decode('utf-8')
    except UnicodeDecodeError as e:
        raise SplitError('%s is not valid UTF-8: %s' % (path, e))


def split_file(path):
    data, html = load(path)
    parts = split_html(html)
    again = assemble(parts).encode('utf-8')
    if again != data:
        raise SplitError('gluing the fragments together again does not reproduce %s (%d vs %d bytes)%s'
                         % (path, len(again), len(data), '; the file contains CR characters' if b'\r' in data else ''))
    return data, parts


def is_part_file(name):
    return name in ('00-head.html', '01-icons.html', '20-shell.html') or name.endswith('.css') or name.endswith('.js')


def write_parts(parts, parts_dir, force):
    """Write the fragments. Returns (written, unchanged, backed_up). Stops on conflicts unless force."""
    os.makedirs(parts_dir, exist_ok=True)
    conflicts, stale = [], []
    for name, text in parts.items():
        p = os.path.join(parts_dir, name)
        if os.path.exists(p) and open(p, 'rb').read() != text.encode('utf-8'):
            conflicts.append(name)
    for name in sorted(os.listdir(parts_dir)):
        if is_part_file(name) and name not in parts and os.path.isfile(os.path.join(parts_dir, name)):
            stale.append(name)
    if (conflicts or stale) and not force:
        msg = ['%s already holds different sources; nothing was written.' % parts_dir]
        if conflicts:
            msg.append('  parts that differ from the input: ' + ', '.join(conflicts))
        if stale:
            msg.append('  parts that are not in the input (build.py would include them): ' + ', '.join(stale))
        msg.append('  Re-run with --force to replace them (the current files are first saved to parts.bak/<time>/).')
        raise SplitError('\n'.join(msg))
    backup = None
    if conflicts or stale:
        backup = os.path.join(os.path.dirname(os.path.abspath(parts_dir)), 'parts.bak', time.strftime('%Y%m%dT%H%M%SZ', time.gmtime()))
        os.makedirs(backup, exist_ok=True)
        for name in conflicts:
            shutil.copy2(os.path.join(parts_dir, name), os.path.join(backup, name))
        for name in stale:
            shutil.move(os.path.join(parts_dir, name), os.path.join(backup, name))
    written = unchanged = 0
    for name, text in parts.items():
        p = os.path.join(parts_dir, name)
        blob = text.encode('utf-8')
        if os.path.exists(p) and open(p, 'rb').read() == blob:
            unchanged += 1
            continue
        with open(p, 'wb') as fh:
            fh.write(blob)
        written += 1
    return written, unchanged, backup


def run_build(build_dir, out_rel):
    """Run build.py that lives in build_dir; returns (returncode, output text)."""
    r = subprocess.run([sys.executable, os.path.join(build_dir, 'build.py'), '--out', out_rel],
                       capture_output=True, text=True, cwd=build_dir)
    return r.returncode, (r.stdout + r.stderr).strip()


def check(path, strict):
    data, parts = split_file(path)
    ref = sha256(data)
    print('reference        %s' % path)
    print('  sha256         %s  (%d bytes, %d parts)' % (ref, len(data), len(parts)))
    os.makedirs(os.path.join(HERE, 'dist'), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='.roundtrip-', dir=os.path.join(HERE, 'dist'))
    ok_tool = ok_parts = ok_live = False
    try:
        # 1+2: split the reference, build it again with a copy of the real build.py
        write_parts(parts, os.path.join(tmp, 'parts'), force=False)
        shutil.copy2(os.path.join(HERE, 'build.py'), os.path.join(tmp, 'build.py'))
        rc, out = run_build(tmp, 'dist/index.html')
        built = os.path.join(tmp, 'dist', 'index.html')
        got = sha256(open(built, 'rb').read()) if os.path.exists(built) else '(no output)'
        ok_tool = (got == ref and rc == 0)
        print('split -> build   %s  %s%s' % (got, 'IDENTICAL' if got == ref else 'DIFFERENT', '' if rc == 0 else '  (build.py exit %d)' % rc))
        if rc != 0:
            print('  ' + out.replace('\n', '\n  '))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    # 3: are the live parts the fragments of the reference?
    live_dir = os.path.join(HERE, 'parts')
    diff = []
    for name, text in parts.items():
        p = os.path.join(live_dir, name)
        if not os.path.exists(p):
            diff.append(name + ' (missing)')
        elif open(p, 'rb').read() != text.encode('utf-8'):
            diff.append(name)
    extra = [n for n in sorted(os.listdir(live_dir)) if is_part_file(n) and n not in parts] if os.path.isdir(live_dir) else []
    ok_parts = not diff and not extra
    print('parts/           %s' % ('identical to the fragments of the reference' if ok_parts else
                                  'DIFFERENT from the reference: ' + ', '.join(diff + [e + ' (extra)' for e in extra])))
    # 4: build the live parts with the real build.py
    if os.path.isdir(live_dir) and os.path.exists(os.path.join(HERE, 'build.py')):
        tmp_name = '.roundtrip-check-%d.html' % os.getpid()      # unique: several checks may run at once
        rc, out = run_build(HERE, 'dist/' + tmp_name)
        built = os.path.join(HERE, 'dist', tmp_name)
        got = sha256(open(built, 'rb').read()) if os.path.exists(built) else '(no output)'
        ok_live = (got == ref and rc == 0)
        print('build of parts/  %s  %s%s' % (got, 'IDENTICAL' if got == ref else 'DIFFERENT', '' if rc == 0 else '  (build.py exit %d)' % rc))
        if os.path.exists(built):
            os.remove(built)
    print('RESULT: split -> build round trip of the reference is %s; live parts/ are %s the reference.'
          % ('BYTE-IDENTICAL' if ok_tool else 'BROKEN', 'in sync with' if (ok_parts and ok_live) else 'NOT in sync with'))
    return 0 if (ok_tool and (not strict or (ok_parts and ok_live))) else 1


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--in', dest='src', default=None, help='built HTML file to split (default for --check: %s)' % SHIPPED)
    ap.add_argument('--parts', default=os.path.join(HERE, 'parts'), help='directory to write the fragments to (default: parts/ next to this script)')
    ap.add_argument('--force', action='store_true', help='replace existing parts that differ (they are saved to parts.bak/<time>/ first)')
    ap.add_argument('--check', action='store_true', help='prove the split -> build round trip; parts/ is not modified')
    ap.add_argument('--strict', action='store_true', help='with --check: also require the live parts/ to reproduce the reference')
    args = ap.parse_args()
    try:
        if args.check:
            return check(args.src or SHIPPED, args.strict)
        if not args.src:
            ap.error('--in FILE is required (the shipped file is %s)' % SHIPPED)
        data, parts = split_file(args.src)
        written, unchanged, backup = write_parts(parts, args.parts, args.force)
        print('split %s  (%d bytes, sha256 %s)' % (args.src, len(data), sha256(data)))
        for name, text in parts.items():
            print('  %8d  %s' % (len(text.encode('utf-8')), name))
        print('%d parts -> %s  (%d written, %d already identical%s)'
              % (len(parts), args.parts, written, unchanged, '; previous files saved to ' + backup if backup else ''))
        return 0
    except SplitError as e:
        print('split.py: ' + str(e), file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
