#!/usr/bin/env python3
"""Contact sheets: put screenshots side by side so many screens can be reviewed in one image.
Usage: python3 tools/sheet.py <folder-with-pngs> [--cols 4] [--w 390] [--out <folder>/sheets]"""
import sys, os, glob, argparse
from PIL import Image, ImageDraw
ap = argparse.ArgumentParser()
ap.add_argument('folder')
ap.add_argument('--cols', type=int, default=4)
ap.add_argument('--w', type=int, default=390, help='width of each tile in px')
ap.add_argument('--out', default=None)
a = ap.parse_args()
files = sorted(glob.glob(os.path.join(a.folder, '*.png')))
out = a.out or os.path.join(a.folder, 'sheets')
os.makedirs(out, exist_ok=True)
LABEL = 22
for i in range(0, len(files), a.cols):
    chunk = files[i:i + a.cols]
    tiles = []
    for f in chunk:
        im = Image.open(f).convert('RGB')
        h = round(im.height * a.w / im.width)
        tiles.append((os.path.basename(f)[:-4], im.resize((a.w, h), Image.LANCZOS)))
    H = max(t[1].height for t in tiles) + LABEL
    sheet = Image.new('RGB', (a.w * len(tiles) + 8 * (len(tiles) - 1), H), (128, 128, 128))
    d = ImageDraw.Draw(sheet)
    x = 0
    for name, im in tiles:
        d.rectangle([x, 0, x + a.w, LABEL], fill=(20, 20, 20))
        d.text((x + 6, 5), name, fill=(240, 240, 240))
        sheet.paste(im, (x, LABEL))
        x += a.w + 8
    p = os.path.join(out, 'sheet-%02d.png' % (i // a.cols + 1))
    sheet.save(p)
    print(p, sheet.size)
