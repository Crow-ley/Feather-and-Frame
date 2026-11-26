# Rebuilds the pack ring sheets with a color band mask (-msk), the same layout Create Dynamic Ring uses.
# Run from ring-pack: python tools/mask/remask.py <folder with the 3.0.0 ff-*.webp/json sheets>
import json, os, sys
import numpy as np
from PIL import Image

SRC = sys.argv[1]
# Art's inner edge (frame radius), and the see-through grooves to back with a dark tone.
EDGE = {"gilded": .624, "silver": .653, "oak": .653, "obsidian": .624, "bone": .624, "verdigris": .624, "crimson": .624}
GROOVE = {"crimson": (.642, .658), "gilded": (.646, .662), "bone": (.646, .658), "obsidian": (.646, .660), "verdigris": (.645, .658)}
BAND_W = 0.034
OPENING = 342 / 512  # where the tool cuts token art off
BAND_START = OPENING - 0.012  # the band fades in under the art's cut edge, so no overhang is needed and no gap shows
# How much each ring grows so its band starts there; markers and the loose ring parts grow the same.
SCALE = {n: BAND_START / (e - BAND_W) for n, e in EDGE.items()}
ART_START = {"silver": .640, "oak": .640}  # where the art begins; the rest start at .6175
ART_START = {n: ART_START.get(n, .6175) for n in EDGE}
# Power-of-two sheet so PIXI builds mipmaps and the ring stays smooth when drawn small.
SHEET = (4096, 2048)
SIZES = [(1024, 0, 0, 2), (512, 0, 1024, 1), (256, 1536, 1024, 0.5)]  # size, x, y, gridTarget

def radius(s):
    y, x = np.mgrid[0:s, 0:s].astype(np.float32)
    return np.hypot(x - (s - 1) / 2, y - (s - 1) / 2) / (s / 2)

def clean_art(a, n):
    s = a.shape[0]; r = radius(s); edge = EDGE[n]
    # Everything inside where the art begins is the old thin band.
    a[r < ART_START[n]] = 0
    # The art's soft edge was blended with that white band: give it the solid colour just outside.
    y, x = np.mgrid[0:s, 0:s]; t = np.arctan2(y - (s - 1) / 2, x - (s - 1) / 2); src = edge + 0.005
    sx = np.clip(np.rint((s - 1) / 2 + np.cos(t) * src * s / 2), 0, s - 1).astype(int)
    sy = np.clip(np.rint((s - 1) / 2 + np.sin(t) * src * s / 2), 0, s - 1).astype(int)
    soft = (r < edge + 0.002) & (a[..., 3] > 0)
    a[soft, :3] = a[sy, sx, :3][soft]
    if n in GROOVE:
        lo, hi = GROOVE[n]; zone = (r >= lo) & (r <= hi)
        f = a.astype(np.float32); solid = zone & (f[..., 3] > 250)
        tone = f[solid][:, :3].mean(0) * 0.45; al = f[..., 3:4] / 255
        f[zone, :3] = (f[..., :3] * al + tone * (1 - al))[zone]; f[zone, 3] = 255
        a = f.clip(0, 255).astype(np.uint8)
    a[a[..., 3] == 0] = 0
    return a

def band_layer(s, edge, solid, fade):
    """The band, ending a pixel past where the art turns solid, with its inner fade centred on the art's opening."""
    px = 2 / s       # one pixel
    r = radius(s); lo, hi = OPENING - fade / 2, solid + px
    m = np.clip((r - lo) / fade, 0, 1) * np.clip((hi - r) / px, 0, 1)
    shade = 215 + 40 * np.cos((r - (lo + hi) / 2) / (hi - lo) * np.pi)
    return np.dstack([shade, shade, shade, m * 255]).clip(0, 255)

def solid_radius(alpha, edge):
    """Radius by which the art has turned solid at nearly every angle, looking outward from just inside its edge."""
    s = alpha.shape[0]; y, x = np.mgrid[0:s, 0:s].astype(np.float32)
    r = radius(s); t = np.arctan2(y - (s - 1) / 2, x - (s - 1) / 2)
    hit = (alpha >= 250) & (r > edge - 0.02)
    bins = ((t + np.pi) / (2 * np.pi) * 720).astype(int) % 720
    first = np.full(720, np.inf); np.minimum.at(first, bins[hit], r[hit])
    return float(np.percentile(first[np.isfinite(first)], 95))

