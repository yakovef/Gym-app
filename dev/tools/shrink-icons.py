#!/usr/bin/env python3
"""Reads a JSON object {name: 'data:image/png;base64,…'} on stdin and writes the same object with every PNG
reduced to a small colour palette (the icon is flat artwork, so this costs nothing visible and halves the size)."""
import sys, json, base64, io
from PIL import Image
src = json.load(sys.stdin)
out = {}
for k, uri in src.items():
    head, b64 = uri.split(',', 1)
    im = Image.open(io.BytesIO(base64.b64decode(b64))).convert('RGBA')
    q = im.quantize(colors=48, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    buf = io.BytesIO(); q.save(buf, format='PNG', optimize=True)
    small = base64.b64encode(buf.getvalue()).decode()
    out[k] = head + ',' + (small if len(small) < len(b64) else b64)
json.dump(out, sys.stdout)
