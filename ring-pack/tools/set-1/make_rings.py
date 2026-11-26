import numpy as np, sys, os
from PIL import Image, ImageFilter

S = 1024
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
y, x = np.mgrid[0:S, 0:S].astype(np.float32)
cx = cy = (S - 1) / 2
r = np.hypot(x - cx, y - cy) / (S / 2)          # 0 at centre, 1 at edge
a = np.arctan2(y - cy, x - cx)
rng = np.random.default_rng(7)

def noise(scale, seed):  # scale = cell size in px
    g = np.random.default_rng(seed).random((S // scale + 2, S // scale + 2)).astype(np.float32)
    return np.array(Image.fromarray((g * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC), np.float32) / 255

def ring_noise(seed):  # varies with radius only, for lathe lines that run around the ring
    v = np.random.default_rng(seed).random(4096).astype(np.float32)
    return np.interp(r * 2048, np.arange(4096), v)

def band(inner, outer, soft=0.004):
    return np.clip((r - inner) / soft, 0, 1) * np.clip((outer - r) / soft, 0, 1)

def metal(base, hi, lo, inner, outer, seed):
    t = (r - inner) / (outer - inner)
    bevel = np.clip(np.cos((t - 0.5) * np.pi), 0, 1) ** 0.6
    light = 0.55 + 0.45 * np.cos(a + 2.3)                 # light from top left
    n = noise(64, seed) * 0.18 + noise(6, seed + 1) * 0.06
    k = np.clip(bevel * (0.55 + 0.6 * light) + n - 0.2, 0, 1)[..., None]
    c = np.array(lo) * (1 - k) + np.array(hi) * k
    return c * 0.85 + np.array(base) * 0.15

def save_ring(name, layers):
    rgb = np.zeros((S, S, 3), np.float32); al = np.zeros((S, S), np.float32)
    for col, m in layers:
        rgb = rgb * (1 - m[..., None]) + col * m[..., None]; al = np.maximum(al, m)
    Image.fromarray(np.dstack([np.clip(rgb, 0, 255), al * 255]).astype(np.uint8), "RGBA").save(os.path.join(OUT, name))

def dots(count, radius, size, phase=0.0):
    m = np.zeros((S, S), np.float32)
    for i in range(count):
        ang = phase + i * 2 * np.pi / count
        sx, sy = cx + np.cos(ang) * radius * S / 2, cy + np.sin(ang) * radius * S / 2
        d = np.hypot(x - sx, y - sy) / (S / 2)
        m = np.maximum(m, np.clip((size - d) / 0.004, 0, 1))
    return m

def gems(count, radius, size, color, phase=0.0):
    rgb = np.zeros((S, S, 3), np.float32); m = np.zeros((S, S), np.float32)
    col = np.array(color, np.float32)
    for i in range(count):
        ang = phase + i * 2 * np.pi / count
        sx, sy = cx + np.cos(ang) * radius * S / 2, cy + np.sin(ang) * radius * S / 2
        d = np.hypot(x - sx, y - sy) / (S / 2) / size
        g = np.hypot(x - (sx - size * S * 0.12), y - (sy - size * S * 0.12)) / (S / 2) / size
        inside = np.clip((1 - d) / 0.08, 0, 1)
        c = col * (1.15 - 0.6 * d[..., None] ** 2) + 255 * np.clip(1 - g * 3.2, 0, 1)[..., None] ** 2
        rgb = rgb * (1 - inside[..., None]) + c * inside[..., None]; m = np.maximum(m, inside)
    return np.clip(rgb, 0, 255), m

# Gilded ring: gold band, beaded inner lip, engraved track, studs, four red stones.
gold = metal((200, 150, 60), (255, 230, 150), (105, 65, 18), 0.83, 1.0, 1)
gold = gold * (0.94 + ring_noise(21) * 0.1)[..., None]
lip = metal((60, 40, 20), (150, 110, 60), (30, 20, 10), 0.80, 0.84, 2)
beads = metal((220, 175, 90), (255, 240, 180), (120, 80, 25), 0.815, 0.835, 6)
track = band(0.895, 0.935, 0.003)
etch = (np.abs(np.sin(a * 48)) > 0.82).astype(np.float32) * track
dark = gold * 0.45
stud = metal((230, 190, 100), (255, 248, 210), (140, 95, 30), 0.885, 0.945, 3)
setting = metal((150, 110, 40), (240, 205, 120), (80, 50, 15), 0.875, 0.955, 7)
gem_rgb, gem_m = gems(4, 0.915, 0.032, (175, 20, 35), np.pi / 4)
save_ring("ring-gilded.png", [(lip, band(0.80, 0.845)), (beads, dots(96, 0.825, 0.0085)), (gold, band(0.845, 0.995)),
    (gold * 1.25, band(0.975, 0.982, 0.002)), (dark, band(0.893, 0.897, 0.002) + band(0.933, 0.937, 0.002)), (dark, etch),
    (stud, dots(8, 0.915, 0.026, np.pi / 8)), (setting, dots(4, 0.915, 0.046, np.pi / 4)), (gem_rgb, gem_m)])

# Silver ring: lathe-brushed band, a groove, engraved ticks, rivets with shadows.
silv = metal((170, 175, 185), (248, 250, 255), (65, 70, 85), 0.84, 1.0, 4)
silv = silv * (0.88 + ring_noise(22) * 0.2)[..., None]
groove = np.broadcast_to(np.array((35, 38, 48), np.float32), (S, S, 3))
ticks = (np.abs(np.sin(a * 36)) > 0.93).astype(np.float32) * band(0.86, 0.885, 0.002)
shadow = np.broadcast_to(np.array((60, 64, 78), np.float32), (S, S, 3))
rivet = metal((200, 205, 215), (255, 255, 255), (90, 95, 110), 0.935, 0.985, 5)
save_ring("ring-silver.png", [(silv, band(0.84, 0.995)), (silv * 1.15, band(0.84, 0.848, 0.002)), (groove, band(0.9, 0.92, 0.003)),
    (groove, ticks), (shadow, dots(16, 0.954, 0.019, 0.006)), (rivet, dots(16, 0.958, 0.016))])

# Oak ring: curved grain, two knots, four iron straps with bolts.
warp = noise(220, 5) * 0.6 + noise(70, 6) * 0.25
knot = np.zeros((S, S), np.float32)
for ang in (0.9, 3.9):
    kx, ky = cx + np.cos(ang) * 0.92 * S / 2, cy + np.sin(ang) * 0.92 * S / 2
    kd = np.hypot((x - kx) * 1.6, y - ky) / (S / 2)
    knot += np.clip(1 - kd / 0.06, 0, 1) ** 2 * 5
grain = np.sin(r * 180 + warp * 9 + np.sin(a * 3) * 0.6 + knot * 3) * 0.5 + 0.5
grain = grain ** 2 * 0.55 + noise(5, 7) * 0.08 + np.clip(knot / 5, 0, 1) * 0.5
t = np.clip((r - 0.84) / 0.155, 0, 1)
shade = (0.5 + 0.5 * np.sin(t * np.pi)) * (0.8 + 0.25 * np.cos(a + 2.3))
wood = np.dstack([150 - grain * 70, 95 - grain * 50, 48 - grain * 25]) * shade[..., None]
iron = metal((70, 70, 75), (150, 150, 160), (25, 25, 30), 0.83, 1.0, 8)
spots = np.arange(4) * np.pi / 2 + np.pi / 4
strap = np.zeros((S, S), np.float32)
bolts = np.zeros((S, S), np.float32)
for ang in spots:
    da = np.abs(np.angle(np.exp(1j * (a - ang))))
    strap = np.maximum(strap, np.clip((0.07 - da) / 0.006, 0, 1))
    for rr in (0.875, 0.96):
        bx, by = cx + np.cos(ang) * rr * S / 2, cy + np.sin(ang) * rr * S / 2
        bolts = np.maximum(bolts, np.clip((0.013 - np.hypot(x - bx, y - by) / (S / 2)) / 0.003, 0, 1))
strap *= band(0.835, 1.0)
bolt = metal((120, 120, 130), (220, 220, 230), (50, 50, 55), 0.88, 0.96, 9)
save_ring("ring-oak.png", [(wood, band(0.84, 0.995)), (wood * 0.55, band(0.84, 0.85, 0.003)), (iron, strap), (bolt, bolts)])

BG_R = 0.87  # disk edge tucks under every ring's inner edge (0.80 to 0.84)
def save_bg(name, rgb):
    rgb = np.nan_to_num(rgb) * (1 - 0.35 * np.clip((r - 0.6) / (BG_R - 0.6), 0, 1) ** 2)[..., None]
    al = np.clip((BG_R - r) / 0.004, 0, 1) * 255
    Image.fromarray(np.dstack([np.clip(rgb, 0, 255), al]).astype(np.uint8), "RGBA").save(os.path.join(OUT, name))

def blur(m, px):
    return np.array(Image.fromarray(np.clip(m, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(px)), np.float32)

# Night sky: blue with purple and teal clouds, small stars, a few bright ones with a cross glint.
rc = np.clip(1 - r * 0.75, 0, 1)
neb = noise(170, 8) * 0.6 + noise(55, 9) * 0.4
purple = np.clip(noise(260, 15) - 0.45, 0, 1) * 2
teal = np.clip(noise(230, 16) - 0.5, 0, 1) * 2
sky = np.dstack([14 + 40 * neb * rc + 70 * purple * neb, 18 + 30 * neb * rc + 45 * teal * neb, 45 + 90 * neb * rc + 60 * purple * neb])
st = rng.random((S, S))
stars = ((st > 0.9992) * 255).astype(np.float32)
pin = ((st > 0.998) & (st <= 0.9992)).astype(np.float32) * 140
big = np.zeros((S, S), np.float32)
for _ in range(9):
    bx, by = rng.uniform(200, 824, 2)
    dx, dy = np.abs(x - bx), np.abs(y - by)
    big += np.clip(1 - np.hypot(dx, dy) / 6, 0, 1) * 255
    big += (np.clip(1 - dx / 28, 0, 1) * np.clip(1 - dy / 1.6, 0, 1) + np.clip(1 - dy / 28, 0, 1) * np.clip(1 - dx / 1.6, 0, 1)) * 200
save_bg("bg-night.png", sky + (blur(stars, 2.2) * 4 + pin + stars * 0.6 + big + blur(big, 6) * 0.8)[..., None])

# Parchment: blotchy paper, faint fibres, two tea stains, browner toward the rim.
blot = noise(180, 10) * 0.6 + noise(60, 11) * 0.3 + noise(6, 12) * 0.1
fib = np.zeros((S, S), np.float32)
for _ in range(260):
    fx, fy, ang, ln = rng.uniform(0, S), rng.uniform(0, S), rng.uniform(0, np.pi), rng.uniform(8, 30)
    for k in np.linspace(-ln / 2, ln / 2, 24):
        px, py = int(fx + np.cos(ang) * k), int(fy + np.sin(ang) * k)
        if 0 <= px < S and 0 <= py < S:
            fib[py, px] = 255
fib = blur(fib, 0.7) / 255
stain = np.zeros((S, S), np.float32)
for sx, sy, sr in ((360, 300, 90), (690, 640, 120)):
    d = np.hypot(x - sx, y - sy) / sr * (0.85 + noise(40, 17) * 0.3)
    stain += np.clip(1 - np.abs(d - 1) / 0.08, 0, 1) * 0.5 + np.clip(1 - d, 0, 1) * 0.12
parch = np.array([232, 212, 170], np.float32) * (0.82 + blot * 0.22 - fib * 0.12 - stain * 0.25)[..., None]
parch = parch * (1 - 0.3 * np.clip(r, 0, 1.4) ** 3)[..., None] * np.array([1, 0.97, 0.9])
save_bg("bg-parchment.png", parch)

# Ember: glowing core, darker smoke, sparks.
flow = noise(150, 13) * 0.6 + noise(45, 14) * 0.4
heat = np.clip(1 - r * 0.8, 0, 1) ** 1.4 * (0.6 + flow * 0.7)
smoke = np.clip(noise(120, 18) - 0.55, 0, 1) * 1.6
ember = np.dstack([40 + 215 * heat, 12 + 150 * heat ** 2.2, 8 + 60 * heat ** 4]) * (1 - smoke * 0.5)[..., None]
sp = np.zeros((S, S), np.float32)
for _ in range(70):
    bx, by = rng.uniform(150, 874), rng.uniform(120, 900)
    sp += np.clip(1 - np.hypot(x - bx, (y - by) * 0.5) / rng.uniform(2, 5), 0, 1) * 255
sp = np.clip(sp, 0, 255)
glow = blur(sp, 4) * 2.5 + sp
save_bg("bg-ember.png", ember + np.dstack([glow, glow * 0.75, glow * 0.3]))
print("done")