def scaled(im, k):
    """Scales a square frame about its centre by k, keeping its size."""
    s = im.width; n = int(round(s * k)); big = im.resize((n, n), Image.LANCZOS); o = (n - s) // 2
    return big.crop((o, o, o + s, o + s))

for n, edge in EDGE.items():
    rid = f"ff-{n}"
    old = json.load(open(os.path.join(SRC, rid + ".json"))); sheet = Image.open(os.path.join(SRC, rid + ".webp")).convert("RGBA")
    def frame_img(key):
        f = old["frames"][key]["frame"]; return sheet.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))
    k = SCALE[n]
    art_full = scaled(Image.fromarray(clean_art(np.array(frame_img(f"{rid}-1024")), n), "RGBA"), k)
    edge_k = edge * k
    out = Image.new("RGBA", SHEET, (0, 0, 0, 0)); frames = {}
    fj = lambda x, y, s, extra=None: {"frame": {"x": x, "y": y, "w": s, "h": s}, "rotated": False, "trimmed": False,
        "spriteSourceSize": {"x": 0, "y": 0, "w": s, "h": s}, "sourceSize": {"w": s, "h": s}, "anchor": {"x": 0.5, "y": 0.5}, **(extra or {})}
    for s, x, y, grid in SIZES:
        # Each size is built from its own art and band, so the ring and its mask line up exactly.
        art = np.array(art_full if s == 1024 else art_full.resize((s, s), Image.LANCZOS)).astype(np.float32)
        solid = solid_radius(art[..., 3], edge_k)
        # The colour you see: a short soft fade, half each side of the art's opening.
        band = band_layer(s, edge_k, solid, 4 / s)
        # What Inner ring overhang cuts against: the same band with a crisp edge right at the opening.
        cut = band_layer(s, edge_k, solid, 2 / s * 0.5)
        aa = art[..., 3:4] / 255; ba = cut[..., 3:4] / 255
        # The band sits in the ring frame in black, so Inner ring overhang cuts token art away from it too.
        # Foundry paints the ring colour over it at the mask's alpha; black under a soft edge can't show as white.
        out_a = aa + ba * (1 - aa)
        ring = np.dstack([art[..., :3] * aa / np.maximum(out_a, 1e-6), out_a * 255])
        edge_px = (aa[..., 0] > 0.02) & (ba[..., 0] > 0)
        ring[edge_px, :3] = art[edge_px, :3]
        mask = np.dstack([band[..., :3], band[..., 3]])
        name = f"{rid}-{s}"
        # 4% larger so it reaches under the band's short fade at every size; too small to notice next to the loose part.
        out.paste(scaled(frame_img(f"{name}-bkg"), 1.04), (x, y)); frames[f"{name}-bkg"] = fj(x, y, s)
        out.paste(Image.fromarray(ring.clip(0, 255).astype(np.uint8), "RGBA"), (x + s, y)); frames[name] = fj(x + s, y, s, {"gridTarget": grid})
        out.paste(Image.fromarray(mask.clip(0, 255).astype(np.uint8), "RGBA"), (x + 2 * s, y)); frames[f"{name}-msk"] = fj(x + 2 * s, y, s)
    o = np.array(out); o[o[..., 3] == 0] = 0
    Image.fromarray(o).save(os.path.join("rings", rid + ".webp"), "WEBP", quality=90, method=6, exact=True)
    cfg = {"defaultColorBand": {"startRadius": round(BAND_START - 0.012, 4), "endRadius": 0.9}, "defaultRingColor": "#ffffff"}
    data = {"frames": frames, "config": cfg, "meta": {**old["meta"], "size": {"w": SHEET[0], "h": SHEET[1]}}}
    json.dump(data, open(os.path.join("rings", rid + ".json"), "w"), indent=1)
    print(rid, cfg["defaultColorBand"])

# Turn markers grow with their ring, from the 3.0.0 originals.
for n, k in SCALE.items():
    m = Image.open(os.path.join(SRC, f"ffm-{n}.webp")).convert("RGBA")
    mm = np.array(scaled(m, k)); mm[mm[..., 3] == 0] = 0
    Image.fromarray(mm).save(os.path.join("markers", f"ffm-{n}.webp"), "WEBP", quality=90, method=6, exact=True)
print("scales", {n: round(k * 100) for n, k in SCALE.items()})
