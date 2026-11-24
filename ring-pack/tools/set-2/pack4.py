# Packs each ring and its background into a Foundry dynamic ring spritesheet, laid out like
# Feather & Frame's buildRingSheet() (standard sheet, 1024/512/256 frames), and saves the
# turn markers as WebP.
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(OUT, "rings"), exist_ok=True)
os.makedirs(os.path.join(OUT, "turn-markers"), exist_ok=True)

# Where F&F puts a custom ring in a 1024 frame (TPL.standard, ringBase 793) and how it clips the background.
CX, CY, RING_W, BACK_R = 512, 511, 793, 342
# The color ring: a light band just inside each ring, in ring-art units (1 = the art's edge).
BAND_IN, BAND_OUT = 0.775, 0.80
LAYOUT = [(1024, 0, 0, 2), (512, 0, 1024, 1), (256, 1024, 1024, 0.5)]

RINGS = [("ff-obsidian", "Obsidian", "ring-obsidian", "bg-void"),
         ("ff-bone", "Bone", "ring-bone", "bg-crypt"),
         ("ff-verdigris", "Verdigris", "ring-verdigris", "bg-sea"),
         ("ff-crimson", "Crimson", "ring-crimson", "bg-blood")]

def with_band(ring):
    """Adds the color ring under the art: a smooth light-grey band Foundry tints with the ring color."""
    S = ring.width
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    r = np.hypot(x - (S - 1) / 2, y - (S - 1) / 2) / (S / 2)
    m = np.clip((r - BAND_IN) / 0.004, 0, 1) * np.clip((BAND_OUT - r) / 0.004, 0, 1)
    shade = 215 + 40 * np.cos((r - (BAND_IN + BAND_OUT) / 2) / (BAND_OUT - BAND_IN) * np.pi)
    band = Image.fromarray(np.dstack([shade, shade, shade, m * 255]).clip(0, 255).astype(np.uint8), "RGBA")
    band.alpha_composite(ring)
    return band

def frame_json(x, y, s, extra=None):
    f = {"frame": {"x": x, "y": y, "w": s, "h": s}, "rotated": False, "trimmed": False,
         "spriteSourceSize": {"x": 0, "y": 0, "w": s, "h": s}, "sourceSize": {"w": s, "h": s}, "anchor": {"x": 0.5, "y": 0.5}}
    if extra: f.update(extra)
    return f

def back_frame(back):
    """The background as F&F draws it: scaled to the ring's width, clipped to a circle of radius 342."""
    f = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    b = back.resize((RING_W, RING_W), Image.LANCZOS)
    f.alpha_composite(b, (CX - RING_W // 2, CY - RING_W // 2))
    mask = Image.new("L", (4096, 4096), 0)
    ImageDraw.Draw(mask).ellipse([(CX - BACK_R) * 4, (CY - BACK_R) * 4, (CX + BACK_R) * 4, (CY + BACK_R) * 4], fill=255)
    mask = mask.resize((1024, 1024), Image.LANCZOS)
    f.putalpha(Image.fromarray(np.minimum(np.array(f)[..., 3], np.array(mask))))
    return f

def ring_frame(ring):
    f = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    f.alpha_composite(ring.resize((RING_W, RING_W), Image.LANCZOS), (CX - RING_W // 2, CY - RING_W // 2))
    return f

half = RING_W / 2 / 512  # Foundry measures the band from the frame's centre, 1 at its edge
band = {"startRadius": round(BAND_IN * half, 4), "endRadius": round(BAND_OUT * half, 4)}
registry = []
for rid, label, ring_name, back_name in RINGS:
    ring = with_band(Image.open(os.path.join(SRC, ring_name + ".png")).convert("RGBA"))
    bkg1024, ring1024 = back_frame(Image.open(os.path.join(SRC, back_name + ".png")).convert("RGBA")), ring_frame(ring)
    sheet = Image.new("RGBA", (2048, 1536), (0, 0, 0, 0))
    frames = {}
    for s, fx, fy, grid in LAYOUT:
        sheet.alpha_composite(bkg1024.resize((s, s), Image.LANCZOS), (fx, fy))
        sheet.alpha_composite(ring1024.resize((s, s), Image.LANCZOS), (fx + s, fy))
        frames[f"{rid}-{s}-bkg"] = frame_json(fx, fy, s)
        frames[f"{rid}-{s}"] = frame_json(fx + s, fy, s, {"gridTarget": grid})
    sheet.save(os.path.join(OUT, "rings", rid + ".webp"), "WEBP", quality=90, method=6)
    data = {"frames": frames, "config": {"defaultColorBand": band, "defaultRingColor": "#ffffff"},
            "meta": {"app": "Feather & Frame", "image": rid + ".webp", "format": "RGBA8888", "size": {"w": 2048, "h": 1536}, "scale": "1"}}
    with open(os.path.join(OUT, "rings", rid + ".json"), "w") as fh:
        json.dump(data, fh, indent=1)
    registry.append({"id": rid, "label": label, "spritesheet": f"modules/feather-and-frame/assets/rings/{rid}.json"})

# Markers: the same refit as the shipped three (824 of 1024, centred).
for name in ("obsidian", "bone", "verdigris", "crimson"):
    src = Image.open(os.path.join(SRC, f"marker-{name}.png")).convert("RGBA").resize((824, 824), Image.LANCZOS)
    out = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)); out.paste(src, (100, 100))
    out.save(os.path.join(OUT, "turn-markers", f"ffm-{name}.webp"), "WEBP", quality=90, method=6)
print("band", band)
