import numpy as np, sys, os
from PIL import Image, ImageFilter

S = 1024
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
y, x = np.mgrid[0:S, 0:S].astype(np.float32)
cx = cy = (S - 1) / 2
K = 0.78  # design scale, leaves room for the glow inside the canvas
r = np.hypot(x - cx, y - cy) / (S / 2) / K
a = np.arctan2(y - cy, x - cx)

def band(inner, outer, soft=0.003):
    return np.clip((r - inner) / soft, 0, 1) * np.clip((outer - r) / soft, 0, 1)

def adist(ang):
    return np.abs(np.angle(np.exp(1j * (a - ang))))

def spikes(count, inner, outer, half, phase=0.0):
    m = np.zeros((S, S), np.float32)
    for i in range(count):
        t = np.clip((r - inner) / (outer - inner), 0, 1)
        m = np.maximum(m, np.clip((half * (1 - t) - adist(phase + i * 2 * np.pi / count)) / 0.004, 0, 1) * band(inner, outer))
    return m

def at(radius, ang):
    return cx + np.cos(ang) * radius * K * S / 2, cy + np.sin(ang) * radius * K * S / 2

def dots(count, radius, size, phase=0.0):
    m = np.zeros((S, S), np.float32)
    for i in range(count):
        sx, sy = at(radius, phase + i * 2 * np.pi / count)
        m = np.maximum(m, np.clip((size - np.hypot(x - sx, y - sy) / (S / 2) / K) / 0.003, 0, 1))
    return m

def leaves(count, radius, length, width, phase=0.0, tilt=0.5):
    """Pointed leaves lying along the ring, tilted outward a little."""
    m = np.zeros((S, S), np.float32)
    for i in range(count):
        ang = phase + i * 2 * np.pi / count
        sx, sy = at(radius, ang)
        d = ang + np.pi / 2 + tilt                      # leaf axis: tangent, tilted
        u = ((x - sx) * np.cos(d) + (y - sy) * np.sin(d)) / (S / 2) / K
        v = (-(x - sx) * np.sin(d) + (y - sy) * np.cos(d)) / (S / 2) / K
        t = np.clip(u / length, -1, 1)
        half = width * (1 - t ** 2)                      # lens shape, points at both ends
        m = np.maximum(m, np.clip((half - np.abs(v)) / 0.003, 0, 1) * (np.abs(u) < length))
        m = np.minimum(m, 1 - 0.6 * (np.abs(v) < 0.0025) * (np.abs(u) < length * 0.85) * (m > 0))  # vein
    return m

def blur(m, px):
    return np.array(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(px)), np.float32) / 255

def save(name, layers, halo):
    """layers: (mask, core colour). The glow is drawn from every layer in the halo colour."""
    lines = np.zeros((S, S), np.float32); rgb = np.zeros((S, S, 3), np.float32)
    for m, col in layers:
        rgb = rgb * (1 - m[..., None]) + np.array(col, np.float32) * m[..., None]; lines = np.maximum(lines, m)
    glow = np.clip(blur(lines, 10) * 1.6 + blur(lines, 28) * 1.2, 0, 1)
    out = np.array(halo, np.float32) * glow[..., None] * (1 - lines[..., None]) + rgb
    al = np.clip(np.maximum(lines, glow * 0.85), 0, 1)
    out = out / np.maximum(al, 1e-3)[..., None]
    Image.fromarray(np.dstack([np.clip(out, 0, 255), al * 255]).astype(np.uint8), "RGBA").save(os.path.join(OUT, name))

# Gilded: the sigil with an engraved track and red stones at the four big blades.
gaps = np.zeros((S, S), bool)
for i in range(4):
    gaps |= adist(np.pi / 4 + i * np.pi / 2) < 0.16
gold_lines = np.maximum.reduce([band(0.84, 0.875), band(0.93, 0.945) * ~gaps,
    (np.abs(np.sin(a * 60)) > 0.9) * band(0.89, 0.915) * 0.8, (np.abs(np.sin(a * 12)) > 0.985) * band(0.885, 0.925),
    spikes(4, 0.86, 1.0, 0.11, np.pi / 4), spikes(4, 0.86, 0.96, 0.06, 0.0), dots(8, 0.8, 0.012, np.pi / 8), band(0.775, 0.782) * 0.7])
save("marker-gilded.png", [(gold_lines, (255, 240, 190)), (dots(4, 0.905, 0.02, np.pi / 4), (220, 30, 45))], (255, 150, 40))

# Silver: a moonlit double ring with a groove, sixteen rivets and four crescents.
cres = np.zeros((S, S), np.float32)
for i in range(4):
    ang = i * np.pi / 2
    ox, oy = at(0.985, ang); ix, iy = at(1.0, ang)
    outer = np.hypot(x - ox, y - oy) / (S / 2) / K < 0.06
    inner = np.hypot(x - ix, y - iy) / (S / 2) / K < 0.05
    cres = np.maximum(cres, (outer & ~inner).astype(np.float32))
silver_lines = np.maximum.reduce([band(0.835, 0.86), band(0.875, 0.885) * 0.6, band(0.9, 0.925),
    (np.abs(np.sin(a * 36)) > 0.96) * band(0.865, 0.895) * 0.7, dots(16, 0.945, 0.011, np.pi / 16), cres, band(0.79, 0.795) * 0.5])
save("marker-silver.png", [(silver_lines, (245, 250, 255))], (140, 180, 255))

# Oak: a wooden hoop wound with a vine, eight leaves and four acorn-like knots.
vine = np.exp(-((r - (0.9 + 0.025 * np.sin(a * 8))) / 0.007) ** 2)
oak_lines = np.maximum.reduce([band(0.84, 0.865), np.clip(vine * 1.4, 0, 1), dots(4, 0.9, 0.022, 0.0)])
leaf = leaves(8, 0.945, 0.07, 0.03, np.pi / 8) + leaves(8, 0.86, 0.05, 0.022, 0.0, -0.6)
save("marker-oak.png", [(oak_lines, (205, 160, 95)), (np.clip(leaf, 0, 1), (170, 235, 120))], (120, 220, 90))
print("done")
