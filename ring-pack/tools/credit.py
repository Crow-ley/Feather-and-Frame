# Makes the loose parts from the drawing scripts' PNGs and stamps credit tags into every image.
# Run from ring-pack: python tools/credit.py [folder with ring-*.png and bg-*.png]
# Without a folder it only stamps. Stamping rewrites the WebP chunks, never the pixels, and can run again.
import json, os, struct, sys
from PIL import Image

CREDIT = "burnbininn.live"
URL = "https://burnbininn.live"
NOTE = "Credit: burnbininn.live (https://burnbininn.live). No copyright claimed. See TERMS.txt."
DESC = "Feather & Frame Ring Pack. " + URL

# (part id, ring name, background file, background name)
SETS = [("gilded", "Gilded", "ember", "Ember"), ("silver", "Silver", "night", "Night Sky"), ("oak", "Oak", "parchment", "Parchment"),
        ("obsidian", "Obsidian", "void", "Arcane Void"), ("bone", "Bone", "crypt", "Crypt Fog"),
        ("verdigris", "Verdigris", "sea", "Deep Sea"), ("crimson", "Crimson", "blood", "Blood Smoke")]

def exif_bytes():
    ex = Image.Exif()
    ex[0x013B] = CREDIT  # Artist
    ex[0x8298] = NOTE    # Copyright field, used here as a credit line
    ex[0x010E] = DESC    # ImageDescription
    b = ex.tobytes()
    return b[6:] if b.startswith(b"Exif\x00\x00") else b

def xmp_bytes():
    return f"""<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/">
<dc:creator><rdf:Seq><rdf:li>{CREDIT}</rdf:li></rdf:Seq></dc:creator>
<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">{NOTE}</rdf:li></rdf:Alt></dc:rights>
<dc:description><rdf:Alt><rdf:li xml:lang="x-default">{DESC}</rdf:li></rdf:Alt></dc:description>
<dc:source>{URL}</dc:source>
<xmpRights:WebStatement>{URL}</xmpRights:WebStatement>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="r"?>""".encode("utf-8")

def chunks(data):
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        raise ValueError("not a WebP file")
    out, i = [], 12
    while i + 8 <= len(data):
        tag, size = data[i:i + 4], struct.unpack("<I", data[i + 4:i + 8])[0]
        out.append((tag, data[i + 8:i + 8 + size]))
        i += 8 + size + (size & 1)
    return out

def pack(tag, body):
    return tag + struct.pack("<I", len(body)) + body + (b"\x00" if len(body) & 1 else b"")

def stamp(path):
    data = open(path, "rb").read()
    parts = [(t, b) for t, b in chunks(data) if t not in (b"EXIF", b"XMP ")]
    if parts[0][0] != b"VP8X":
        # A simple WebP: add the extended header the metadata needs.
        with Image.open(path) as im:
            w, h = im.size
        alpha = 0x10 if parts[0][0] == b"VP8L" and (parts[0][1][4] >> 4) & 1 else 0
        parts.insert(0, (b"VP8X", bytes([alpha, 0, 0, 0]) + (w - 1).to_bytes(3, "little") + (h - 1).to_bytes(3, "little")))
    head = bytearray(parts[0][1])
    head[0] |= 0x08 | 0x04  # EXIF and XMP flags
    parts[0] = (b"VP8X", bytes(head))
    body = b"WEBP" + b"".join(pack(t, b) for t, b in parts) + pack(b"EXIF", exif_bytes()) + pack(b"XMP ", xmp_bytes())
    open(path, "wb").write(b"RIFF" + struct.pack("<I", len(body)) + body)

def make_parts(src):
    for pid, _, bg, _ in SETS:
        Image.open(os.path.join(src, f"ring-{pid}.png")).convert("RGBA").save(f"parts/rings/{pid}.webp", "WEBP", quality=92, method=6)
        Image.open(os.path.join(src, f"bg-{bg}.png")).convert("RGBA").save(f"parts/backgrounds/{bg}.webp", "WEBP", quality=90, method=6)

def stamp_sheets():
    for f in sorted(os.listdir("rings")):
        if f.endswith(".json"):
            p = os.path.join("rings", f)
            data = json.load(open(p))
            data["meta"].update({"author": CREDIT, "url": URL})
            json.dump(data, open(p, "w"), indent=1)

if __name__ == "__main__":
    os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
    if len(sys.argv) > 1:
        make_parts(sys.argv[1])
    stamp_sheets()
    n = 0
    for d in ("rings", "markers", "parts/rings", "parts/backgrounds"):
        for f in sorted(os.listdir(d)):
            if f.endswith(".webp"):
                stamp(os.path.join(d, f)); n += 1
    print("stamped", n, "images")
