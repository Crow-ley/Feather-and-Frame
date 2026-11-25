// Builds the Foundry module and the standalone page from src/ into dist/. Run: node build.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync, copyFileSync } from "node:fs";
import { join, relative, dirname } from "node:path";

const root = new URL(".", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const read = (p) => readFileSync(join(root, p));
const b64 = (p) => read(p).toString("base64");

const manifest = JSON.parse(read("module.json"));
const v = manifest.version;
const TEST = process.argv.includes("--test");
const id = TEST ? "feather-and-frame-test" : manifest.id;

// 1. The tool page
const ASSETS = {
  "assets/discord-server.webp": "image/webp", "assets/discord-user.webp": "image/webp", "assets/burnbininn-logo.png": "image/png",
  "assets/fonts/Signika-latin.woff2": "font/woff2", "assets/fonts/CascadiaMono.ttf": "font/ttf",
};
// Font licenses: shipped, not used by the page.
const EXTRA = ["LICENSE", "assets/fonts/OFL-signika.txt", "assets/fonts/OFL-cascadia-mono.txt"];
// The help popup shows the version.
const page = read("src/tool.html").toString();
if (!page.includes("__FF_VERSION__")) throw new Error("src/tool.html has no __FF_VERSION__ for the help popup");
const source = page.split("__FF_VERSION__").join(v);
for (const a of Object.keys(ASSETS)) if (!source.includes(`"${a}"`)) throw new Error(`src/tool.html doesn't use ${a}`);
const wrap = (body) => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
// The standalone page gets its images as base64.
let standalone = source;
for (const [a, type] of Object.entries(ASSETS)) standalone = standalone.split(`"${a}"`).join(`"data:${type};base64,${b64(a)}"`);

// 2. The module folder. Script and style names carry the version, so Foundry never runs a cached copy.
const out = join(root, "dist", id);
rmSync(TEST ? out : join(root, "dist"), { recursive: true, force: true });
for (const d of ["scripts", "styles", "assets/fonts"]) mkdirSync(join(out, d), { recursive: true });

let mainJs = read("src/main.js").toString();
if (TEST) {
  // The test module swaps the id once; every flag, setting, socket and path comes from it.
  const line = `const ID = "${manifest.id}";`;
  if (!mainJs.includes(line)) throw new Error("src/main.js has no ID line to swap for the test build");
  mainJs = mainJs.replace(line, `const ID = "${id}";`);
  // Load Edits also reads 2.4's saved edits, read-only; everything else stays on the test flag.
  const swap = (from, to) => {
    if (!mainJs.includes(from)) throw new Error(`src/main.js has changed: ${from}`);
    mainJs = mainJs.replace(from, to);
  };
  swap("savedEdits: (id) => savedEdits(getActor(id)).length,", "savedEdits: (id) => loadableEdits(getActor(id)).length,");
  swap("for (const e of savedEdits(actor)) {", "for (const e of loadableEdits(actor)) {");
  mainJs += `\nfunction loadableEdits(actor) {\n  const own = savedEdits(actor);\n  const old = actor?.flags?.["${manifest.id}"]?.edits;\n  return own.length || !Array.isArray(old) ? own : old.filter((e) => editPathOk(e?.path));\n}\n`;
}
writeFileSync(join(out, "scripts", `main-${v}.js`), TEST ? mainJs : read("src/main.js"));
writeFileSync(join(out, "styles", `ccs-${v}.css`), read("src/ccs.css"));
writeFileSync(join(out, "tool.html"), wrap(source));
for (const a of [...Object.keys(ASSETS), ...EXTRA]) writeFileSync(join(out, a), read(a));

// The bundled ring pack: ring-pack/'s art goes in pack/, listed in our own flags so main.js loads it like a pack module.
const packSrc = JSON.parse(read("ring-pack/module.json")).flags["feather-and-frame"].pack;
const inPack = (p) => "pack/" + p;
const packFiles = ["TERMS.txt"];
const moved = (list, key) => list.map((x) => { packFiles.push(x[key]); return { ...x, [key]: inPack(x[key]) }; });
const pack = {
  rings: moved(packSrc.rings, "spritesheet"),
  markers: moved(packSrc.markers, "src"),
  parts: { rings: moved(packSrc.parts.rings, "src"), backgrounds: moved(packSrc.parts.backgrounds, "src") },
};
for (const r of packSrc.rings) packFiles.push(r.spritesheet.replace(/\.json$/, ".webp"));
for (const f of packFiles) {
  const data = read(join("ring-pack", f));
  if (f.endsWith(".webp") && !data.includes("burnbininn.live")) throw new Error(`ring-pack/${f} has no credit tags. Run python tools/credit.py in ring-pack`);
  mkdirSync(dirname(join(out, inPack(f))), { recursive: true });
  copyFileSync(join(root, "ring-pack", f), join(out, inPack(f)));
}
const flags = { ...manifest.flags, "feather-and-frame": { ...manifest.flags?.["feather-and-frame"], pack } };

if (TEST) {
  // No manifest or download link, so Foundry never tries to update it.
  const { url, manifest: m, download: d, changelog, bugs, readme, ...rest } = manifest;
  const authors = manifest.authors.map(({ url: u, ...a }) => a);
  const test = { ...rest, id, title: "Feather & Frame 3.0 (test)", authors, flags, esmodules: [`scripts/main-${v}.js`], styles: [`styles/ccs-${v}.css`] };
  writeFileSync(join(out, "module.json"), JSON.stringify(test, null, 2) + "\n");
  console.log(`Built ${test.title} ${v} in dist/${id}/`);
  process.exit(0);
}
// The download link names this version's zip; the manifest link has no version.
const download = manifest.download.replace(/feather-and-frame-[\d.]+\.zip$/, `feather-and-frame-${v}.zip`);
const built = { ...manifest, download, flags, esmodules: [`scripts/main-${v}.js`], styles: [`styles/ccs-${v}.css`] };
const manifestText = JSON.stringify(built, null, 2) + "\n";
writeFileSync(join(out, "module.json"), manifestText);
writeFileSync(join(root, "dist", "module.json"), manifestText);
// The doctype avoids quirks mode; the charset keeps ‹ › readable from disk.
writeFileSync(join(root, "dist", `${id}.html`), wrap(standalone));

// 3. The release zip, files at its root (store only, no compression).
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
// Zip entries need a date: 1 January 2026.
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push({ name: relative(out, p).split("\\").join("/"), data: readFileSync(p) });
  }
};
walk(out);
const parts = [], central = [];
let offset = 0;
for (const f of files) {
  const name = Buffer.from(f.name), crc = crc32(f.data), size = f.data.length;
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(DOS_DATE, 12);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(size, 18); local.writeUInt32LE(size, 22);
  local.writeUInt16LE(name.length, 26);
  parts.push(local, name, f.data);
  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(DOS_DATE, 14);
  cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(size, 20); cen.writeUInt32LE(size, 24);
  cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
  central.push(cen, name);
  offset += 30 + name.length + size;
}
const centralSize = central.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);
writeFileSync(join(root, "dist", `${id}.zip`), Buffer.concat([...parts, ...central, end]));

console.log(`Built ${manifest.title} ${v}`);
for (const f of files) console.log(`  ${f.name}`);
console.log("Release files: dist/module.json and dist/" + id + ".zip");
