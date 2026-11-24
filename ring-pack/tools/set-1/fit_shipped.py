# Shrink the shipped markers so they hug the shipped rings (ring 793/1024 of a square, marker 1.5 squares, sheet ratio 0.641).
import sys
from PIL import Image
import numpy as np
S, OUT = sys.argv[1], sys.argv[2]
scale = (793 / 1024) / 1.5 / 0.641
n = 824  # even margin keeps the centre on 511.5; 824/1024 = 0.8047
print('scale', round(scale, 4), 'used', n / 1024)
for k in ['gilded', 'oak', 'silver']:
    src = Image.open(f'{S}/rings/out/marker-{k}.png').convert('RGBA')
    small = src.resize((n, n), Image.LANCZOS)
    out = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0)); off = (1024 - n) // 2
    out.paste(small, (off, off))
    out.save(f'{OUT}/ffm-{k}.webp', 'WEBP', quality=90, method=6)
    a = np.array(out)[..., 3]; ys, xs = np.nonzero(a > 20)
    print(k, 'extent', (xs.max() - xs.min() + 1) / 1024, 'centre', (xs.max() + xs.min()) / 2, (ys.max() + ys.min()) / 2)
