# Glowing turn markers to match Obsidian, Bone, Verdigris and Crimson (same scale as the first three).
import numpy as np, sys, os
from PIL import Image, ImageFilter

S = 1024
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
y, x = np.mgrid[0:S, 0:S].astype(np.float32)
cx = cy = (S - 1) / 2
K = 0.78
r = np.hypot(x - cx, y - cy) / (S / 2) / K
a = np.arctan2(y - cy, x - cx)

def band(inner, outer, soft=0.003):
    return np.clip((r - inner) / soft, 0, 1) * np.clip((outer - r) / soft, 0, 1)

def adist(ang):
    return np.abs(np.angle(np.exp(1j * (a - ang))))

def spikes(count, inner, outer, half, phase=0.0, bend=0.0):
    m = np.zeros((S, S), np.float32)
    for i in range(count):
        t = np.clip((r - inner) / (outer - inner), 0, 1)
        m = np.maximum(m, np.clip((half * (1 - t) - adist(phase + i * 2 * np.pi / count + t * bend)) / 0.004, 0, 1) * band(inner, outer))
    return m

def at(radius, ang):
    return cx + np.cos(ang) * radius * K * S / 2, cy + np.sin(ang) * radius * K * S / 2

def dots(count, radius, size, phase=0.0):
    m = np.zeros((S, S), np.float32)
    for i in range(count):
        sx, sy = at(radius, phase + i * 2 * np.pi / count)
        m = np.maximum(m, np.clip((size - np.hypot(x - sx, y - sy) / (S / 2) / K) / 0.003, 0, 1))
    return m

def local(radius, ang):
    sx, sy = at(radius, ang)
    u = (-(x - sx) * np.sin(ang) + (y - sy) * np.cos(ang)) / (S / 2) / K
    v = ((x - sx) * np.cos(ang) + (y - sy) * np.sin(ang)) / (S / 2) / K
    return u, v

def runes(count, inner, outer, seed, width=0.005):
    g = np.random.default_rng(seed)
    m = np.zeros((S, S), np.float32)
    rad = (inner + outer) / 2; h = (outer - inner) / 2
    for i in range(count):
        u, v = local(rad, i * 2 * np.pi / count)
        box = (np.abs(u) < h * 0.9) & (np.abs(v) < h)
        strokes = [(0.0, 0.0, 1)] + [(g.uniform(-0.5, 0.5), g.choice([-1.2, -0.6, 0.6, 1.2]), 0) for _ in range(g.integers(1, 3))]
        for off, slope, stem in strokes:
            d = np.abs(u) if stem else np.abs((u - off * h) - slope * v * 0.5) / np.sqrt(1 + (slope * 0.5) ** 2)
            m = np.maximum(m, np.clip((width - d) / 0.002, 0, 1) * box)
    return m

def blur(m, px):
    return np.array(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(px)), np.float32) / 255

def save(name, layers, halo):
    lines = np.zeros((S, S), np.float32); rgb = np.zeros((S, S, 3), np.float32)
    for m, col in layers:
        m = np.clip(m, 0, 1)
        rgb = rgb * (1 - m[..., None]) + np.array(col, np.float32) * m[..., None]; lines = np.maximum(lines, m)
    glow = np.clip(blur(lines, 10) * 1.6 + blur(lines, 28) * 1.2, 0, 1)
    out = np.array(halo, np.float32) * glow[..., None] * (1 - lines[..., None]) + rgb
    al = np.clip(np.maximum(lines, glow * 0.85), 0, 1)
    out = out / np.maximum(al, 1e-3)[..., None]
    Image.fromarray(np.dstack([np.clip(out, 0, 255), al * 255]).astype(np.uint8), "RGBA").save(os.path.join(OUT, name))

# Obsidian: a rune circle between two hoops, four long diamond points.
diag = np.min([adist(np.pi / 4 + i * np.pi / 2) for i in range(4)], axis=0)
obs = np.maximum.reduce([band(0.835, 0.855), band(0.955, 0.965), runes(36, 0.87, 0.945, 131) * (diag > 0.1),
    spikes(4, 0.85, 1.04, 0.07, np.pi / 4), band(0.78, 0.786) * 0.6])
inv = np.zeros((S, S), np.float32)
for i in range(4):
    t = np.clip((0.85 - r) / 0.06, 0, 1)
    inv = np.maximum(inv, np.clip((0.05 * (1 - t) - adist(np.pi / 4 + i * np.pi / 2)) / 0.004, 0, 1) * band(0.79, 0.85))
save("marker-obsidian.png", [(np.maximum(obs, inv), (235, 215, 255))], (160, 80, 255))

# Bone: a dotted hoop with four skulls at the quarters.
skull = np.zeros((S, S), np.float32); holes = np.zeros((S, S), np.float32)
for i in range(4):
    u, v = local(0.9, i * np.pi / 2)
    head = np.hypot(u, (v - 0.008) * 1.1) < 0.05
    jaw = (np.abs(u) < 0.028) & (v > -0.055) & (v < -0.015)
    skull = np.maximum(skull, (head | jaw).astype(np.float32))
    eyes = (np.hypot(u - 0.019, v + 0.0) < 0.013) | (np.hypot(u + 0.019, v + 0.0) < 0.013)
    nose = (np.abs(u) < 0.005) & (v < -0.012) & (v > -0.026)
    holes = np.maximum(holes, (eyes | nose).astype(np.float32))
near = np.min([adist(i * np.pi / 2) for i in range(4)], axis=0) > 0.13
bone = np.maximum.reduce([band(0.84, 0.86) * near, band(0.94, 0.95) * near, dots(48, 0.9, 0.007) * near, band(0.79, 0.795) * 0.5])
save("marker-bone.png", [(bone, (235, 230, 205)), (skull * (1 - holes), (240, 236, 215))], (130, 230, 110))

# Verdigris: a wave between two hoops, eight pearls.
wave = np.clip(1 - np.abs(r - (0.9 + 0.03 * np.sin(a * 12))) / 0.008, 0, 1)
ver = np.maximum.reduce([band(0.835, 0.855), band(0.955, 0.965), wave, band(0.79, 0.795) * 0.5])
save("marker-verdigris.png", [(ver, (190, 255, 235)), (dots(8, 0.9, 0.016, np.pi / 24), (240, 255, 250))], (40, 210, 190))

# Crimson: a thorned briar hoop, thorns curving outward, four drops.
briar = np.clip(1 - np.abs(r - (0.88 + 0.012 * np.sin(a * 6))) / 0.008, 0, 1)
briar2 = np.clip(1 - np.abs(r - (0.88 - 0.012 * np.sin(a * 6))) / 0.006, 0, 1)
th = spikes(24, 0.88, 0.99, 0.04, 0.0, 0.12)
drop = np.zeros((S, S), np.float32)
for i in range(4):
    u, v = local(0.8, np.pi / 4 + i * np.pi / 2)
    drop = np.maximum(drop, ((np.hypot(u, v + 0.01) < 0.022) | ((np.abs(u) < 0.022 * np.clip((0.04 - v) / 0.05, 0, 1)) & (v > -0.01) & (v < 0.04))).astype(np.float32))
save("marker-crimson.png", [(np.maximum.reduce([briar, briar2 * 0.8, th, band(0.95, 0.958) * 0.6]), (255, 170, 160)), (drop, (255, 60, 70))], (230, 20, 40))
print("done")
