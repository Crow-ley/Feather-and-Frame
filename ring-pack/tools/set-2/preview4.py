import json, sys
from PIL import Image
names = ["obsidian", "bone", "verdigris", "crimson"]
C = 300
sheet = Image.new("RGBA", (C * 4 + 40, C * 3 + 40), (42, 42, 42, 255))
for i, n in enumerate(names):
    sp = Image.open(f"pack/rings/ff-{n}.webp").convert("RGBA")
    tok = Image.alpha_composite(sp.crop((0, 0, 1024, 1024)), sp.crop((1024, 0, 2048, 1024)))
    mk = Image.open(f"pack/turn-markers/ffm-{n}.webp").convert("RGBA")
    # Ring sheet 1 square at 793/1024 of the frame, marker 1.5 squares (matches fit_shipped)
    both = Image.new("RGBA", (1024, 1024)); both.alpha_composite(tok)
    m2 = mk.resize((int(1024 * 793 / 1024 * 1.5 / 0.793 * 0.641 / 0.641), ) * 2) if False else None
    big = Image.new("RGBA", (1600, 1600)); big.alpha_composite(tok, (288, 288))
    mm = mk.resize((1536, 1536), Image.LANCZOS)
    big.alpha_composite(mm, ((1600 - mm.width) // 2, (1600 - mm.height) // 2))
    x = 20 + i * C
    sheet.alpha_composite(mk.resize((C - 20, C - 20), Image.LANCZOS), (x, 20))
    sheet.alpha_composite(tok.resize((C - 20, C - 20), Image.LANCZOS), (x, 20 + C))
    sheet.alpha_composite(big.crop((150, 150, 1450, 1450)).resize((C - 20, C - 20), Image.LANCZOS), (x, 20 + 2 * C))
    small = sp.crop((1024, 1024, 1280, 1280)); bk = sp.crop((1280, 1024, 1536, 1280))
    # 256 frames: bkg at x 1024, ring at x 1280
    t256 = Image.alpha_composite(sp.crop((1024, 1024, 1280, 1280)), sp.crop((1280, 1024, 1536, 1280)))
    sheet.alpha_composite(t256.resize((96, 96), Image.LANCZOS), (x + C - 116, 20 + C + C - 116))
sheet.save("preview4.png")
