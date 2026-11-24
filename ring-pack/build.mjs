// Builds the Ring Pack module and its images zip into dist/. Run: node build.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";

const root = new URL(".", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const manifest = JSON.parse(readFileSync(join(root, "module.json"), "utf8"));
const { id, version: v } = manifest;
const pack = manifest.flags["feather-and-frame"].pack;

// Every listed file must exist, every image must be listed, and every image must carry its credit.
const listed = [
  ...pack.rings.flatMap((r) => [r.spritesheet, r.spritesheet.replace(/\.json$/, ".webp")]),
  ...pack.markers.map((m) => m.src),
  ...pack.parts.rings.map((p) => p.src),
  ...pack.parts.backgrounds.map((p) => p.src),
];
for (const f of listed) if (!existsSync(join(root, f))) throw new Error(`module.json lists ${f}, which isn't there`);
for (const d of ["rings", "markers", "parts/rings", "parts/backgrounds"]) {
  for (const f of readdirSync(join(root, d))) if (!listed.includes(`${d}/${f}`)) throw new Error(`${d}/${f} isn't listed in module.json`);
}
for (const f of listed.filter((f) => f.endsWith(".webp"))) {
  const data = readFileSync(join(root, f));
  if (!data.includes("XMP ") || !data.includes("burnbininn.live")) throw new Error(`${f} has no credit tags. Run python tools/credit.py`);
}

const dist = join(root, "dist"), out = join(dist, id);
rmSync(dist, { recursive: true, force: true });
const copy = (from, to) => { mkdirSync(dirname(to), { recursive: true }); copyFileSync(join(root, from), to); };

// 1. The module folder
const download = manifest.download.replace(/[\d.]+\.zip$/, `${v}.zip`);
const manifestText = JSON.stringify({ ...manifest, download }, null, 2) + "\n";
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "module.json"), manifestText);
writeFileSync(join(dist, "module.json"), manifestText);
for (const f of [...listed, "README.md", "TERMS.txt"]) copy(f, join(out, f));

// 2. The images zip: loose parts and markers, for people who don't want the module
const images = join(dist, "images");
for (const p of pack.parts.rings) copy(p.src, join(images, "rings", `${p.name}.webp`));
for (const p of pack.parts.backgrounds) copy(p.src, join(images, "backgrounds", `${p.name}.webp`));
for (const m of pack.markers) copy(m.src, join(images, "turn-markers", `${m.label} marker.webp`));
copy("README.txt", join(images, "README.txt"));
copy("TERMS.txt", join(images, "TERMS.txt"));

// 3. Zips, files at their root (store only, no compression)
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
function zip(dir, file) {
  const files = [];
  const walk = (d, rel) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p, r); else files.push({ name: r, data: readFileSync(p) });
    }
  };
  walk(dir, "");
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, "utf8"), crc = crc32(f.data), size = f.data.length;
    const local = Buffer.alloc(30);
    // Bit 11: the names are UTF-8.
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(size, 18); local.writeUInt32LE(size, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, f.data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(DOS_DATE, 14);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(size, 20); cen.writeUInt32LE(size, 24);
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += 30 + nameBuf.length + size;
  }
  const centralSize = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);
  writeFileSync(join(dist, file), Buffer.concat([...parts, ...central, end]));
  return files.map((f) => f.name);
}
const moduleFiles = zip(out, `${id}-${v}.zip`);
const imageFiles = zip(images, `${id}-images-${v}.zip`);

console.log(`Built ${manifest.title} ${v}: ${moduleFiles.length} files in the module, ${imageFiles.length} in the images zip`);
console.log(`Release files: dist/module.json, dist/${id}-${v}.zip, dist/${id}-images-${v}.zip`);
