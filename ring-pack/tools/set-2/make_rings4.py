# Four more built-in rings and backgrounds: Obsidian, Bone, Verdigris, Crimson.
# Same geometry as the first three (ring body 0.80 to 0.995, background disk 0.87).
import numpy as np, sys, os
from PIL import Image, ImageFilter

S = 1024
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
y, x = np.mgrid[0:S, 0:S].astype(np.float32)
cx = cy = (S - 1) / 2
r = np.hypot(x - cx, y - cy) / (S / 2)
a = np.arctan2(y - cy, x - cx)
rng = np.random.default_rng(41)

def noise(scale, seed):
    g = np.random.default_rng(seed).random((S // scale + 2, S // scale + 2)).astype(np.float32)
    return np.array(Image.fromarray((g * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC), np.float32) / 255

def ring_noise(seed):
    v = np.random.default_rng(seed).random(4096).astype(np.float32)
    return np.interp(r * 2048, np.arange(4096), v)

def band(inner, outer, soft=0.004):
    return np.clip((r - inner) / soft, 0, 1) * np.clip((outer - r) / soft, 0, 1)

def adist(ang):
    return np.abs(np.angle(np.exp(1j * (a - ang))))

def metal(base, hi, lo, inner, outer, seed):
    t = (r - inner) / (outer - inner)
    bevel = np.clip(np.cos((t - 0.5) * np.pi), 0, 1) ** 0.6
    light = 0.55 + 0.45 * np.cos(a + 2.3)
    n = noise(64, seed) * 0.18 + noise(6, seed + 1) * 0.06
    k = np.clip(bevel * (0.55 + 0.6 * light) + n - 0.2, 0, 1)[..., None]
    c = np.array(lo) * (1 - k) + np.array(hi) * k
    return c * 0.85 + np.array(base) * 0.15

def flat(col):
    return np.broadcast_to(np.array(col, np.float32), (S, S, 3))

def save_ring(name, layers):
    rgb = np.zeros((S, S, 3), np.float32); al = np.zeros((S, S), np.float32)
    for col, m in layers:
        m = np.clip(m, 0, 1)
        rgb = rgb * (1 - m[..., None]) + col * m[..., None]; al = np.maximum(al, m)
    Image.fromarray(np.dstack([np.clip(rgb, 0, 255), al * 255]).astype(np.uint8), "RGBA").save(os.path.join(OUT, name))

def at(radius, ang):
    return cx + np.cos(ang) * radius * S / 2, cy + np.sin(ang) * radius * S / 2

def dots(count, radius, size, phase=0.0):
    m = np.zeros((S, S), np.float32)
    for i in range(count):
        sx, sy = at(radius, phase + i * 2 * np.pi / count)
        m = np.maximum(m, np.clip((size - np.hypot(x - sx, y - sy) / (S / 2)) / 0.004, 0, 1))
    return m

def gems(count, radius, size, color, phase=0.0):
    rgb = np.zeros((S, S, 3), np.float32); m = np.zeros((S, S), np.float32)
    col = np.array(color, np.float32)
    for i in range(count):
        sx, sy = at(radius, phase + i * 2 * np.pi / count)
        d = np.hypot(x - sx, y - sy) / (S / 2) / size
        g = np.hypot(x - (sx - size * S * 0.12), y - (sy - size * S * 0.12)) / (S / 2) / size
        inside = np.clip((1 - d) / 0.08, 0, 1)
        c = col * (1.15 - 0.6 * d[..., None] ** 2) + 255 * np.clip(1 - g * 3.2, 0, 1)[..., None] ** 2
        rgb = rgb * (1 - inside[..., None]) + c * inside[..., None]; m = np.maximum(m, inside)
    return np.clip(rgb, 0, 255), m

def diamonds(count, radius, size, phase=0.0):
    m = np.zeros((S, S), np.float32)
    for i in range(count):
        sx, sy = at(radius, phase + i * 2 * np.pi / count)
        d = (np.abs(x - sx) + np.abs(y - sy)) / (S / 2)
        m = np.maximum(m, np.clip((size - d) / 0.004, 0, 1))
    return m

def runes(count, inner, outer, seed, width=0.006):
    """A track of small angular glyphs: each slot gets a stem and one or two random strokes."""
    g = np.random.default_rng(seed)
    m = np.zeros((S, S), np.float32)
    rad = (inner + outer) / 2; h = (outer - inner) / 2
    for i in range(count):
        ang = i * 2 * np.pi / count
        sx, sy = at(rad, ang)
        # local frame: u along the ring, v outward
        u = (-(x - sx) * np.sin(ang) + (y - sy) * np.cos(ang)) / (S / 2)
        v = ((x - sx) * np.cos(ang) + (y - sy) * np.sin(ang)) / (S / 2)
        box = (np.abs(u) < h * 0.9) & (np.abs(v) < h)
        strokes = [(0.0, 0.0, 1)]
        for _ in range(g.integers(1, 3)):
            strokes.append((g.uniform(-0.5, 0.5), g.choice([-1.2, -0.6, 0.6, 1.2]), 0))
        for off, slope, stem in strokes:
            if stem:
                d = np.abs(u)
            else:
                d = np.abs((u - off * h) - slope * v * 0.5) / np.sqrt(1 + (slope * 0.5) ** 2)
            m = np.maximum(m, np.clip((width - d) / 0.002, 0, 1) * box)
    return m

def blur(m, px):
    return np.array(Image.fromarray(np.clip(m, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(px)), np.float32)

# Obsidian: glassy black stone, violet runes, bright violet rims, four amethysts.
glass = metal((14, 12, 20), (85, 70, 110), (4, 3, 7), 0.83, 1.0, 51)
sheen = np.clip(np.cos(a + 2.3), 0, 1) ** 6 * np.clip(1 - np.abs(r - 0.955) / 0.02, 0, 1)
glass = glass + sheen[..., None] * np.array([150, 130, 190])
rune = runes(28, 0.89, 0.93, 52, 0.0045)
violet = flat((165, 95, 235))
rim = metal((170, 120, 230), (240, 215, 255), (90, 50, 140), 0.80, 0.845, 53)
gem_rgb, gem_m = gems(4, 0.91, 0.032, (190, 80, 255), np.pi / 4)
save_ring("ring-obsidian.png", [(rim * 0.35, band(0.80, 0.845)), (glass, band(0.84, 0.995)), (violet, band(0.838, 0.845, 0.002)), (violet, band(0.975, 0.982, 0.002)),
    (flat((70, 40, 110)), band(0.875, 0.879, 0.002) + band(0.941, 0.945, 0.002)), (violet, rune * (np.min([adist(np.pi / 4 + i * np.pi / 2) for i in range(4)], axis=0) > 0.1)),
    (metal((60, 50, 80), (180, 160, 210), (20, 15, 30), 0.87, 0.95, 54), diamonds(4, 0.91, 0.05, np.pi / 4)), (gem_rgb, gem_m)])

# Bone: pale bone segments like vertebrae, cracks, eight small skulls.
bone_n = noise(40, 61) * 0.5 + noise(8, 62) * 0.2
seg = np.abs(np.sin(a * 24))
t = np.clip((r - 0.84) / 0.155, 0, 1)
shade = (0.55 + 0.45 * np.sin(t * np.pi)) * (0.85 + 0.2 * np.cos(a + 2.3)) * (0.75 + 0.25 * seg ** 0.3)
bone = np.dstack([225 + bone_n * 25, 212 + bone_n * 22, 180 + bone_n * 18]) * shade[..., None]
cracks = (np.abs(noise(60, 63) - 0.5) < 0.006).astype(np.float32) * band(0.85, 0.99) * (noise(90, 65) > 0.55) * 0.6
joint = (seg < 0.08).astype(np.float32) * band(0.845, 0.99)
skull = np.zeros((S, S), np.float32); holes = np.zeros((S, S), np.float32)
for i in range(8):
    ang = np.pi / 8 + i * np.pi / 4
    sx, sy = at(0.915, ang)
    u = (-(x - sx) * np.sin(ang) + (y - sy) * np.cos(ang)) / (S / 2) / 1.3
    v = ((x - sx) * np.cos(ang) + (y - sy) * np.sin(ang)) / (S / 2) / 1.3
    head = np.hypot(u, (v - 0.006) * 1.1) < 0.036
    jaw = (np.abs(u) < 0.02) & (v > -0.04) & (v < -0.01)
    skull = np.maximum(skull, (head | jaw).astype(np.float32))
    eyes = (np.hypot(u - 0.014, v - 0.002) < 0.0095) | (np.hypot(u + 0.014, v - 0.002) < 0.0095)
    nose = (np.abs(u) < 0.004) & (v < -0.008) & (v > -0.018)
    teeth = (np.abs(np.sin(u * 300)) < 0.35) & (v < -0.028) & (v > -0.04) & (np.abs(u) < 0.02)
    holes = np.maximum(holes, (eyes | nose | teeth).astype(np.float32))
skull_c = metal((235, 228, 205), (255, 250, 235), (150, 140, 115), 0.875, 0.955, 64)
dark = flat((45, 38, 30))
save_ring("ring-bone.png", [(bone * 0.6, band(0.80, 0.845)), (bone, band(0.84, 0.995)), (bone * 0.55, joint),
    (bone * 0.5, cracks), (flat((60, 52, 40)), np.clip(blur(skull * 255, 3) / 255 * 1.5, 0, 1) * band(0.85, 0.99) * 0.6),
    (skull_c, skull), (dark, holes * skull)])

# Verdigris: copper gone green, wave groove, rivets.
cop = metal((180, 100, 60), (250, 190, 140), (80, 40, 20), 0.83, 1.0, 71)
cop = cop * (0.92 + ring_noise(72) * 0.12)[..., None]
pat = np.clip((noise(70, 73) * 0.7 + noise(12, 74) * 0.3 - 0.35) * 2.2, 0, 1)
green = np.dstack([70 + 40 * noise(20, 75), 160 + 40 * noise(20, 76), 135 + 30 * noise(20, 77)]) * (0.7 + 0.3 * np.cos(a + 2.3))[..., None]
copper = cop * (1 - pat[..., None]) + green * pat[..., None]
wave = np.clip(1 - np.abs(r - (0.915 + 0.018 * np.sin(a * 16))) / 0.006, 0, 1) * band(0.86, 0.97)
rivet = metal((150, 190, 170), (220, 240, 225), (40, 80, 70), 0.95, 0.99, 78)
save_ring("ring-verdigris.png", [(green * 0.6, band(0.80, 0.845)), (copper, band(0.84, 0.995)), (copper * 1.2, band(0.84, 0.849, 0.002)),
    (flat((30, 55, 50)), band(0.866, 0.871, 0.002) + band(0.962, 0.967, 0.002)), (flat((25, 45, 40)), wave),
    (flat((30, 50, 45)), dots(16, 0.977, 0.012, 0.004)), (rivet, dots(16, 0.979, 0.0095))])

# Crimson: dark red lacquer, gold rims, black iron studs, thorns along the inner track.
lac = metal((90, 6, 14), (185, 35, 45), (25, 0, 4), 0.83, 1.0, 81)
sheen = np.clip(np.cos(a + 2.3), 0, 1) ** 8 * np.clip(1 - np.abs(r - 0.96) / 0.018, 0, 1)
lac = lac + sheen[..., None] * np.array([120, 70, 70])
gold = metal((200, 150, 60), (255, 225, 150), (110, 70, 20), 0.80, 1.0, 82)
thorn = np.zeros((S, S), np.float32)
for i in range(32):
    ang = i * 2 * np.pi / 32
    tt = np.clip((r - 0.86) / 0.05, 0, 1)
    thorn = np.maximum(thorn, np.clip((0.045 * (1 - tt) - adist(ang + tt * 0.08)) / 0.004, 0, 1) * band(0.86, 0.91))
vine = np.clip(1 - np.abs(r - 0.862) / 0.006, 0, 1)
iron = metal((50, 45, 48), (150, 140, 145), (10, 8, 10), 0.93, 0.975, 83)
save_ring("ring-crimson.png", [(gold, band(0.80, 0.84)), (lac, band(0.84, 0.995)), (gold, band(0.982, 0.995, 0.002)),
    (flat((25, 5, 8)), np.maximum(thorn, vine) * band(0.845, 0.92)),
    (flat((20, 5, 8)), dots(12, 0.952, 0.02, 0.006)), (iron, dots(12, 0.954, 0.017))])

BG_R = 0.87
def save_bg(name, rgb):
    rgb = np.nan_to_num(rgb) * (1 - 0.35 * np.clip((r - 0.6) / (BG_R - 0.6), 0, 1) ** 2)[..., None]
    al = np.clip((BG_R - r) / 0.004, 0, 1) * 255
    Image.fromarray(np.dstack([np.clip(rgb, 0, 255), al]).astype(np.uint8), "RGBA").save(os.path.join(OUT, name))

# Arcane void: violet spiral around a bright core, motes.
sw = a + r * 6 + noise(150, 91) * 2
arms = (np.sin(sw * 3) * 0.5 + 0.5) ** 3 * np.clip(1 - r, 0, 1)
neb = noise(120, 92) * 0.6 + noise(40, 93) * 0.4
core = np.clip(1 - r / 0.35, 0, 1) ** 2
void = np.dstack([18 + 90 * arms * neb + 160 * core, 8 + 40 * arms * neb + 110 * core, 35 + 150 * arms * neb + 200 * core])
mt = np.zeros((S, S), np.float32)
for _ in range(80):
    bx, by = rng.uniform(150, 874, 2)
    mt += np.clip(1 - np.hypot(x - bx, y - by) / rng.uniform(1.5, 3.5), 0, 1) * 255
mt = np.clip(mt, 0, 255); g = blur(mt, 4) * 2 + mt
save_bg("bg-void.png", void + np.dstack([g * 0.85, g * 0.65, g]))

# Crypt fog: grey-green mist in layers, dark at the bottom, pale motes.
f1 = noise(200, 101) * 0.6 + noise(70, 102) * 0.4
f2 = np.clip(noise(140, 103) - 0.4, 0, 1) * 1.6
low = np.clip((y / S - 0.3) * 1.4, 0, 1)
fog = np.dstack([20 + 60 * f1 + 70 * f2, 30 + 85 * f1 + 95 * f2, 26 + 60 * f1 + 70 * f2]) * (1 - 0.45 * low)[..., None]
mt = np.zeros((S, S), np.float32)
for _ in range(40):
    bx, by = rng.uniform(150, 874, 2)
    mt += np.clip(1 - np.hypot(x - bx, y - by) / rng.uniform(1.5, 3), 0, 1) * 255
mt = np.clip(mt, 0, 255); g = blur(mt, 5) * 2 + mt * 0.7
save_bg("bg-crypt.png", fog + np.dstack([g * 0.6, g, g * 0.6]))

# Deep sea: teal to navy, light rays from above, caustics, bubbles.
depth = np.clip(y / S, 0, 1)
sea = np.dstack([10 + 30 * (1 - depth), 50 + 90 * (1 - depth), 80 + 90 * (1 - depth)])
ra = np.arctan2(x - cx, y + 300)
rays = (np.sin(ra * 40 + noise(200, 111) * 4) * 0.5 + 0.5) ** 4 * (1 - depth) ** 1.5
cau = np.clip(1 - np.abs(noise(50, 112) - noise(50, 113)) * 8, 0, 1) ** 3 * (1 - depth * 0.6)
sea = sea + (rays * 70 + cau * 45)[..., None] * np.array([0.6, 1.0, 0.95])
bub = np.zeros((S, S), np.float32)
for _ in range(25):
    bx, by, br = rng.uniform(200, 824), rng.uniform(150, 880), rng.uniform(3, 9)
    d = np.hypot(x - bx, y - by)
    bub += np.clip(1 - np.abs(d - br) / 1.3, 0, 1) * 200 + np.clip(1 - np.hypot(x - bx + br * 0.4, y - by + br * 0.4) / (br * 0.3), 0, 1) * 255
save_bg("bg-sea.png", sea + np.clip(bub, 0, 255)[..., None] * np.array([0.8, 1.0, 1.0]))

# Blood smoke: deep red with darker swirling smoke and a warm centre.
fl = noise(150, 121) * 0.6 + noise(45, 122) * 0.4
sm = np.clip(noise(110, 123) - 0.45, 0, 1) * 1.8
warm = np.clip(1 - r * 0.9, 0, 1) ** 1.3 * (0.6 + fl * 0.6)
blood = np.dstack([30 + 170 * warm, 4 + 20 * warm ** 2, 8 + 25 * warm ** 2]) * (1 - sm * 0.6)[..., None]
streak = (np.sin((a + r * 3) * 5 + fl * 6) * 0.5 + 0.5) ** 6 * warm
save_bg("bg-blood.png", blood + (streak * 60)[..., None] * np.array([1, 0.15, 0.15]))
print("done")
