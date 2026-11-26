# Lines up each loose ring part so the tool's whole-percent fit puts its inner edge on the art's cut (342 px of 1024).
# Run from ring-pack: python tools/mask/fitparts.py   (safe to run again; it measures before it moves anything)
import numpy as np
from PIL import Image

CUT, TARGET = 342.0, 341.9  # where the tool cuts token art; the ring's half-opaque edge tucks just under it, so no background shows between

def tool_fit(a):
    """fitRing in tool.html: median first pixel over alpha 128 along 360 rays, rounded to a whole percent."""
    W = a.shape[0]; c = W / 2; inner = []
    for ang in range(360):
        dx, dy = np.cos(np.radians(ang)), np.sin(np.radians(ang))
        for r in range(1, W):
            px, py = round(c + dx * r), round(c + dy * r)
            if px < 0 or py < 0 or px >= W or py >= W: break
            if a[py, px] > 128: inner.append(r); break
    f = sorted(inner)[len(inner) >> 1] / (W / 2)
    return min(160, max(50, round(68400 / (793 * f))))

def half_edge(a, angles=np.arange(0, 360, 0.5)):
    """Median radius, as a fraction of the half width, where alpha first crosses 128 (sub-pixel).
    Angles count anticlockwise from the right with y up, like the checks in Foundry's frame."""
    W = a.shape[0]; c = (W - 1) / 2; out = []
    for ang in angles:
        dx, dy = np.cos(np.radians(ang)), -np.sin(np.radians(ang))
        rs = np.arange(W * 0.3, W * 0.5, 0.05)
        xs, ys = c + dx * rs, c + dy * rs
        x0, y0 = np.floor(xs).astype(int), np.floor(ys).astype(int); fx, fy = xs - x0, ys - y0
        x1, y1 = np.clip(x0 + 1, 0, W - 1), np.clip(y0 + 1, 0, W - 1)
        v = (a[y0, x0] * (1 - fx) * (1 - fy) + a[y0, x1] * fx * (1 - fy) + a[y1, x0] * (1 - fx) * fy + a[y1, x1] * fx * fy)
        hit = np.nonzero(v >= 128)[0]
        if len(hit): out.append(rs[hit[0]])
    return float(np.median(out)) / (W / 2)

def placed(im, k, dy):
    """Scales the picture by k about its exact centre and moves it up by dy pixels, in one sub-pixel resample."""
    c = im.width / 2
    # PIL maps each output point to an input point: in = (out - c) / k + c, plus the shift.
    return im.transform(im.size, Image.AFFINE, (1 / k, 0, c - c / k, 0, 1 / k, c - c / k + dy), resample=Image.BICUBIC)

for n in ["gilded", "silver", "oak", "obsidian", "bone", "verdigris", "crimson"]:
    p = f"parts/rings/{n}.webp"; src = Image.open(p).convert("RGBA"); W = src.width
    S = tool_fit(np.array(src)[..., 3]); px = 793 * S / 200   # drawn pixels per unit of half width
    alpha = lambda i: np.array(i)[..., 3].astype(float)
    edges = lambda i: (half_edge(alpha(i), np.arange(10, 170, 1.0)) * px, half_edge(alpha(i), np.arange(190, 350, 1.0)) * px)
    k, dy, im = 1.0, 0.0, src
    for _ in range(4):   # solve scale and shift together until top and bottom both sit on the target
        top, bottom = edges(im)
        if abs(top - TARGET) < 0.05 and abs(bottom - TARGET) < 0.05: break
        k *= TARGET / ((top + bottom) / 2)
        dy += (bottom - top) / 2 / px * (W / 2)
        im = placed(src, k, dy)
    a = np.array(im); a[a[..., 3] == 0] = 0; im = Image.fromarray(a)
    assert tool_fit(a[..., 3]) == S, n
    if (k, dy) != (1.0, 0.0): im.save(p, "WEBP", quality=90, method=6, exact=True)
    top, bottom = edges(im)
    print(f"{n}: fit {S}%, inner edge top {top:.2f} / bottom {bottom:.2f} px (cut {CUT}), x{k:.4f}, up {dy:.2f}px")
