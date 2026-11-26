/* Feather & Frame (Foundry VTT v13+)
 * Opens the token tool inside Foundry and sends finished tokens straight to an actor. */

const ID = "feather-and-frame";
const TITLE = "Feather & Frame";
const FULL_TITLE = "Feather & Frame: Dynamic Token Studio";

// Settings
Hooks.once("init", () => {
  const reg = (key, data) => game.settings.register(ID, key, { scope: "world", config: true, ...data });
  reg("allowPlayers", { name: "Let players use Feather & Frame", hint: "Players can edit tokens for actors they own, and a GM approves uploads from players who lack upload permission.", type: Boolean, default: false });
  reg("tokenFolder", { name: "Token upload folder", hint: "Folder in your Foundry data where finished tokens are saved, with one subfolder per world.", type: String, default: "tokens/actors" });
  reg("ringFolder", { name: "Ring spritesheet upload folder", hint: "Folder for dynamic rings uploaded from the tool, shared by every world that uses it.", type: String, default: "tokens/ring-spritesheets" });
  reg("markerFolder", { name: "Turn marker upload folder", hint: "Folder for turn markers uploaded from the tool, shared by every world that uses it.", type: String, default: "tokens/turn-markers" });
  reg("bakeRings", { name: "Disable dynamic rings", hint: "Sends every token with its ring baked into the image and turns off Foundry's dynamic ring for it.", type: Boolean, default: false });
  reg("hiResRings", { name: "High res for 3x3 and 4x4 rings", hint: "Adds a sharper version to new rings for tokens 3 squares and bigger, using about four times the graphics memory.", type: Boolean, default: false });
  reg("compressEdits", { name: "Compress saved edits", hint: "Stores images in saved edits as lossless WebP so they take less space.", type: Boolean, default: true });
  // Off by default with Tokenizer active, so both don't claim the click.
  const tokenizer = ["vtta-tokenizer", "tokenizer-2"].some((m) => game.modules.get(m)?.active);
  reg("portraitClick", { name: "Portrait click opens Feather & Frame", hint: "Clicking a portrait on a sheet in edit mode opens Feather & Frame, or Foundry's file picker if you hold Shift.", type: Boolean, default: !tokenizer });
  reg("compendiumActors", { name: "Compendium actors", hint: "Lets GMs make tokens for compendium actors, as long as the compendium is unlocked.", type: Boolean, default: true });
  game.settings.register(ID, "actorButton", { scope: "client", config: true, name: "Actors tab button", hint: "Shows a Feather & Frame button at the top of the Actors tab.", type: Boolean, default: false, onChange: () => ui.actors?.render() });
  game.settings.register(ID, "searchLimit", { scope: "client", config: true, name: "Actor search results", hint: "How many matching actors the search box lists.", type: Number, range: { min: 1, max: 50, step: 1 }, default: 5 });
  reg("stdScale", { name: "Standard: token scale", type: Number, default: 1 });
  reg("stdCorrection", { name: "Standard: ring scale correction", type: Number, default: 1 });
  reg("bigScale", { name: "Oversized: token scale", hint: "Enlarges the ring and the image together.", type: Number, default: 2 });
  reg("bigCorrection", { name: "Oversized: ring scale correction", hint: "Enlarges only the image inside the ring; 2 fills the ring on oversized tokens.", type: Number, default: 2 });
  // dnd5e only.
  if (game.system.id === "dnd5e") game.settings.registerMenu(ID, "sizeLocks", { name: LOCK_TEXT.menuName, label: LOCK_TEXT.menuLabel, hint: LOCK_TEXT.menuHint, icon: "fa-solid fa-lock", type: SizeLockApp, restricted: true });
  game.settings.register(ID, "usePortrait", { scope: "client", config: false, type: Boolean, default: true });
  game.settings.register(ID, "updatePlaced", { scope: "client", config: false, type: Boolean, default: true });
  // This world's copy of the shared ring list.
  game.settings.register(ID, "rings", { scope: "world", config: false, type: Array, default: [] });
  // Set once this world's rings are on the shared list.
  game.settings.register(ID, "ringsShared", { scope: "world", config: false, type: Boolean, default: false });
  // A ring waiting to become the world's ring on the next load.
  game.settings.register(ID, "applyRing", { scope: "world", config: false, type: String, default: "" });
  // This world's copy of the shared turn marker list.
  game.settings.register(ID, "turnMarkers", { scope: "world", config: false, type: Array, default: [] });
  // Shown when a ring pack is active.
  const pack = !!packModules().length;
  reg("packRings", { config: pack, name: "Bundled Dynamic Rings", hint: "Show the included dynamic rings in the ring settings and ring menu after a reload.", type: Boolean, default: true });
  reg("packMarkers", { config: pack, name: "Bundled Turn Markers", hint: "Show the included turn markers in Rings & Markers.", type: Boolean, default: true });
});

// Apply & Reload: Foundry only registers rings while loading, so the id waits in applyRing.
Hooks.once("ready", async () => {
  const id = game.user.isGM && game.settings.get(ID, "applyRing");
  if (!id) return;
  await game.settings.set(ID, "applyRing", "");
  if (!CONFIG.Token.ring.configIDs.includes(id)) return ui.notifications.warn(`${TITLE}: the uploaded ring couldn't be found, so the Active Ring wasn't changed.`);
  await game.settings.set("core", "dynamicTokenRing", id);
  foundry.utils.debouncedReload();
});

// Ring packs: our bundled pack, then active modules listing rings, markers and parts in flags[PACK_KEY].pack.
const MORE_RINGS = "https://burnbininn.live/modules.html";
// The flag key packs use. Fixed, since the test build swaps ID.
const PACK_KEY = "feather-and-frame";
const PACK_ITEM = /^[\w-]{1,64}$/;
const packModules = () => [...game.modules].filter((m) => m.active && m.flags?.[PACK_KEY]?.pack && typeof m.flags[PACK_KEY].pack === "object")
  .sort((a, b) => (b.id === ID) - (a.id === ID));
let packCache = null;
function ringPacks() {
  if (packCache) return packCache;
  const out = { rings: [], markers: [], parts: { rings: [], backs: [] } };
  const list = (a) => (Array.isArray(a) ? a : []);
  // The first pack to list an id keeps it, so the bundled pack wins over the old Ring Pack module.
  const seen = new Set(), first = (kind, id) => !seen.has(kind + "|" + id) && seen.add(kind + "|" + id);
  for (const mod of packModules()) {
    const p = mod.flags[PACK_KEY].pack;
    const path = (s, ext) => (typeof s === "string" && !s.startsWith("/") && pathOk(s, ext) ? `modules/${mod.id}/${s}` : null);
    for (const r of list(p.rings)) {
      const sheet = path(r?.spritesheet, /\.json$/i);
      if (sheet && PACK_ITEM.test(r.id) && r.label && first("ring", r.id)) out.rings.push({ id: String(r.id), label: String(r.label), spritesheet: sheet });
    }
    for (const m of list(p.markers)) {
      const src = path(m?.src, MARKER_PATH);
      if (src && PACK_ITEM.test(m.id) && m.label && first("marker", m.id)) out.markers.push({ id: String(m.id), label: String(m.label), src });
    }
    for (const [from, to] of [["rings", "rings"], ["backgrounds", "backs"]]) for (const x of list(p.parts?.[from])) {
      const src = path(x?.src, /\.(webp|png)$/i);
      // The module id keeps a pack part's id apart from saved ones, which never hold a colon.
      if (src && PACK_ITEM.test(x.id) && x.name && first(to, x.id)) out.parts[to].push({ id: `${mod.id}:${x.id}`, name: String(x.name), src });
    }
  }
  return (packCache = out);
}
// An uploaded ring or marker with the same id replaces a pack's. A hidden ring stays while it's the world's ring.
function packRings() {
  const mine = validRings(game.settings.get(ID, "rings")), world = game.settings.get("core", "dynamicTokenRing"), show = game.settings.get(ID, "packRings");
  return ringPacks().rings.filter((b) => !mine.some((r) => r.id === b.id) && (show || b.id === world));
}
const packMarkers = (list) => (game.settings.get(ID, "packMarkers") ? ringPacks().markers.filter((b) => !list.some((m) => m.id === b.id)) : []);

// Foundry only takes new rings during this hook.
Hooks.once("initializeDynamicTokenRingConfig", (ringConfig) => {
  const RingData = foundry.canvas.placeables.tokens.DynamicRingData;
  for (const r of [...packRings(), ...validRings(game.settings.get(ID, "rings"))]) {
    try { ringConfig.addConfig(r.id, new RingData({ id: r.id, label: r.label, spritesheet: r.spritesheet })); }
    catch (e) { console.warn(`${TITLE} | Couldn't add ring "${r.label}"`, e); }
  }
});

// Helpers
const FP = () => foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
const fileSource = () => (globalThis.ForgeVTT?.usingTheForge ? "forgevtt" : "data");
const cleanFolder = (f) => String(f || "").trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
// A path without its ?v= tag; a path's file name.
const stripV = (p) => String(p ?? "").replace(/\?.*$/, "");
const baseName = (p) => stripV(p).split("/").pop();
// No ".." or leading dots, so a name can't leave its folder.
const safeName = (n) => String(n || "token").replace(/[^\w\-. ()']+/g, "_").replace(/\.{2,}/g, ".").replace(/^[._ ]+|[._ ]+$/g, "") || "token";
// A folder setting plus this world's subfolder.
const worldFolder = (key) => `${cleanFolder(game.settings.get(ID, key))}/${safeName(game.world.id)}`;
// Folders from actor flags must pass this: the actor's owner can write them.
function inTokenFolder(f) {
  const base = cleanFolder(game.settings.get(ID, "tokenFolder")), path = cleanFolder(f);
  if (!base || !path.startsWith(`${base}/`)) return false;
  const rest = path.slice(base.length + 1);
  return /^[\w\-. ()'/]+$/.test(rest) && !rest.split("/").some((p) => !p || p === "." || p === "..");
}

// Folders known to exist this session.
const knownFolders = new Set();
async function ensureFolder(source, folder) {
  const key = `${source}:${folder}`;
  if (knownFolders.has(key)) return;
  const fp = FP();
  // One call when the path exists; otherwise each part is made in turn.
  try { await fp.browse(source, folder); knownFolders.add(key); return; } catch (e) { /* some part is missing */ }
  let path = "";
  for (const part of folder.split("/").filter(Boolean)) {
    path = path ? `${path}/${part}` : part;
    try { await fp.browse(source, path); }
    catch (e) { try { await fp.createDirectory(source, path, {}); } catch (err) { /* already exists */ } }
  }
  knownFolders.add(key);
}
async function upload(file, folder) {
  const source = fileSource(), fp = FP();
  folder = cleanFolder(folder);
  await ensureFolder(source, folder);
  let res;
  try { res = await fp.upload(source, folder, file, {}, { notify: false }); }
  catch (e) { knownFolders.delete(`${source}:${folder}`); throw e; }
  if (res === false || res?.status === "error") { knownFolders.delete(`${source}:${folder}`); throw new Error(res?.message || "the upload was refused"); }
  // ?v= makes clients load the new file after an overwrite.
  return stripV(res?.path ?? `${folder}/${file.name}`) + "?v=" + Date.now().toString(36);
}

const slug = (name, fallback) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || fallback;
// Same name, same id: uploading again replaces the ring.
const ringId = (name) => "ff-" + slug(name, "ring");
async function uploadRing({ name, image, json }) {
  if (!game.user.isGM) throw new Error("only a GM can upload dynamic rings");
  const id = ringId(name), folder = ringFolder();
  const img = await upload(new File([image], `${id}.webp`, { type: "image/webp" }), folder);
  // The sheet names its image relative to itself.
  json.meta.image = img.split("/").pop();
  const sheet = await upload(new File([JSON.stringify(json)], `${id}.json`, { type: "application/json" }), folder);
  const rings = [...((await readSharedRings()) ?? game.settings.get(ID, "rings"))], entry = { id, label: name, spritesheet: sheet };
  const i = rings.findIndex((r) => r?.id === id);
  if (i < 0) rings.push(entry); else rings[i] = entry;
  await writeSharedRings(rings);
}
// Takes a ring off the shared list. Its files stay; modules can't delete files.
async function removeRing(id) {
  if (!game.user.isGM) throw new Error("only a GM can remove dynamic rings");
  await writeSharedRings(((await readSharedRings()) ?? game.settings.get(ID, "rings")).filter((r) => r?.id !== id));
  if (game.settings.get(ID, "applyRing") === id) await game.settings.set(ID, "applyRing", "");
  if (game.settings.get("core", "dynamicTokenRing") === id) await game.settings.set("core", "dynamicTokenRing", "coreSteel");
}
// Every ring in Foundry's list, plus ones uploaded since the page loaded (waiting).
function dynamicRings() {
  const rc = CONFIG.Token.ring, world = game.settings.get("core", "dynamicTokenRing");
  const mine = validRings(game.settings.get(ID, "rings"));
  const own = packRings().map((r) => r.id);
  const list = Object.entries(rc.configLabels).map(([id, label]) => ({ id, label: game.i18n.localize(label), mine: mine.some((r) => r.id === id), pack: own.includes(id), world: id === world }));
  for (const r of mine) if (!rc.configIDs.includes(r.id)) list.push({ id: r.id, label: r.label, mine: true, world: false, waiting: true });
  return list;
}
// Makes a ring the world's ring, now or on the next load.
async function applyRing(id) {
  if (CONFIG.Token.ring.configIDs.includes(id)) await game.settings.set("core", "dynamicTokenRing", id);
  else await game.settings.set(ID, "applyRing", id);
  foundry.utils.debouncedReload();
}

// Shared ring list: rings.json in the ring folder is shared; each world registers from its own copy in "rings".
const ringFolder = () => cleanFolder(game.settings.get(ID, "ringFolder"));
// Anyone who can upload can write rings.json, so paths are checked.
const validRings = (list) => (Array.isArray(list)
  ? list.filter((r) => r?.id && r.label && r.spritesheet).map((r) => ({ id: String(r.id), label: String(r.label), spritesheet: String(r.spritesheet) }))
    .filter((r) => pathOk(stripV(r.spritesheet), /\.json$/i))
  : []);
// A shared list file, or null when it isn't there.
async function readSharedList(folder, name, valid) {
  let files = [];
  try { files = (await FP().browse(fileSource(), folder))?.files ?? []; } catch (e) { return null; }
  const file = files.find((f) => baseName(f) === name);
  if (!file) return null;
  const res = await fetch(`${routeOf(stripV(file))}?v=${Date.now().toString(36)}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return valid(await res.json());
}
// Writes a shared list file and, for a GM, this world's copy.
async function writeSharedList(folder, name, list, setting) {
  await upload(new File([JSON.stringify(list, null, 1)], name, { type: "application/json" }), folder);
  if (game.user.isGM) await game.settings.set(ID, setting, list);
}
const readSharedRings = () => readSharedList(ringFolder(), "rings.json", validRings);
const writeSharedRings = (list) => writeSharedList(ringFolder(), "rings.json", list, "rings");
// On a GM's load the world's rings join the shared list once; after that the shared list wins.
Hooks.once("ready", async () => {
  if (!game.user.isGM) return;
  try {
    const own = validRings(game.settings.get(ID, "rings"));
    let shared = await readSharedRings();
    if (!game.settings.get(ID, "ringsShared")) {
      const merged = [...(shared ?? [])];
      for (const r of own) if (!merged.some((m) => m.id === r.id)) merged.push(r);
      if (shared === null || merged.length !== shared.length) await writeSharedRings(merged);
      await game.settings.set(ID, "ringsShared", true);
      shared = merged;
    }
    // A missing file is written again from this world's copy.
    if (shared === null) return own.length ? writeSharedRings(own) : undefined;
    if (JSON.stringify(shared) === JSON.stringify(own)) return;
    await game.settings.set(ID, "rings", shared);
    ui.notifications.info(`${TITLE}: dynamic rings changed in another world. Reload to see them.`);
  } catch (e) { console.warn(`${TITLE} | shared rings`, e); }
});

// Shared turn markers (like rings, but they need no reload)
const markerFolder = () => cleanFolder(game.settings.get(ID, "markerFolder"));
// Foundry's animation ids.
const MARKER_ANIMS = ["spin", "pulse", "spinPulse"];
// A saved marker: { id, label, src }, plus animation and disposition when saved from the editor.
const markerLooks = (m) => ({ ...(MARKER_ANIMS.includes(m?.animation) && { animation: m.animation }), ...(typeof m?.disposition === "boolean" && { disposition: m.disposition }) });
// Paths are checked, as with rings.json.
const validMarkers = (list) => (Array.isArray(list)
  ? list.filter((m) => m?.id && m.label && m.src).map((m) => ({ id: String(m.id), label: String(m.label), src: String(m.src), ...markerLooks(m) }))
    .filter((m) => pathOk(stripV(m.src), MARKER_PATH))
  : []);
const readSharedMarkers = () => readSharedList(markerFolder(), "turn-markers.json", validMarkers);
const writeSharedMarkers = (list) => writeSharedList(markerFolder(), "turn-markers.json", list, "turnMarkers");
const canUploadMarkers = () => game.user.isGM || (game.user.can("FILES_UPLOAD") && game.user.can("FILES_BROWSE"));
const markerId = (name) => "ffm-" + slug(name, "marker");
const MARKER_TYPES = ["webp", "png", "jpg", "jpeg", "gif", "avif"];
const MARKER_PATH = new RegExp(`\\.(${MARKER_TYPES.join("|")})$`, "i");

// The marker set in Foundry's Combat Tracker settings.
function worldMarker() {
  const tm = CONFIG.Combat.settings?.turnMarker ?? {}, src = tm.src || CONFIG.Combat.fallbackTurnMarker;
  return { label: "World default", src, url: fullUrl(src), ...markerLooks({ animation: tm.animation, disposition: !!tm.disposition }) };
}
// A send only links markers that are the world default or on the saved list.
async function knownMarker(src) {
  const path = stripV(src);
  if (!path) return false;
  if (path === stripV(worldMarker().src)) return true;
  const list = (canUploadMarkers() ? await readSharedMarkers().catch(() => null) : null) ?? validMarkers(game.settings.get(ID, "turnMarkers"));
  // A pack's markers count even while hidden, so tokens that use one keep it.
  return [...ringPacks().markers, ...list].some((m) => stripV(m.src) === path);
}
// The world default and the saved markers, for the tool page.
async function turnMarkers() {
  const shared = canUploadMarkers() ? await readSharedMarkers().catch(() => null) : null;
  const list = shared ?? validMarkers(game.settings.get(ID, "turnMarkers"));
  const pack = packMarkers(list).map((m) => ({ ...m, url: fullUrl(m.src) }));
  return { world: worldMarker(), pack, list: list.map((m) => ({ ...m, url: fullUrl(m.src) })), canUpload: canUploadMarkers(), canRemove: game.user.isGM, size: markerDrawScale() };
}
// How big this world draws turn markers, times the token: Foundry's 1.5, or Better Turn Markers' Scale setting.
function markerDrawScale() {
  const s = game.modules.get("better-turn-markers")?.active ? Number(CONFIG.Combat.settings.turnMarker?.scale) : NaN;
  return s > 0 && s <= 5 ? s : 1.5;
}
async function uploadMarker({ name, image, type, animation, disposition }) {
  if (!canUploadMarkers()) throw new Error("uploading turn markers needs Foundry's Upload New Files and Use File Browser permissions");
  const ext = String(type || "").toLowerCase();
  if (!MARKER_TYPES.includes(ext)) throw new Error(`turn markers can be ${MARKER_TYPES.join(", ")} images`);
  const id = markerId(name), folder = markerFolder();
  const src = await upload(new File([image], `${id}.${ext}`, { type: image.type }), folder);
  const list = [...((await readSharedMarkers()) ?? validMarkers(game.settings.get(ID, "turnMarkers")))];
  const entry = { id, label: String(name), src, ...markerLooks({ animation, disposition }) };
  const i = list.findIndex((m) => m.id === id);
  if (i < 0) list.push(entry); else list[i] = entry;
  await writeSharedMarkers(list);
  return { ...entry, url: fullUrl(src) };
}
// A valid Foundry disposition, or null.
const validDisposition = (v) => (Object.values(CONST.TOKEN_DISPOSITIONS).includes(Number(v)) && v !== null && v !== "" ? Number(v) : null);

// Ring effects: Foundry keeps them as bits in ring.effects. The ENABLED bit follows ring.enabled.
const ringOnBit = () => CONFIG.Token.ring?.ringClass?.effects?.ENABLED ?? 1;
// The effects the world's ring offers, with Foundry's own labels.
function ringEffectList() {
  const bits = CONFIG.Token.ring?.ringClass?.effects ?? {}, labels = CONFIG.Token.ring?.effects ?? {};
  return Object.entries(bits).filter(([key, bit]) => key !== "DISABLED" && key !== "ENABLED" && labels[key] && Number.isInteger(bit) && bit > 0)
    .map(([key, bit]) => ({ key, bit, label: game.i18n.localize(labels[key]) }));
}
const knownEffectBits = () => ringEffectList().reduce((m, e) => m | e.bit, 0);
// A whole number of known effect bits, returned without the ENABLED bit; null for anything else.
function validEffects(v) {
  if (typeof v !== "number" && typeof v !== "string") return null;
  const n = v === "" ? NaN : Number(v), on = ringOnBit();
  if (!Number.isInteger(n) || n < 0 || n > 0x7fffffff || n & ~(knownEffectBits() | on)) return null;
  return n & ~on;
}
const effectNames = (fx) => ringEffectList().filter((e) => fx & e.bit).map((e) => e.label);
// The color Foundry gives a Combat disposition marker (as Token#getDispositionColor).
function dispositionColor(actor, value = actor?.prototypeToken?.disposition) {
  const colors = CONFIG.Canvas.dispositionColors, D = CONST.TOKEN_DISPOSITIONS;
  let c = colors.INACTIVE;
  switch (value) {
    case D.SECRET: c = colors.SECRET; break;
    case D.HOSTILE: c = colors.HOSTILE; break;
    case D.NEUTRAL: c = colors.NEUTRAL; break;
    case D.FRIENDLY: c = actor?.hasPlayerOwner ? colors.PARTY : colors.FRIENDLY; break;
  }
  return foundry.utils.Color.from(c).css;
}
// Takes a marker off the shared list. Its file stays.
async function removeMarker(id) {
  if (!game.user.isGM) throw new Error("only a GM can remove turn markers");
  await writeSharedMarkers(((await readSharedMarkers()) ?? validMarkers(game.settings.get(ID, "turnMarkers"))).filter((m) => m.id !== id));
}
// On a GM's load, this world's copy follows the shared list.
Hooks.once("ready", async () => {
  if (!game.user.isGM) return;
  try {
    const own = validMarkers(game.settings.get(ID, "turnMarkers")), shared = await readSharedMarkers();
    if (shared === null) return own.length ? writeSharedMarkers(own) : undefined;
    if (JSON.stringify(shared) !== JSON.stringify(own)) await game.settings.set(ID, "turnMarkers", shared);
  } catch (e) { console.warn(`${TITLE} | shared turn markers`, e); }
});

// Dynamic ring: drawn from the world ring's spritesheet the way Foundry's shader colours it.
const routeOf = (p) => (/^(https?:|data:|blob:)/.test(p) ? p : foundry.utils.getRoute(p));
// The tool page's <base> is this module's folder, so it gets full addresses.
const fullUrl = (p) => new URL(routeOf(p), window.location.href).href;

// The world ring's spritesheet.
function ringSheetPath() {
  const rc = CONFIG.Token.ring;
  let path = null;
  try { path = rc.getConfig(game.settings.get("core", "dynamicTokenRing"))?.spritesheet; } catch (e) { /* no ring set */ }
  return path || rc?.spritesheet || null;
}

// img.decode() can hang while the page isn't drawn.
const imageLoaded = (img) => (img.complete && img.naturalWidth ? Promise.resolve() : new Promise((res, rej) => {
  img.addEventListener("load", () => res(), { once: true });
  img.addEventListener("error", () => rej(new Error(`couldn't load ${img.src}`)), { once: true });
}));
// Sheets are kept unless keep is false.
const ringSheets = new Map();
function loadRingSheet(path, keep = true) {
  if (!path) return Promise.resolve(null);
  if (ringSheets.has(path)) return ringSheets.get(path);
  const load = (async () => {
    const res = await fetch(routeOf(path));
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    const json = await res.json();
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = routeOf(path.replace(/[^/]*$/, "") + json.meta.image);
    await imageLoaded(img);
    return { path, img, frames: json.frames, config: json.config ?? {} };
  })();
  if (!keep) return load;
  ringSheets.set(path, load);
  load.catch(() => ringSheets.delete(path));
  return load;
}

// Draws one spritesheet frame into a size x size square.
function drawFrame(ctx, img, f, size) {
  const k = size / f.sourceSize.w;
  const s = f.trimmed ? f.spriteSourceSize : { x: 0, y: 0, w: f.sourceSize.w, h: f.sourceSize.h };
  ctx.save();
  ctx.translate(s.x * k, s.y * k);
  ctx.scale(k, k);
  if (f.rotated) {
    ctx.translate(0, s.h);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(img, f.frame.x, f.frame.y, f.frame.h, f.frame.w, 0, 0, s.h, s.w);
  } else ctx.drawImage(img, f.frame.x, f.frame.y, f.frame.w, f.frame.h, 0, 0, s.w, s.h);
  ctx.restore();
}
function framePixels(img, f, size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const x = c.getContext("2d", { willReadFrequently: true });
  drawFrame(x, img, f, size);
  return x.getImageData(0, 0, size, size);
}

// Token's own colour unless white or unset, then the frame's, then the sheet's. [r, g, b], 0 to 1.
function ringColour(own, frameColour, sheetColour) {
  const C = foundry.utils.Color;
  const c = C.from(own ?? 0xFFFFFF);
  if (c.valid && Number(c) !== 0xFFFFFF) return c.rgb;
  for (const d of [frameColour, sheetColour]) {
    if (d == null || d === "") continue;
    const x = C.from(d);
    if (x.valid) return x.rgb;
  }
  return [1, 1, 1];
}

// Foundry's ring as a PNG data URL for the actor; part: all, ring, back, band or bandBg. Last few kept.
const ringImages = new Map();
const RING_IMAGES_KEPT = 12;
function ringFrame(sheet, grid) {
  const rings = Object.entries(sheet.frames).filter(([n]) => !n.includes("-bkg") && !n.includes("-msk"))
    .sort((a, b) => Math.abs((a[1].gridTarget ?? 1) - grid) - Math.abs((b[1].gridTarget ?? 1) - grid) || b[1].sourceSize.w - a[1].sourceSize.w);
  return rings[0] ?? null;
}
async function ringImage(actor, part = "all", { sheet, size = 1024, ownColors = true } = {}) {
  sheet ??= await loadRingSheet(ringSheetPath());
  if (!sheet) return null;
  // The ring frame for this token's grid size; ties go to the larger.
  const tok = actor?.prototypeToken, picked = ringFrame(sheet, Math.min(Number(tok?.width) || 1, Number(tok?.height) || 1));
  if (!picked) return null;
  const [name, ring] = picked;
  const bkg = sheet.frames[`${name}-bkg`] ?? null, msk = sheet.frames[`${name}-msk`] ?? null;
  const half = size / 2;
  const { img, config } = sheet;
  const colours = (ownColors && actor?.prototypeToken?.ring?.colors) || {};
  const rc = ringColour(colours.ring, ring.ringColor, config.defaultRingColor);
  const bc = ringColour(colours.background, ring.backgroundColor, config.defaultBackgroundColor);
  const key = [sheet.path, name, part, size, rc.join(), bc.join()].join("|");
  const kept = ringImages.get(key);
  if (kept) { ringImages.delete(key); ringImages.set(key, kept); return kept; } // newest last
  const [br, bg, bb] = bc;
  const tinted = br !== 1 || bg !== 1 || bb !== 1;
  const band = msk ? { startRadius: 0, endRadius: 0 } : (ring.colorBand ?? config.defaultColorBand ?? { startRadius: 0.59, endRadius: 0.7225 });
  const band0 = band.startRadius, band1 = band.endRadius;
  const bandOnly = part === "band" || part === "bandBg";
  const [mr, mg, mb] = part === "bandBg" ? bc : rc;

  const out = new ImageData(size, size), o = out.data;
  const R = part !== "back" ? framePixels(img, ring, size).data : null;
  const B = bkg && (part === "all" || part === "back") ? framePixels(img, bkg, size).data : null;
  const M = msk && part !== "back" ? framePixels(img, msk, size).data : null;
  for (let y = 0; y < size; y++) {
    const dy = y + 0.5 - half;
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // Background, overlay-blended with its tint
      let r = 0, g = 0, b = 0, a = 0;
      if (B && B[i + 3]) {
        a = B[i + 3] / 255;
        let cr = B[i] / 255, cg = B[i + 1] / 255, cb = B[i + 2] / 255;
        if (tinted) {
          cr = cr < 0.5 ? 2 * cr * br : 1 - 2 * (1 - cr) * (1 - br);
          cg = cg < 0.5 ? 2 * cg * bg : 1 - 2 * (1 - cg) * (1 - bg);
          cb = cb < 0.5 ? 2 * cb * bb : 1 - 2 * (1 - cb) * (1 - bb);
        }
        r = cr * a; g = cg * a; b = cb * a;
      }
      // Ring: in the colour band, ring colour times the art's red
      const ra = R ? R[i + 3] / 255 : 0;
      if (ra) {
        const dx = x + 0.5 - half, dist = Math.sqrt(dx * dx + dy * dy) / half;
        let cr = R[i] / 255, cg = R[i + 1] / 255, cb = R[i + 2] / 255;
        const inBand = dist >= band0 && dist < band1;
        if (inBand) { const red = cr; cr = mr * red; cg = mg * red; cb = mb * red; }
        if (inBand || !bandOnly) { r = cr * ra + r * (1 - ra); g = cg * ra + g * (1 - ra); b = cb * ra + b * (1 - ra); a = ra + a * (1 - ra); }
      }
      // Mask: ring colour times the mask's red
      if (M && M[i + 3]) {
        const ma = M[i + 3] / 255, k = M[i] / 255;
        r = mr * k * ma + r * (1 - ma); g = mg * k * ma + g * (1 - ma); b = mb * k * ma + b * (1 - ma); a = ma + a * (1 - ma);
      }
      if (a > 0) { o[i] = (r / a) * 255; o[i + 1] = (g / a) * 255; o[i + 2] = (b / a) * 255; o[i + 3] = a * 255; }
    }
  }
  const c = document.createElement("canvas");
  c.width = c.height = size;
  c.getContext("2d").putImageData(out, 0, 0);
  const url = c.toDataURL("image/png");
  ringImages.set(key, url);
  if (ringImages.size > RING_IMAGES_KEPT) ringImages.delete(ringImages.keys().next().value);   // the oldest
  return url;
}

// A ring for the Dynamic Rings menu, as background and ring images, drawn one at a time.
let ringDraws = Promise.resolve();
function ringImageFor(id, actor, size, ownColors = true) {
  const path = CONFIG.Token.ring.getConfig(id)?.spritesheet ?? validRings(game.settings.get(ID, "rings")).find((r) => r.id === id)?.spritesheet;
  if (!path) return Promise.resolve(null);
  size = Math.round(Math.min(1024, Math.max(64, Number(size) || 256)));
  const draw = ringDraws.then(async () => {
    const sheet = await loadRingSheet(path, path === ringSheetPath());
    if (!sheet) return null;
    const opts = { sheet, size, ownColors };
    const f = ringFrame(sheet, Math.min(Number(actor?.prototypeToken?.width) || 1, Number(actor?.prototypeToken?.height) || 1));
    const adj = 1 / ((f?.[1]?.ringThickness ?? 0.1269848) + 0.6666666);
    return { back: await ringImage(actor, "back", opts), ring: await ringImage(actor, "ring", opts), adj };
  });
  ringDraws = draw.catch(() => {});
  return draw;
}

const isVideoPath = (p) => /\.(webm|mp4|m4v|ogv)(\?|$)/i.test(p || "");

// Tool page: tool.html, read once and given a <base> for its image paths.
let toolPage = null;
async function loadToolPage() {
  if (toolPage) return toolPage;
  // getRoute drops the trailing slash.
  const folder = new URL(`${foundry.utils.getRoute(`modules/${ID}`)}/`, window.location.href).href;
  const version = game.modules.get(ID)?.version ?? "";
  const res = await fetch(`${folder}tool.html?v=${encodeURIComponent(version)}`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`tool.html: ${res.status}`);
  const html = await res.text();
  if (!html.includes("<head>")) throw new Error("tool.html has no <head>");
  return (toolPage = html.replace("<head>", `<head>\n<base href="${folder}">`));
}
// Fetched at startup, so the first open doesn't wait on it.
Hooks.once("ready", () => { if (game.user.isGM || game.settings.get(ID, "allowPlayers")) loadToolPage().catch(() => {}); });
// The saved palette's colours, so the window is never black before the tool paints. Match tool.html.
const PALETTE_UI = { graphite: ["#0b0b0c", "#151517", "#35353a"], ember: ["#0f0c0a", "#17130f", "#3a3029"], dusk: ["#110e17", "#1a1522", "#3b3249"] };
function toolColors() {
  try {
    const s = JSON.parse(localStorage.getItem("ccs.settings") || "{}"), hex = (c, d) => (/^#[0-9a-f]{6}$/i.test(c) ? c : d), g = PALETTE_UI.graphite;
    if (s.palette !== "custom") { const [bg, panel, line] = PALETTE_UI[s.palette] ?? g; return { bg, panel, line }; }
    const panel = hex(s.custom?.panel, g[1]);
    return { bg: hex(s.custom?.bg, g[0]), panel, line: `color-mix(in srgb, ${panel} 82%, ${hex(s.custom?.fg, "#ffffff")})` };
  } catch (e) { const [bg, panel, line] = PALETTE_UI.graphite; return { bg, panel, line }; }
}
// A plain outline of the tool over the frame until it paints; the returned function fades it out.
function toolSkeleton(wrap, c) {
  const s = document.createElement("div");
  s.className = "ccs-skel";
  s.style.cssText = `--sk-bg: ${c.bg}; --sk-panel: ${c.panel}; --sk-line: ${c.line}`;
  s.innerHTML = "<i></i><i></i><i></i><i></i><i></i><i></i>";
  wrap.append(s);
  let gone = false;
  const remove = () => {
    if (gone) return;
    gone = true;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return s.remove();
    s.classList.add("out");
    setTimeout(() => s.remove(), 120);
  };
  setTimeout(remove, 3000);
  return remove;
}

// Settings tab: this module's settings, as Foundry's settings window lists them.
function moduleSettings() {
  return [...game.settings.settings.values()]
    .filter((s) => s.namespace === ID && s.config && (s.scope !== "world" || game.user.isGM))
    .map((s) => ({
      key: s.key, name: s.name, hint: s.hint ?? "", world: s.scope === "world",
      type: s.type === Boolean ? "boolean" : s.type === Number ? "number" : "string",
      range: s.range ?? null, folder: /Folder$/.test(s.key), value: game.settings.get(ID, s.key),
    }));
}
async function setModuleSetting(key, value) {
  const s = game.settings.settings.get(`${ID}.${key}`);
  if (!s?.config || s.namespace !== ID || (s.scope === "world" && !game.user.isGM)) throw new Error("that setting can't be changed here");
  let v = s.type === Boolean ? !!value : s.type === Number ? Number(value) : String(value ?? "").trim();
  if (s.type === Number) {
    if (String(value ?? "").trim() === "" || !Number.isFinite(v)) throw new Error("that isn't a number");
    if (s.range) v = Math.min(s.range.max, Math.max(s.range.min, v));
    // The unranged numbers are scales, which must stay above zero.
    else if (v <= 0) throw new Error("it has to be above 0");
  }
  await game.settings.set(ID, key, v);
  return v;
}
// Foundry's folder picker; resolves with the chosen path.
function pickFolder(current) {
  const FP = foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  return new Promise((resolve) => new FP({ type: "folder", current: current || "", callback: (path) => resolve(path) }).render({ force: true }));
}

// Window
const { ApplicationV2 } = foundry.applications.api;

class FeatherFrameApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "ccs-app",
    classes: ["ccs-app"],
    tag: "div",
    window: { title: FULL_TITLE, icon: "fa-solid fa-crow", resizable: true },
    position: { width: Math.min(1500, window.innerWidth - 60), height: Math.min(950, window.innerHeight - 60) },
    actions: { ccsHelp: FeatherFrameApp.#onHelp },
  };

  static #onHelp() { this.tool?.toggleHelp?.(); }

  // Help button in the title bar.
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    const header = frame.querySelector(".window-header");
    if (header && !header.querySelector('[data-action="ccsHelp"]')) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "header-control icon fa-solid fa-circle-question";
      b.dataset.action = "ccsHelp";
      b.dataset.tooltip = "Help";
      b.setAttribute("aria-label", "Help");
      header.insertBefore(b, header.querySelector('[data-action="toggleControls"]') ?? header.querySelector('[data-action="close"]'));
    }
    return frame;
  }

  actor = null;
  #built = false;
  #hosted = null;

  async _renderHTML() {
    // Reuse the frame while open; rebuild after close.
    if (this.#built && this.element?.isConnected && this.element.querySelector(".ccs-wrap")) return null;
    const wrap = document.createElement("div");
    wrap.className = "ccs-wrap";
    // data-fill: opened for an actor, so the tool waits for its edits or art instead of picking from its list.
    const frame = document.createElement("iframe");
    frame.className = "ccs-frame"; frame.dataset.ccs = "frame";
    if (this.fillPending) frame.dataset.fill = "1";
    const colors = toolColors();
    wrap.style.background = frame.style.background = colors.bg;
    wrap.append(frame);
    wrap._ffSkel = toolSkeleton(wrap, colors);
    try { frame.srcdoc = await loadToolPage(); }
    catch (e) {
      console.error(`${TITLE} | tool page`, e);
      wrap._ffSkel();
      ui.notifications.error(`${TITLE}: couldn't load the tool page (${e?.message ?? e}). Try reinstalling the module.`);
    }
    return wrap;
  }

  _replaceHTML(result, content) {
    if (!result) return;
    content.replaceChildren(result);
    this.#built = true;
    this.#hosted = null;
  }

  _onRender() {
    const el = this.element;
    if (this.#hosted === el) return;
    this.#hosted = el;
    // Connect to the tool once it starts; report a frame that never does.
    const started = Date.now();
    const drop = el.querySelector(".ccs-wrap")?._ffSkel, frame = el.querySelector(".ccs-frame");
    // Drop the outline once the tool has revealed itself.
    const whenShown = () => {
      let hidden = false;
      try { hidden = frame.contentDocument.documentElement.classList.contains("await-host"); } catch (e) { /* no access */ }
      if (hidden) requestAnimationFrame(whenShown); else drop?.();
    };
    let done = false;
    const attach = () => {
      if (done || this.element !== el || !el.isConnected) return;
      const tool = this.tool;
      if (tool?.attachHost) { done = true; tool.attachHost(this.#host(), keyOf(this.actor)); return whenShown(); }
      if (Date.now() - started > 8000) return ui.notifications.error(`${TITLE}: the tool didn't start. This server may block it from running inside Foundry windows.`);
      setTimeout(attach, 20);
    };
    frame?.addEventListener("load", attach, { once: true });
    attach();
  }

  // Save the token list before the frame is destroyed.
  async _preClose(options) {
    try { await this.previewStop(); } catch (e) { console.warn(`${TITLE} | preview`, e); }
    try { await this.tool?.flush?.(); } catch (e) { /* ignore */ }
    return super._preClose(options);
  }

  get tool() {
    try { return this.element.querySelector('[data-ccs="frame"]').contentWindow.CCS ?? null; } catch (e) { return null; }
  }

  setActor(actor) {
    this.actor = actor;
    this.tool?.setActor?.(keyOf(actor));
  }

  /* Everything the tool needs from Foundry. */
  #host() {
    const info = (a) => (a ? { id: keyOf(a), name: a.pack ? `${a.name} (${game.packs.get(a.pack)?.title ?? "compendium"})` : a.name, img: fullUrl(a.img || "icons/svg/mystery-man.svg") } : null);
    return {
      actors: () => game.actors.contents.filter((a) => canUse(a)).sort((a, b) => a.name.localeCompare(b.name)).map(info),
      actor: (id) => info(getActor(id)),
      isPack: (id) => !!getActor(id)?.pack,
      fromDrop: async (text) => {
        let data; try { data = JSON.parse(text); } catch (e) { return null; }
        if (data?.type !== "Actor") return null;
        const a = await fromUuid(data.uuid);
        if (!(a instanceof Actor)) return null;
        if (a.pack && !packAllowed()) { ui.notifications.warn(PACK_OFF); return null; }
        return canUse(rememberPackActor(a)) ? info(a) : null;
      },
      prefs: () => ({ usePortrait: game.settings.get(ID, "usePortrait"), updatePlaced: game.settings.get(ID, "updatePlaced"), compressEdits: game.settings.get(ID, "compressEdits") }),
      savedEdits: (id) => savedEdits(getActor(id)).length,
      loadEdits: (id) => loadEdits(getActor(id)),
      wildcard: (id) => wildcardSet(getActor(id)),
      forms: (id) => formsInfo(getActor(id)),
      formEdit: (id, formId) => formEditText(getActor(id), formId),
      needsGM: (wild) => needsApproval(!!wild),
      // Only the tool's own per-user choices.
      savePref: (key, value) => (["usePortrait", "updatePlaced"].includes(key) ? game.settings.set(ID, key, !!value) : null),
      selected: (id) => { this.actor = getActor(id); },
      send: (opts, progress) => this.send(opts, progress),
      previewStart: (id) => this.previewStart(id),
      previewUpdate: (src, opts) => this.previewUpdate(src, opts),
      previewStop: () => this.previewStop(),
      close: () => this.close(),
      // The Settings tab: this module's settings the user may change.
      settings: () => moduleSettings(),
      setSetting: (key, value) => setModuleSetting(key, value),
      pickFolder: game.user.isGM ? (current) => pickFolder(current) : null,
      sizeLocks: game.user.isGM && game.system.id === "dnd5e" ? () => new SizeLockApp().render({ force: true }) : null,
      isGM: game.user.isGM,
      ring: (id) => ringImage(getActor(id)),
      ringOnly: (id) => ringImage(getActor(id), "ring"),
      // Layers the tool needs to show ring effects in its own preview.
      ringFxLayers: async (id) => {
        const a = getActor(id), parts = ["back", "ring", "band", "bandBg"];
        const urls = await Promise.all(parts.map((p) => ringImage(a, p)));
        return urls.every(Boolean) ? Object.fromEntries(parts.map((p, i) => [p, urls[i]])) : null;
      },
      tokenScale: (id, baked) => tokenScale(getActor(id), !baked),
      bakeRings: () => game.settings.get(ID, "bakeRings"),
      searchLimit: () => game.settings.get(ID, "searchLimit"),
      ringId: (name) => ringId(name),
      // Checked against the shared list.
      ringLabel: async (id) => ((await readSharedRings().catch(() => null)) ?? game.settings.get(ID, "rings")).find((r) => r?.id === id)?.label ?? null,
      uploadRing: game.user.isGM ? (opts) => uploadRing(opts) : null,
      hiResRings: () => game.settings.get(ID, "hiResRings"),
      applyRing: game.user.isGM ? (id) => applyRing(id) : null,
      dynamicRings: game.user.isGM ? () => dynamicRings() : null,
      ringImageFor: game.user.isGM ? (id, actorId, size, ownColors) => ringImageFor(id, getActor(actorId), size, ownColors !== false) : null,
      removeRing: (id) => removeRing(id),
      turnMarkers: () => turnMarkers(),
      // A pack's loose rings and backgrounds for Rings & Backgrounds, or where to get one.
      ringPack: () => {
        const { parts } = ringPacks(), url = (p) => ({ ...p, url: fullUrl(p.src) });
        return { active: !!packModules().length, more: MORE_RINGS, rings: parts.rings.map(url), backs: parts.backs.map(url) };
      },
      uploadMarker: (opts) => uploadMarker(opts),
      removeMarker: game.user.isGM ? (id) => removeMarker(id) : null,
      disposition: (id, value) => { const a = getActor(id), v = validDisposition(value); return v === null ? dispositionColor(a) : dispositionColor(a, v); },
      actorDisposition: (id) => getActor(id)?.prototypeToken?.disposition ?? null,
      // The effects on offer and the actor's current ones (known bits only).
      ringEffects: (id) => {
        const a = getActor(id);
        return a ? { list: ringEffectList(), value: (Number(a.prototypeToken?.ring?.effects) || 0) & knownEffectBits() } : null;
      },
    };
  }

  // Preview on Map: local to this client, undone on stop, close, send or scene change.
  #prev = null;

  async previewStart(actorId) {
    await this.previewStop();
    if (!canvas?.ready || !canvas.scene) throw new Error("Open a scene to preview on the map.");
    this.#prev = { actorId, sceneId: canvas.scene.id, c: document.createElement("canvas"), tex: null, cfg: null, done: new Map() };
    return this.#previewTokens().length;
  }

  // The actor's selected token, else the one already previewed, else the first placed.
  #previewTokens() {
    const P = this.#prev;
    if (!P || !canvas?.ready) return [];
    const mine = canvas.tokens.placeables.filter((t) => t.document.actorId === P.actorId && !t.destroyed);
    const picked = mine.filter((t) => t.controlled);
    const t = picked.find((x) => x.id === P.tokenId) ?? picked[0] ?? mine.find((x) => x.id === P.tokenId) ?? mine[0];
    P.tokenId = t?.id ?? null;
    return t ? [t] : [];
  }

  /* Selecting another of the actor's tokens moves the preview to it. */
  previewControl(token, controlled) {
    const P = this.#prev;
    if (!P?.cfg || !controlled || token.document.actorId !== P.actorId || token.id === P.tokenId) return;
    this.#previewApplyAll();
  }

  async #previewApplyAll() {
    const targets = this.#previewTokens();
    await this.#previewRestore(true, new Set(targets.map((t) => t.id)));
    for (const t of targets) await this.#previewApply(t);
  }

  async previewUpdate(src, opts) {
    const P = this.#prev; if (!P) return;
    if (P.sceneId !== canvas.scene?.id) { await this.#previewRestore(); P.sceneId = canvas.scene?.id; }
    if (!src) return this.#previewRestore();
    const resized = P.c.width !== src.width || P.c.height !== src.height;
    if (resized) { P.c.width = src.width; P.c.height = src.height; }
    const x = P.c.getContext("2d"); x.clearRect(0, 0, P.c.width, P.c.height); x.drawImage(src, 0, 0);
    let old = null;
    if (!P.tex || resized || P.tex.baseTexture?.destroyed) { old = P.tex; P.tex = new PIXI.Texture(new PIXI.BaseTexture(P.c)); }
    else P.tex.baseTexture.update();
    P.cfg = { ...tokenConfig(opts.tpl, opts.baked), effects: opts.baked ? null : validEffects(opts.effects) };
    await this.#previewApplyAll();
    // Freed once the token wears the new texture.
    if (old && !old.baseTexture?.destroyed) old.destroy(true);
  }

  async #previewApply(t) {
    const P = this.#prev, doc = t.document, src = doc._source, key = JSON.stringify(P.cfg);
    if (!P.done.has(t.id)) P.done.set(t.id, { key: null, orig: {
      "ring.enabled": src.ring.enabled, "ring.subject.scale": src.ring.subject.scale, "ring.effects": src.ring.effects,
      "texture.scaleX": src.texture.scaleX, "texture.scaleY": src.texture.scaleY } });
    const d = P.done.get(t.id);
    if (d.key !== key) {
      const c = P.cfg;
      doc.updateSource(c.baked
        ? { "ring.enabled": false, "ring.effects": d.orig["ring.effects"], "texture.scaleX": c.scale, "texture.scaleY": c.scale }
        : { "ring.enabled": true, "ring.subject.scale": c.correction, "ring.effects": (c.effects ?? d.orig["ring.effects"]) | ringOnBit(),
            "texture.scaleX": c.scale, "texture.scaleY": c.scale });
      d.key = key;
      await t.draw();
    }
    this.#previewSwap(t);
  }

  #previewSwap(t) {
    const P = this.#prev;
    if (!P?.tex || !P.done.has(t.id) || !t.mesh || t.destroyed || t.mesh.texture === P.tex) return;
    if (P.tex.baseTexture?.destroyed) { P.tex = new PIXI.Texture(new PIXI.BaseTexture(P.c)); }
    t.texture = P.tex; t.mesh.texture = P.tex;
    t.renderFlags.set({ refreshSize: true, refreshMesh: true, refreshShader: true });
  }

  // Foundry redrew the token, so put the preview texture back.
  previewRefresh(t) { if (this.#prev) this.#previewSwap(t); }

  async #previewRestore(redraw = true, keep = null) {
    const P = this.#prev; if (!P) return;
    const entries = [...P.done].filter(([id]) => !keep?.has(id));
    for (const [id] of entries) P.done.delete(id);
    const scene = game.scenes.get(P.sceneId);
    for (const [id, d] of entries) {
      const doc = scene?.tokens.get(id); if (!doc) continue;
      doc.updateSource(d.orig);
      const t = doc.object;
      if (redraw && t && !t.destroyed) await t.draw();
    }
  }

  // Scene teardown: restore the document data only.
  previewTearDown() { if (this.#prev) this.#previewRestore(false); }

  async previewStop() {
    if (!this.#prev) return;
    await this.#previewRestore();
    const tex = this.#prev?.tex;
    this.#prev = null;
    // Tokens wear their own textures again after the restore.
    if (tex && !tex.baseTexture?.destroyed) tex.destroy(true);
  }

  // Send to Actor: rendered here, applied by applyPackage now or after GM approval.
  async send({ actorId, usePortrait, portraitFile, updatePlaced, wildcard = null, portraitFrom = null, marker = false, disposition = null, effects = null, forms = null }, progress = () => {}) {
    const tool = this.tool;
    const inPack = String(actorId ?? "").startsWith("Compendium.");
    const actor = inPack ? await freshPackActor(actorId) : getActor(actorId);
    if (!actor) throw new Error(inPack ? "That compendium actor no longer exists. Drag it in again." : "Pick an actor first.");
    if (actor.pack && !packAllowed()) throw new Error(PACK_OFF);
    if (!canUse(actor)) throw new Error("You can't change this actor.");
    if (actor.pack && game.packs.get(actor.pack)?.locked) throw new Error(`The ${game.packs.get(actor.pack).title} compendium is locked. Unlock it, then send again.`);
    // A forms send can be edits only, with no image.
    if (!tool?.current() && !forms) throw new Error("Load an image first.");
    await this.previewStop();

    const pkg = await buildPackage(actor, tool, { usePortrait, portraitFile, updatePlaced, wildcard, portraitFrom, marker, disposition, effects, forms }, progress);
    // Changes that upload nothing don't need the GM.
    const ask = needsApproval(!!pkg.wildcard) && (pkg.tokens.length || pkg.portrait);
    const message = ask ? await requestApproval(pkg, progress) : await applyPackage(actor, pkg, progress);
    for (const item of pkg.items) tool.markSaved?.(item);
    return message;
  }
}

/* Scale settings a token gets for a template. */
function tokenConfig(tpl, baked) {
  const big = tpl === "big";
  const scale = baked ? (big ? 2 : 1) : (Number(game.settings.get(ID, big ? "bigScale" : "stdScale")) || 1);
  const correction = Number(game.settings.get(ID, big ? "bigCorrection" : "stdCorrection")) || 1;
  return { big, baked, scale, correction };
}

// Share of a grid square the token fills; follows dnd5e Autosize and its lockSize/lockScale flags.
function tokenScale(actor, ring) {
  if (!actor) return 1;
  const proto = actor.prototypeToken;
  let width = Number(proto?.width) || 1, shrink = 1;
  if (game.system?.id === "dnd5e" && actor.system?.isCreature) {
    const sizeData = CONFIG.DND5E?.actorSizes?.[actor.system.traits?.size];
    const sync = game.settings.settings.has("dnd5e.tokenSizeSync") ? game.settings.get("dnd5e", "tokenSizeSync") : null;
    if (sync && !proto?.flags?.dnd5e?.lockSize) width = sizeData?.token ?? 1;
    const small = sizeData?.dynamicTokenScale ?? 1;
    if (!proto?.flags?.dnd5e?.lockScale && (sync ?? ring)) shrink = small;
  }
  return Math.round(Math.min(1, width) * shrink * 100) / 100;
}

// PF2e's Autoscale resets a token's scale on every draw, so it's turned off when the scale isn't 1.
function keepScale(scale, prefix = "") {
  return game.system?.id === "pf2e" && scale !== 1 ? { [`${prefix}flags.pf2e.autoscale`]: false } : {};
}

// Everything a send needs, rendered in the tool.
async function buildPackage(actor, tool, { usePortrait, portraitFile, updatePlaced, wildcard, portraitFrom, marker, disposition, effects, forms }, progress) {
  const it = tool.current();
  let sent = wildcard ? tool.items().filter((i) => wildcard.ids.includes(i.id)) : [it];
  // Forms: each active token goes as one form's image, numbered by its place in sent.
  if (forms) {
    // Faces opened from the Faces tab aren't in the token list.
    const all = tool.allItems?.() ?? tool.items();
    sent = [];
    const list = forms.list.map((e) => {
      const item = e?.item ? all.find((i) => i.id === e.item) : null;
      if (e?.item && !item) throw new Error("A token picked as a variant isn't in the token list any more.");
      if (item) sent.push(item);
      return { ...e, token: item ? sent.length - 1 : null };
    });
    forms = formsChoice({ ...forms, list }, sent.length);
  }
  if (wildcard) {
    if (sent.some((i) => i.tpl !== it.tpl)) throw new Error("A wildcard set can't mix Standard and Oversized tokens.");
    const existing = wildcard.add ? wildcardSet(actor) : null;
    if (!sent.length || (sent.length < 2 && !existing)) throw new Error("A new wildcard set needs at least two tokens.");
  }
  const tokens = [];
  for (const [n, item] of sent.entries()) {
    progress(sent.length > 1 ? `Rendering token ${n + 1} of ${sent.length}...` : "Rendering token...");
    const blob = await tool.encode(item);
    if (blob.type !== "image/webp") throw new Error("This browser can't write WebP files.");
    tokens.push({ id: item.id, name: item.outName, tpl: item.tpl, blob });
  }
  // A set's portrait can come from any of its tokens; a forms send's only from its own.
  const from = forms ? (sent.find((i) => i.id === portraitFrom) ?? sent[0] ?? null)
    : (wildcard && portraitFrom && sent.find((i) => i.id === portraitFrom)) || it;
  // The original is skipped when it's an SVG, like the default actor icons, which can't be a portrait.
  const auto = usePortrait && from ? (from.origFile ?? from.file) : null;
  const pf = portraitFile ?? (/svg/i.test(auto?.type ?? "") ? null : auto);
  // A portrait that is the token's own original is linked from its edit (linkPortrait).
  const link = portraitFile || !from ? null : { id: from.id, field: from.origFile ? "origFile" : "file" };
  // The extension follows the data, since packed edits keep a .png name on WebP data.
  const ext = /^image\/[a-z]+$/.test(pf?.type ?? "") ? `.${pf.type.slice(6).replace("jpeg", "jpg")}` : (pf?.name?.match(/\.[^.]+$/) || [".webp"])[0].toLowerCase();
  // The token's untouched original from a module: the actor's portrait points at that file instead of a copy.
  const portrait = pf ? { name: from?.outName ?? "portrait", ext, blob: pf, link, from: link && moduleArt(from?.fromPath) ? from.fromPath : null } : null;
  progress("Saving edits...");
  const edits = [];
  for (const item of sent) edits.push({ id: item.id, name: item.outName, json: await tool.exportEdit(item.id, portrait?.link?.id === item.id ? portrait.link.field : null) });
  // Not offered to users who need GM approval.
  let turnMarker = null;
  if (marker && !needsApproval(!!wildcard)) { progress("Rendering turn marker..."); turnMarker = await tool.encodeMarker(); }
  const baked = !!tool.baked?.();
  return { actorId: keyOf(actor), tpl: (it ?? sent[0])?.tpl ?? "standard", baked, cut: !!tool.overhang?.(), wildcard: wildcard ? { add: !!wildcard.add } : null,
    updatePlaced: !!updatePlaced, tokens, portrait, edits, items: sent, marker: turnMarker, disposition: validDisposition(disposition),
    effects: baked ? null : validEffects(effects), forms };
}
// Checks the forms part of a send: forms in order, ones to remove, the default. Throws on bad input.
function formsChoice(p, nTokens) {
  if (!p || typeof p !== "object" || !Array.isArray(p.list)) return null;
  if (p.list.length > MAX_FORMS) throw new Error(`An actor can keep ${MAX_FORMS} variants at most.`);
  const ids = new Set(), used = new Set(), list = [];
  for (const e of p.list) {
    const id = String(e?.id ?? ""), token = e?.token ?? null;
    if (!FORM_ID.test(id) || ids.has(id)) throw new Error("A variant in the send has a bad id.");
    if (token !== null && !(Number.isInteger(token) && token >= 0 && token < nTokens && !used.has(token))) throw new Error("A variant in the send has a bad token.");
    ids.add(id);
    if (token !== null) used.add(token);
    list.push({ id, name: formName(e.name), size: validSize(e.size), token });
  }
  if (used.size !== nTokens) throw new Error("Every token in a variants send must be a variant.");
  const remove = Array.isArray(p.remove) ? [...new Set(p.remove.map(String))].filter((id) => FORM_ID.test(id) && !ids.has(id)).slice(0, MAX_FORMS) : [];
  const def = ids.has(String(p.def ?? "")) ? String(p.def) : null;
  return { list, remove, def };
}

// One folder per actor, so each send overwrites the last.
const fileBase = (actor) => safeName(`${actor.name || "actor"}-${actor.pack ? `${actor.pack.replace(/\./g, "-")}-` : ""}${actor.id}`).replace(/\s+/g, "-");
const fileName = (actor) => safeName(actor.name || "actor").replace(/\s+/g, "-");
// Compendium actors get their own folder, apart from imported world copies.
const actorFolder = (actor) => `${worldFolder("tokenFolder")}${actor.pack ? "/compendiums" : ""}/${fileBase(actor)}`;

// A portrait that is a token's untouched original is linked from the edit, not stored twice.
function linkPortrait(e, portrait, portraitPath) {
  const link = portrait?.link;
  if (!link || !portraitPath || link.id !== e.id) return e.json;
  const doc = JSON.parse(e.json), f = doc.item?.[link.field];
  if (!f) return e.json;
  doc.item[link.field] = { name: f.name, type: f.type, link: stripV(portraitPath) };
  return JSON.stringify(doc);
}

// Uploads a package's files and updates the actor and its placed tokens.
async function applyPackage(actor, pkg, progress = () => {}) {
  if (pkg.forms) return applyForms(actor, pkg, progress);
  const { baked, wildcard } = pkg;
  const name = fileName(actor);
  const { big, scale, correction } = tokenConfig(pkg.tpl, baked);
  const folder = actorFolder(actor);
  const n = pkg.tokens.length;
  // A single token or a wildcard set replaces the forms list.
  const dropForms = !!actor.getFlag(ID, "forms");

  // One token, or a wildcard set in its own folder.
  let tokenPath, wildPath = null, setPaths = [], setInfo = null;
  if (!wildcard) {
    progress("Uploading token...");
    const t = pkg.tokens[0];
    tokenPath = await upload(new File([t.blob], `${name}-token.webp`, { type: "image/webp" }), folder);
  } else {
    const existing = wildcard.add ? wildcardSet(actor) : null;
    const setFolder = existing?.folder ?? `${folder}/set-${Date.now().toString(36)}`;
    const stamp = Date.now().toString(36);
    for (const [i, t] of pkg.tokens.entries()) {
      progress(`Uploading token ${i + 1} of ${n}...`);
      setPaths.push(await upload(new File([t.blob], `${safeName(t.name)}-${stamp}-${i + 1}.webp`, { type: "image/webp" }), setFolder));
    }
    // The folder the files landed in (a full URL on the Forge).
    const landed = stripV(setPaths[0]).replace(/\/[^/]*$/, "");
    wildPath = `${landed}/*.webp`;
    setInfo = { folder: setFolder, wild: wildPath, count: (existing?.count ?? 0) + n };
    tokenPath = setPaths[0];
  }

  const update = baked
    ? { "prototypeToken.ring.enabled": false, "prototypeToken.texture.src": wildPath ?? tokenPath, "prototypeToken.texture.scaleX": scale, "prototypeToken.texture.scaleY": scale }
    : { "prototypeToken.ring.enabled": true, "prototypeToken.ring.subject.texture": wildPath ? null : tokenPath, "prototypeToken.ring.subject.scale": correction,
        "prototypeToken.texture.src": wildPath ?? tokenPath, "prototypeToken.texture.scaleX": scale, "prototypeToken.texture.scaleY": scale };
  Object.assign(update, keepScale(scale, "prototypeToken."));
  // A single token turns wildcards off; a set turns them on.
  update["prototypeToken.randomImg"] = !!wildPath;
  update[`flags.${ID}.wildcard`] = setInfo;
  // For the automatic update: world, ring spritesheet and overhang choice. Baked tokens get none.
  update[`flags.${ID}.ring`] = baked ? null : { world: game.world.id, sheet: ringSheetPath(), cut: !!pkg.cut };
  if (dropForms) {
    Object.assign(update, { [`flags.${ID}.forms`]: null, [`flags.${ID}.defaultForm`]: null, [`prototypeToken.flags.${ID}.form`]: null },
      prefixed(sizeUpdate(actor._source.prototypeToken, null), "prototypeToken."));
  }

  const { markerUpdate, dispositionUpdate } = await sharedParts(actor, pkg, update, progress);
  // Ring effects: the chosen ones (else the token's own), with the ENABLED bit matching ring.enabled.
  const fx = validEffects(pkg.effects), on = ringOnBit();
  const effectsOf = (old) => (baked ? (Number(old) || 0) & ~on : (fx ?? (Number(old) || 0)) | on);
  const oldFx = (Number(actor.prototypeToken?.ring?.effects) || 0) & ~on;
  update["prototypeToken.ring.effects"] = effectsOf(actor.prototypeToken?.ring?.effects);
  // src is the plain token image; t is the placed token.
  const tokenUpdate = (src, t) => ({ "ring.effects": effectsOf(t?._source?.ring?.effects), ...(baked
    ? { "ring.enabled": false, "texture.src": src, "texture.scaleX": scale, "texture.scaleY": scale }
    : { "ring.enabled": true, "ring.subject.texture": wildPath ? null : tokenPath, "ring.subject.scale": correction, "texture.src": src, "texture.scaleX": scale, "texture.scaleY": scale }),
    ...keepScale(scale), ...markerUpdate, ...dispositionUpdate, ...(dropForms && { [`flags.${ID}.form`]: null, ...sizeUpdate(t?._source, null) }) });
  let placedSrc = () => tokenPath;

  const portraitPath = await portraitOf(actor, pkg, update, progress);
  // With a single ring token, the portrait is the plain token image.
  if (portraitPath && !baked && !wildPath) { update["prototypeToken.texture.src"] = portraitPath; placedSrc = () => portraitPath; }

  // Saved edits: one JSON file per token, listed on the actor.
  if (pkg.edits) {
    const saved = [];
    const tokenOf = new Map(pkg.tokens.map((t, i) => [t.id, stripV(wildcard ? setPaths[i] : tokenPath)]));
    for (const e of pkg.edits) {
      const id = /^[a-z0-9]+$/i.test(e.id) ? e.id : foundry.utils.randomID();
      const file = wildcard ? `${name}-edit-${id}` : `${name}-edit`;
      const path = await upload(new File([linkModuleArt(linkPortrait(e, pkg.portrait, portraitPath))], `${file}.json`, { type: "application/json" }), folder);
      saved.push({ id, name: e.name, path: stripV(path), token: tokenOf.get(e.id) ?? null });
    }
    // Adding to a set keeps its saved edits.
    const keep = wildcard?.add ? savedEdits(actor).filter((e) => !saved.some((s) => s.id === e.id)) : [];
    update[`flags.${ID}.edits`] = [...keep, ...saved];
  }

  progress(`Updating ${actor.name}...`);
  await actor.update(update);

  // Compendium actors have no placed tokens.
  let placed = 0;
  if (pkg.updatePlaced && !actor.pack) {
    if (wildPath) {
      // Each placed token gets a random image from the whole set.
      const pool = setInfo.count > n ? await listSet(setInfo.folder, setPaths) : setPaths;
      placedSrc = () => pool[Math.floor(Math.random() * pool.length)];
    }
    for (const scene of game.scenes) {
      const ups = scene.tokens.filter((t) => t.actorId === actor.id && t.isOwner).map((t) => ({ _id: t.id, ...tokenUpdate(placedSrc(), t) }));
      if (ups.length) { await scene.updateEmbeddedDocuments("Token", ups); placed += ups.length; }
    }
  }

  ui.notifications.info(`${TITLE}: ${wildPath ? "wildcard set" : "token"} sent to ${actor.name}.`);
  const parts = [(big ? "Oversized" : "Standard") + (baked ? ", ring baked in" : ""), `scale ${scale}`];
  if (!baked) parts.push(`scale correction ${correction}`);
  if (dropForms) parts.push("variants list cleared");
  if (wildPath) parts.push(`${n} token${n > 1 ? "s" : ""} ${wildcard.add && setInfo.count > n ? `added, ${setInfo.count} in the set` : "in the wildcard set"}`);
  if (pkg.edits) parts.push("edits saved");
  if (portraitPath) parts.push("portrait set");
  if (markerUpdate) parts.push("turn marker set");
  if (dispositionUpdate) parts.push("disposition set");
  if (!baked && fx !== null && fx !== oldFx) parts.push("ring effects set");
  if (placed) parts.push(`${placed} placed token${placed > 1 ? "s" : ""} updated`);
  return `Sent to ${actor.name}: ${parts.join(", ")}.`;
}

async function sharedParts(actor, pkg, update, progress) {
  // An edited marker is uploaded; an unedited or video one is linked.
  let markerUpdate = null;
  if (pkg.marker) {
    let src = pkg.marker.src ?? null;
    if (!pkg.marker.blob && !(await knownMarker(src))) throw new Error("that turn marker isn't on the turn marker list any more. Pick it again in Rings & Markers");
    if (pkg.marker.blob) { progress("Uploading turn marker..."); src = await upload(new File([pkg.marker.blob], `${fileName(actor)}-marker.webp`, { type: "image/webp" }), actorFolder(actor)); }
    const animation = MARKER_ANIMS.includes(pkg.marker.animation) ? pkg.marker.animation : "spin";
    markerUpdate = { "turnMarker.mode": CONST.TOKEN_TURN_MARKER_MODES.CUSTOM, "turnMarker.src": src, "turnMarker.animation": animation, "turnMarker.disposition": !!pkg.marker.disposition };
    for (const [k, v] of Object.entries(markerUpdate)) update[`prototypeToken.${k}`] = v;
  }
  // Sent only when it differs from the actor's own.
  const dispositionUpdate = pkg.disposition === null || pkg.disposition === undefined ? null : { disposition: pkg.disposition };
  if (dispositionUpdate) update["prototypeToken.disposition"] = pkg.disposition;
  return { markerUpdate, dispositionUpdate };
}

async function portraitOf(actor, pkg, update, progress) {
  if (!pkg.portrait) return null;
  progress("Uploading the portrait...");
  const p = pkg.portrait;
  if (moduleArt(p.from)) { update.img = p.from; return p.from; }
  // Forms and sets name each linked portrait after its token; a single send reuses one file.
  const tag = !(pkg.forms || pkg.wildcard) ? "" : `-${p.link?.id ? safeName(p.link.id).slice(0, 32) : "alt"}`;
  const path = await upload(new File([p.blob], `${fileName(actor)}-portrait${tag}${p.ext}`, { type: p.blob.type || "image/webp" }), actorFolder(actor));
  update.img = path;
  return path;
}

// The forms list after this send; forms it doesn't name stay at the end.
function formsPlan(actor, choice) {
  const forms = validForms(actor);
  // The first forms send keeps the token the actor already had.
  const original = forms.length ? null : originalForm(actor);
  if (original) forms.push(original);
  const byId = new Map(forms.map((f) => [f.id, f])), list = [];
  for (const e of choice.list) {
    const old = byId.get(e.id) ?? null;
    if (old || e.token !== null) list.push({ id: e.id, old, name: e.name || old?.name || "Variant", size: e.size, token: e.token });
  }
  for (const f of forms) {
    if (!list.some((l) => l.id === f.id) && !choice.remove.includes(f.id)) list.push({ id: f.id, old: f, name: f.name, size: f.size, token: null });
  }
  if (list.length > MAX_FORMS) throw new Error(`An actor can keep ${MAX_FORMS} variants at most.`);
  const gone = forms.filter((f) => !list.some((l) => l.id === f.id));
  const curDef = defaultFormId(actor, forms) ?? original?.id ?? null;
  const def = list.find((l) => l.id === choice.def) ?? list.find((l) => l.id === curDef) ?? list[0] ?? null;
  return { list, gone, original, curDef, def, before: forms };
}
const sizeKey = (s) => (s ? `${s.width}x${s.height}` : "");
const formLookChanged = (l) => !l.old || l.token !== null || sizeKey(l.size) !== sizeKey(l.old.size);

function formsChanges(plan) {
  const q = (list) => list.map((l) => `"${l.name}"`).join(", ");
  const out = [];
  const added = plan.list.filter((l) => !l.old), renewed = plan.list.filter((l) => l.old && l.token !== null);
  if (added.length) out.push(`${q(added)} added`);
  if (renewed.length) out.push(`${q(renewed)} given a new image`);
  for (const l of plan.list) {
    if (l.old && l.name !== l.old.name) out.push(`"${l.old.name}" renamed "${l.name}"`);
    if ((l.old ? sizeKey(l.size) !== sizeKey(l.old.size) : l.size)) out.push(l.size ? `"${l.name}" set to ${l.size.width} × ${l.size.height}` : `"${l.name}" back to the actor's size`);
  }
  const kept = plan.list.filter((l) => l.old).map((l) => l.id);
  if (kept.join() !== plan.before.map((f) => f.id).filter((id) => kept.includes(id)).join()) out.push("variants reordered");
  if (plan.gone.length) out.push(`${q(plan.gone)} removed`);
  if (plan.def && plan.def.id !== plan.curDef) out.push(`"${plan.def.name}" made the default`);
  if (plan.original && plan.list.some((l) => l.id === plan.original.id)) out.push(`the earlier token kept as the variant "${plan.original.name}"`);
  return out;
}

// Uploads new form images and edits, then updates the actor once.
async function applyForms(actor, pkg, progress) {
  const plan = formsPlan(actor, pkg.forms), said = formsChanges(plan);
  const name = fileName(actor), formFolder = `${actorFolder(actor)}/forms`;
  const baked = !!pkg.baked, fx = validEffects(pkg.effects), n = pkg.tokens.length;
  const update = {};
  const portraitPath = await portraitOf(actor, pkg, update, progress);
  const { markerUpdate, dispositionUpdate } = await sharedParts(actor, pkg, update, progress);

  const forms = [];
  let done = 0;
  for (const l of plan.list) {
    let f = l.old;
    if (l.token !== null) {
      const t = pkg.tokens[l.token], e = pkg.edits?.find((x) => x.id === t.id);
      progress(n > 1 ? `Uploading variant ${++done} of ${n}...` : "Uploading variant...");
      const path = await upload(new File([t.blob], `${name}-form-${l.id}.webp`, { type: "image/webp" }), formFolder);
      const edit = e ? stripV(await upload(new File([linkModuleArt(linkPortrait(e, pkg.portrait, portraitPath))], `${name}-form-${l.id}.json`, { type: "application/json" }), formFolder)) : null;
      const tpl = t.tpl === "big" ? "big" : "standard", { scale, correction } = tokenConfig(tpl, baked);
      f = { id: l.id, token: stripV(path), v: vOf(path), edit, tpl, baked, cut: !!pkg.cut, scale, correction, effects: baked ? null : fx };
      if (!formPathOk(f.token, /\.webp$/i)) throw new Error("the token was saved somewhere variants can't use. Check the token upload folder setting");
    }
    forms.push({ ...f, name: l.name, size: l.size });
  }
  const byId = new Map(forms.map((f) => [f.id, f]));
  const def = plan.def ? byId.get(plan.def.id) : null;

  if (def) {
    // The prototype changes only when the default is another form or got a new look.
    if (def.id !== plan.curDef || formLookChanged(plan.def)) Object.assign(update, formUpdate(def, actor._source.prototypeToken, "prototypeToken."), { "prototypeToken.randomImg": false });
    else update[`prototypeToken.flags.${ID}.form`] = def.id;
    Object.assign(update, { [`flags.${ID}.forms`]: forms, [`flags.${ID}.defaultForm`]: def.id, [`flags.${ID}.edits`]: formEdits(forms), [`flags.${ID}.wildcard`]: null });
    // A new ring note would skip the rebuild that older forms still need after a ring change.
    const sheet = ringSheetPath(), stale = needsRecut(actor, sheet) && plan.list.some((l) => l.token === null && !l.old.baked);
    if (n && !stale) update[`flags.${ID}.ring`] = forms.some((f) => !f.baked) ? { world: game.world.id, sheet, cut: !!pkg.cut } : null;
  } else {
    // Every form removed: the actor is back to one token, and keeps its default form's edit.
    const kept = plan.gone.find((f) => f.id === plan.curDef) ?? plan.gone[0];
    Object.assign(update, { [`flags.${ID}.forms`]: null, [`flags.${ID}.defaultForm`]: null, [`flags.${ID}.edits`]: formEdits(kept ? [kept] : []), [`prototypeToken.flags.${ID}.form`]: null },
      prefixed(sizeUpdate(actor._source.prototypeToken, null), "prototypeToken."));
  }

  progress(`Updating ${actor.name}...`);
  await actor.update(update);

  let placed = 0, moved = 0;
  if (!actor.pack) {
    if (pkg.updatePlaced) {
      const changed = new Set(plan.list.filter(formLookChanged).map((l) => l.id));
      for (const scene of game.scenes) {
        const ups = scene.tokens.filter((t) => t.actorId === actor.id && t.isOwner).map((t) => {
          const id = t.getFlag(ID, "form");
          return { _id: t.id, ...(changed.has(id) ? formUpdate(byId.get(id), t._source) : {}), ...markerUpdate, ...dispositionUpdate };
        }).filter((u) => Object.keys(u).length > 1);
        if (ups.length) { await scene.updateEmbeddedDocuments("Token", ups); placed += ups.length; }
      }
    }
    if (plan.gone.length) moved = await rewearPlaced(actor, plan.gone.map((f) => f.id), def);
  }

  ui.notifications.info(`${TITLE}: variants sent to ${actor.name}.`);
  const parts = [...said];
  if (portraitPath) parts.push("portrait set");
  if (markerUpdate) parts.push("turn marker set");
  if (dispositionUpdate) parts.push("disposition set");
  if (placed) parts.push(`${placed} placed token${placed > 1 ? "s" : ""} updated`);
  if (moved && def) parts.push(`${moved} placed token${moved > 1 ? "s" : ""} moved to "${def.name}"`);
  return `Sent to ${actor.name}: ${parts.join(", ") || "nothing changed"}.`;
}

// GM approval: a player who can't upload sends files over the socket; the GM checks a mark on their User.
const SOCKET = `module.${ID}`;
const PART = 200000;                    // characters per socket message
const MAX_TOKENS = 50, MAX_BYTES = 40e6;
const waiting = new Map();              // player: request id -> { resolve, reject }
const arriving = new Map();             // GM: request id -> { from, n, parts }

function needsApproval(wildcard) {
  if (game.user.isGM) return false;
  return !game.user.can("FILES_UPLOAD") || (wildcard && !game.user.can("FILES_BROWSE"));
}

const blobToData = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
const dataToBlob = async (d) => (await fetch(d)).blob();

// An image's real type, from its first bytes.
function imageType(b) {
  const s = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0x89 && s(1, 4) === "PNG") return "png";
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return "jpeg";
  if (s(0, 4) === "RIFF" && s(8, 12) === "WEBP") return "webp";
  if (s(0, 4) === "GIF8") return "gif";
  if (s(4, 8) === "ftyp" && /^avi[fs]$/.test(s(8, 12))) return "avif";
  return null;
}
// A data URL as an image blob, if its bytes are an allowed type and it decodes.
async function checkedImage(data, types, error) {
  const blob = await dataToBlob(data).catch(() => null);
  const type = blob && imageType(new Uint8Array(await blob.slice(0, 12).arrayBuffer()));
  if (!types.includes(type)) throw new Error(error);
  try { (await createImageBitmap(blob)).close?.(); } catch (e) { throw new Error(error); }
  return new Blob([blob], { type: `image/${type}` });
}

// SHA-256 as hex. crypto.subtle is missing on plain http.
const SHA = (() => {
  const K = [], H = [];
  for (let c = 2, k = 0; k < 64; c++) {
    let prime = true;
    for (let d = 2; d * d <= c; d++) if (c % d === 0) { prime = false; break; }
    if (!prime) continue;
    if (k < 8) H[k] = ((c ** (1 / 2)) % 1) * 2 ** 32 | 0;
    K[k++] = ((c ** (1 / 3)) % 1) * 2 ** 32 | 0;
  }
  return { K, H };
})();
function sha256(text) {
  const bytes = new TextEncoder().encode(text), len = bytes.length, n = ((len + 72) >> 6) << 4;
  const m = new Uint32Array(n), W = new Uint32Array(64), s = [...SHA.H], K = SHA.K;
  for (let i = 0; i < len; i++) m[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
  m[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
  m[n - 2] = Math.floor(len / 0x20000000); m[n - 1] = len << 3;
  const rot = (x, r) => (x >>> r) | (x << (32 - r));
  for (let j = 0; j < n; j += 16) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) { W[i] = m[j + i]; continue; }
      const x = W[i - 15], y = W[i - 2];
      W[i] = (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + W[i - 7] + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10)) + W[i - 16];
    }
    let [a, b, c, d, e, f, g, h] = s;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { s[i] = (s[i] + v) | 0; });
  }
  return s.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}
// The same hash, off the main thread where the browser allows it.
async function sha256Async(text) {
  if (!globalThis.crypto?.subtle) return sha256(text);
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function requestApproval(pkg, progress) {
  const gm = game.users.activeGM;
  if (!gm) throw new Error("No GM is online to approve this. Try again when your GM is connected.");
  progress("Packing the token for your GM...");
  const body = {
    actorId: pkg.actorId, tpl: pkg.tpl, baked: pkg.baked, cut: pkg.cut, wildcard: pkg.wildcard, updatePlaced: pkg.updatePlaced, disposition: pkg.disposition, effects: pkg.effects, forms: pkg.forms,
    tokens: await Promise.all(pkg.tokens.map(async (t) => ({ id: t.id, name: t.name, tpl: t.tpl, data: await blobToData(t.blob) }))),
    portrait: pkg.portrait ? { name: pkg.portrait.name, ext: pkg.portrait.ext, link: pkg.portrait.link, from: pkg.portrait.from, data: await blobToData(pkg.portrait.blob) } : null,
    edits: pkg.edits,
  };
  const text = JSON.stringify(body);
  if (text.length > MAX_BYTES * 1.4) throw new Error("These images are too large to send to the GM. Try fewer tokens or a smaller portrait.");
  const reqId = foundry.utils.randomID(), n = Math.ceil(text.length / PART);
  await game.user.setFlag(ID, "request", { id: reqId, hash: await sha256Async(text) });
  const answer = new Promise((resolve, reject) => {
    waiting.set(reqId, { resolve, reject });
    setTimeout(() => {
      if (!waiting.delete(reqId)) return;
      if (game.user.getFlag(ID, "request")?.id === reqId) game.user.unsetFlag(ID, "request").catch(() => {});
      reject(new Error("Your GM didn't answer within 15 minutes."));
    }, 15 * 60 * 1000);
  });
  for (let i = 0; i < n; i++) {
    progress(`Sending to ${gm.name}... ${Math.round(((i + 1) / n) * 100)}%`);
    game.socket.emit(SOCKET, { type: "part", reqId, to: gm.id, from: game.user.id, i, n, part: text.slice(i * PART, (i + 1) * PART) });
  }
  progress(`Waiting for ${gm.name} to approve...`);
  return answer;
}

function onSocket(msg) {
  if (!msg || msg.to !== game.user.id) return;
  if (msg.type === "result") {
    const w = waiting.get(msg.reqId);
    if (!w) return;
    // Trust an answer only once the GM clears the mark; hold it up to 10 s, and 0.5 s after the clear.
    const settle = () => {
      if (waiting.get(msg.reqId) !== w) return;
      waiting.delete(msg.reqId);
      if (msg.ok) w.resolve(String(msg.message)); else w.reject(new Error(String(msg.message)));
    };
    const until = Date.now() + 10000;
    let held = false;
    const check = () => {
      if (game.user.getFlag(ID, "request")?.id !== msg.reqId) return held ? setTimeout(settle, 500) : settle();
      held = true;
      if (Date.now() < until) setTimeout(check, 100);
    };
    check();
    return;
  }
  if (msg.type !== "part" || !game.user.isGM) return;
  let a = arriving.get(msg.reqId);
  if (!a) {
    // Unmarked requests are dropped, so each player has one arriving at most.
    const user = game.users.get(msg.from);
    if (!user || user.isGM || user.getFlag(ID, "request")?.id !== msg.reqId) return;
    if (!Number.isInteger(msg.n) || msg.n < 1 || msg.n * PART > MAX_BYTES * 1.5) return;
    if (!game.settings.get(ID, "allowPlayers")) return answer(msg.reqId, msg.from, false, "The GM hasn't let players use Feather & Frame.");
    for (const [id, other] of arriving) if (other.from === msg.from) arriving.delete(id);
    arriving.set(msg.reqId, (a = { from: msg.from, n: msg.n, parts: new Array(msg.n), got: 0 }));
    setTimeout(() => { if (arriving.get(msg.reqId) === a) arriving.delete(msg.reqId); }, 10 * 60 * 1000);
  }
  if (a.from !== msg.from || !Number.isInteger(msg.i) || msg.i < 0 || msg.i >= a.n || a.parts[msg.i] != null || typeof msg.part !== "string" || msg.part.length > PART) return;
  a.parts[msg.i] = msg.part;
  if (++a.got < a.n) return;
  arriving.delete(msg.reqId);
  // One approval dialog at a time.
  const text = a.parts.join("");
  // One failed request must not stop the queue.
  approvals = approvals.then(() => handleRequest(msg.reqId, a.from, text))
    .catch((e) => console.error(`${TITLE} | approval`, e));
}
let approvals = Promise.resolve();

// Answers a request, clearing the sender's mark first.
async function answer(reqId, userId, ok, message) {
  const user = game.users.get(userId);
  if (user?.getFlag(ID, "request")?.id === reqId) await user.unsetFlag(ID, "request").catch((e) => console.warn(`${TITLE} | approval`, e));
  game.socket.emit(SOCKET, { type: "result", reqId, to: userId, from: game.user.id, ok, message });
}

async function handleRequest(reqId, userId, text) {
  const reply = (ok, message) => answer(reqId, userId, ok, message);
  try {
    const user = game.users.get(userId);
    if (!user) throw new Error("Unknown user.");
    // The sender's mark must name this request and match its hash.
    const mark = user.getFlag(ID, "request");
    if (user.isGM || mark?.id !== reqId || mark.hash !== (await sha256Async(text))) throw new Error("Your GM couldn't confirm this request came from you. Send it again.");
    if (!game.settings.get(ID, "allowPlayers")) throw new Error("The GM hasn't let players use Feather & Frame.");
    let body;
    try { body = JSON.parse(text); } catch (e) { throw new Error("The request arrived damaged. Try again."); }
    const actor = game.actors.get(body?.actorId);
    if (!actor) throw new Error("That actor isn't in this world.");
    if (!actor.testUserPermission(user, "OWNER")) throw new Error(`${user.name} doesn't own ${actor.name}.`);
    // Only expected kinds of data get through.
    const tokens = Array.isArray(body.tokens) ? body.tokens : [];
    if (tokens.length > MAX_TOKENS) throw new Error("The request has too many tokens.");
    const wildcard = body.wildcard ? { add: !!body.wildcard.add } : null;
    // A forms request can carry no tokens, only a portrait with form changes.
    const forms = wildcard ? null : formsChoice(body.forms, tokens.length);
    if (!tokens.length && !forms) throw new Error("The request has no tokens.");
    if (tokens.some((t) => typeof t.data !== "string" || !t.data.startsWith("data:image/webp;base64,"))) throw new Error("A token image isn't a WebP image.");
    const portrait = body.portrait;
    if (portrait && (typeof portrait.data !== "string" || !/^data:image\/(png|jpeg|webp|gif|avif);base64,/.test(portrait.data))) throw new Error("The portrait isn't an image.");
    const edits = Array.isArray(body.edits) ? body.edits.filter((e) => validEdit(e?.json)) : null;
    // A data URL's label proves nothing, so every image is decoded first.
    const tokenBlobs = [];
    for (const t of tokens) tokenBlobs.push(await checkedImage(t.data, ["webp"], "A token image isn't a WebP image."));
    const portraitBlob = portrait ? await checkedImage(portrait.data, IMAGE_TYPES, "The portrait isn't an image.") : null;
    const ext = portraitBlob ? (portraitBlob.type === "image/jpeg" ? ".jpg" : `.${portraitBlob.type.slice(6)}`) : null;
    const size = tokenBlobs.reduce((s, b) => s + b.size, 0) + (portraitBlob?.size ?? 0) + (edits ?? []).reduce((s, e) => s + e.json.length, 0);
    if (size > MAX_BYTES) throw new Error("The files are too large.");
    const tpl = body.tpl === "big" ? "big" : "standard";
    const formsSaid = forms ? formsChanges(formsPlan(actor, forms)) : [];
    const disposition = validDisposition(body.disposition);
    const dispositionName = disposition === null ? null : Object.entries(CONST.TOKEN_DISPOSITIONS).find(([, v]) => v === disposition)?.[0].toLowerCase();
    const effects = body.baked || body.effects === null || body.effects === undefined ? null : validEffects(body.effects);
    if (effects === null && !body.baked && body.effects != null) throw new Error("The request asks for ring effects the Active Ring doesn't offer.");
    const effectsChanged = effects !== null && effects !== ((Number(actor.prototypeToken?.ring?.effects) || 0) & ~ringOnBit());

    // Ask the GM.
    const esc = escapeHtml;
    const pics = tokens.map((t) => `<img src="${esc(t.data)}" alt="" style="width:72px;height:72px;object-fit:contain;border:1px solid #444;border-radius:6px;background:#111">`).join("");
    const changes = [
      forms ? (tokens.length ? `${tokens.length} variant image${tokens.length > 1 ? "s" : ""}` : "changes to the variants")
        : wildcard ? `${tokens.length} tokens as a wildcard set${wildcard.add ? " (added to the existing set)" : ""}` : "a new token",
      portrait ? "a new portrait" : null,
      edits?.length ? "saved edits" : null,
      body.updatePlaced ? (forms ? "tokens on scenes wearing a changed variant" : "tokens already on scenes") : null,
      dispositionName ? `disposition to ${dispositionName}` : null,
      effectsChanged ? `ring effects to ${effectNames(effects).join(" and ") || "none"}` : null,
    ].filter(Boolean);
    const content = `
      <p><strong>${esc(user.name)}</strong> wants to send ${esc(changes[0])} to <strong>${esc(actor.name)}</strong>.</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0;max-height:240px;overflow-y:auto">${pics}</div>
      ${formsSaid.length ? `<p>Variants: ${esc(formsSaid.join(", "))}.</p>` : ""}
      ${portrait ? `<p>Portrait:</p><img src="${esc(portrait.data)}" alt="" style="max-width:120px;max-height:120px;border-radius:6px">` : ""}
      ${changes.length > 1 ? `<p>Also changes: ${esc(changes.slice(1).join(", "))}.</p>` : ""}
      <p>Approving uploads these files to your token folders and updates the actor.</p>`;
    const choice = await foundry.applications.api.DialogV2.wait({
      window: { title: `${TITLE}: Approve Token?`, icon: "fa-solid fa-crow" },
      content,
      buttons: [
        { action: "approve", label: "Approve", icon: "fa-solid fa-check", default: true },
        { action: "decline", label: "Decline", icon: "fa-solid fa-xmark" },
      ],
      rejectClose: false,
    }).catch(() => null);
    if (choice !== "approve") return reply(false, `${game.user.name} declined the token.`);

    const pkg = {
      actorId: actor.id, tpl, baked: !!body.baked, cut: !!body.cut, wildcard, updatePlaced: !!body.updatePlaced, disposition, effects, forms,
      tokens: tokens.map((t, i) => ({ id: String(t.id ?? ""), name: String(t.name ?? "token"), tpl: t.tpl === "big" ? "big" : "standard", blob: tokenBlobs[i] })),
      portrait: portrait ? { name: String(portrait.name ?? "portrait"), ext, blob: portraitBlob, link: portraitLink(portrait.link), from: moduleArt(portrait.from) ? portrait.from : null } : null,
      edits: edits?.length ? edits.map((e) => ({ id: String(e.id ?? ""), name: String(e.name ?? "token"), json: e.json })) : null,
    };
    const message = await applyPackage(actor, pkg);
    reply(true, `${message} Approved by ${game.user.name}.`);
  } catch (e) {
    console.error(`${TITLE} | approval`, e);
    reply(false, e?.message ?? String(e));
  }
}
Hooks.once("ready", () => game.socket?.on(SOCKET, onSocket));

// The actor's wildcard set, if still in use and inside the token folder.
function wildcardSet(actor) {
  const info = actor?.getFlag?.(ID, "wildcard");
  const tok = actor?.prototypeToken;
  if (!info?.folder || !inTokenFolder(info.folder) || !tok?.randomImg || tok.texture?.src !== info.wild) return null;
  return info;
}

// Every image in a set's folder, or the files just uploaded.
async function listSet(setFolder, fallback) {
  try {
    const res = await FP().browse(fileSource(), setFolder, { extensions: [".webp"] });
    return res?.files?.length ? res.files : fallback;
  } catch (e) { return fallback; }
}

// Saved edits listed on an actor. The owner can write that flag, so only paths on this server are read.
function savedEdits(actor) {
  const list = actor?.getFlag?.(ID, "edits");
  return Array.isArray(list) ? list.filter((e) => editPathOk(e?.path)) : [];
}
// A path on this server (or the Forge's store) that can't leave its folder and ends in ext.
function pathOk(path, ext) {
  const p = String(path ?? "");
  if (/^https:/i.test(p)) {
    let u; try { u = new URL(p); } catch (e) { return false; }
    return fileSource() === "forgevtt" && /(^|\.)forge-vtt\.com$/i.test(u.hostname) && ext.test(u.pathname);
  }
  if (!/^[\w\-. ()'%/]+$/.test(p) || !ext.test(p) || p.startsWith("//") || /%2e|%2f|%5c/i.test(p)) return false;
  return !p.replace(/^\//, "").split("/").some((s) => !s || s === "." || s === "..");
}
const editPathOk = (p) => pathOk(p, /\.json$/i);
const IMAGE_TYPES = ["png", "jpeg", "webp", "gif", "avif"];
// The portrait link a player's request may carry.
const portraitLink = (l) => (l && /^[a-z0-9]+$/i.test(String(l.id)) && ["file", "origFile"].includes(l.field) ? { id: String(l.id), field: l.field } : null);
// Fills an edit's portrait link in as a data URL.
async function fillLinks(text) {
  let doc; try { doc = JSON.parse(text); } catch (e) { return text; }
  for (const key of ["file", "origFile"]) {
    const f = doc?.item?.[key];
    if (!f?.link) continue;
    if (!pathOk(f.link, /\.(png|jpe?g|webp|gif|avif)$/i)) throw new Error("bad portrait link");
    const res = await fetch(`${routeOf(f.link)}?v=${Date.now().toString(36)}`, { cache: "no-cache" });
    if (!res.ok) throw new Error(res.status);
    const blob = await checkedImage(await blobToData(await res.blob()), IMAGE_TYPES, "the portrait isn't an image");
    doc.item[key] = { name: f.name, type: blob.type, data: await blobToData(blob) };
  }
  return JSON.stringify(doc);
}
const DATA_URL = /^data:[\w.+-]+\/[\w.+-]+;base64,[A-Za-z0-9+/]*={0,2}$/;
function validEdit(json) {
  if (typeof json !== "string") return false;
  let doc; try { doc = JSON.parse(json); } catch (e) { return false; }
  const it = doc?.item;
  const file = (f) => f && typeof f === "object" && typeof f.data === "string" && DATA_URL.test(f.data);
  if (doc?.format !== "feather-and-frame-edit" || !it || typeof it !== "object" || !file(it.file)) return false;
  if (it.origFile != null && !file(it.origFile)) return false;
  if (it.strokes != null && !Array.isArray(it.strokes)) return false;
  // Layers carry their art as data URLs too.
  if (it.layers != null && !(Array.isArray(it.layers) && it.layers.length <= MAX_LAYERS && it.layers.every((l) => l && typeof l === "object" && file(l.file)))) return false;
  return (it.strokes ?? []).every((s) => s && typeof s === "object" && (!s.clip || (typeof s.clip.png === "string" && DATA_URL.test(s.clip.png))));
}
// One saved edit as { text }, { missing: true } or { damaged: true }.
async function readEditResult(e) {
  try {
    const res = await fetch(`${routeOf(e.path)}?v=${Date.now().toString(36)}`, { cache: "no-cache" });
    if (!res.ok) return { missing: true };
    const text = await fillLinks(await res.text());
    return validEdit(text) ? { text } : { damaged: true };
  } catch (err) { return { missing: true }; }
}
const readEdit = async (e) => (await readEditResult(e)).text ?? null;
async function loadEdits(actor) {
  if (!actor || !canUse(actor)) throw new Error("You can't open this actor's edits.");
  const texts = [];
  let missing = 0;
  for (const e of savedEdits(actor)) {
    const text = await readEdit(e);
    if (text) texts.push(text); else missing++;
  }
  return { texts, missing };
}

// Token forms: owners write these flags, so every value is checked on read.
const MAX_FORMS = 50, MAX_LAYERS = 12;
const FORM_ID = /^[a-z0-9]{1,32}$/i;
const formName = (n) => String(n ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
const inRange = (v, min, max) => {
  const n = (typeof v === "number" || typeof v === "string") && v !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
function validSize(s) {
  const width = inRange(s?.width, 0.1, 50), height = inRange(s?.height, 0.1, 50);
  return width && height ? { width, height } : null;
}
// The ?v= tag of an uploaded path, kept apart so the path itself can be checked.
const vOf = (p) => String(p ?? "").match(/\?v=([a-z0-9]{1,16})$/i)?.[1] ?? "";
const formSrc = (f) => f.token + (f.v ? `?v=${f.v}` : "");
// Form files must be inside the token folder (a full URL on the Forge).
function formPathOk(p, ext) {
  if (!pathOk(p, ext)) return false;
  const dir = p.replace(/\/[^/]*$/, "");
  if (!/^https:/i.test(p)) return inTokenFolder(dir);
  const base = cleanFolder(game.settings.get(ID, "tokenFolder"));
  return !!base && new URL(dir).pathname.includes(`/${base}/`);
}

function validForms(actor) {
  const list = actor?.getFlag?.(ID, "forms");
  if (!Array.isArray(list)) return [];
  const out = [], seen = new Set();
  for (const f of list.slice(0, MAX_FORMS)) {
    const id = String(f?.id ?? ""), token = stripV(f?.token), edit = stripV(f?.edit);
    if (!FORM_ID.test(id) || seen.has(id) || !formPathOk(token, /\.webp$/i)) continue;
    seen.add(id);
    const tpl = f.tpl === "big" ? "big" : "standard", baked = !!f.baked, def = tokenConfig(tpl, baked);
    out.push({ id, name: formName(f.name) || "Variant", token, v: typeof f.v === "string" && /^[a-z0-9]{1,16}$/i.test(f.v) ? f.v : "",
      edit: formPathOk(edit, /\.json$/i) ? edit : null, tpl, baked, cut: !!f.cut,
      scale: inRange(f.scale, 0.1, 10) ?? def.scale, correction: inRange(f.correction, 0.1, 10) ?? def.correction,
      effects: baked ? null : validEffects(f.effects), size: validSize(f.size) });
  }
  return out;
}
const defaultFormId = (actor, forms = validForms(actor)) => { const id = actor?.getFlag?.(ID, "defaultForm"); return forms.some((f) => f.id === id) ? id : null; };
// One saved edit per form, for Load Edits and the automatic update.
const formEdits = (forms) => forms.filter((f) => f.edit).map((f) => ({ id: f.id, name: f.name, path: f.edit, token: f.token }));
// A placed token's forms belong to its world actor, for unlinked tokens too.
const formActor = (doc) => (doc?.actorId ? game.actors.get(doc.actorId) ?? null : null);

// A sized form locks the token size; a sizeless one restores the saved size.
function sizeUpdate(src, size) {
  const saved = src?.flags?.[ID]?.baseSize, size0 = validSize(saved), sys = game.system?.id, u = {};
  const base = size0 && { ...size0, lockSize: saved.lockSize, link: saved.link };
  if (size) {
    if (!base) u[`flags.${ID}.baseSize`] = { width: src?.width ?? 1, height: src?.height ?? 1, lockSize: src?.flags?.dnd5e?.lockSize ?? null, link: src?.flags?.pf2e?.linkToActorSize ?? null };
    Object.assign(u, { width: size.width, height: size.height });
    if (sys === "dnd5e") u["flags.dnd5e.lockSize"] = true;
    if (sys === "pf2e") u["flags.pf2e.linkToActorSize"] = false;
  } else if (base) {
    Object.assign(u, { width: base.width, height: base.height, [`flags.${ID}.baseSize`]: null });
    if (sys === "dnd5e") u["flags.dnd5e.lockSize"] = base.lockSize === true;
    if (sys === "pf2e") u["flags.pf2e.linkToActorSize"] = base.link !== false;
  }
  return u;
}

// Token data for wearing a form; prefix aims it at the prototype.
function formUpdate(form, src, prefix = "") {
  const img = formSrc(form), on = ringOnBit(), old = Number(src?.ring?.effects) || 0;
  const u = form.baked
    ? { "ring.enabled": false, "ring.effects": old & ~on }
    : { "ring.enabled": true, "ring.subject.texture": img, "ring.subject.scale": form.correction, "ring.effects": (form.effects ?? old) | on };
  Object.assign(u, { "texture.src": img, "texture.scaleX": form.scale, "texture.scaleY": form.scale, [`flags.${ID}.form`]: form.id },
    keepScale(form.scale), sizeUpdate(src, form.size));
  return prefixed(u, prefix);
}
const prefixed = (u, prefix) => (prefix ? Object.fromEntries(Object.entries(u).map(([k, v]) => [prefix + k, v])) : u);

// The token an actor had from a single send, as a form, so adding its first form doesn't lose it.
function originalForm(actor) {
  const edits = savedEdits(actor), e = edits[0], tok = actor?.prototypeToken;
  if (edits.length !== 1 || !tok || actor.getFlag(ID, "wildcard") || !formPathOk(e.token, /\.webp$/i) || !formPathOk(e.path, /\.json$/i)) return null;
  const ringOn = !!tok.ring?.enabled, shown = ringOn ? tok.ring?.subject?.texture : tok.texture?.src;
  if (stripV(shown) !== e.token) return null;
  // The id must stay the same between calls, so the tool can refer to it.
  return { id: FORM_ID.test(String(e.id)) ? String(e.id) : sha256(e.path).slice(0, 16), name: formName(actor.name) || "Original", token: e.token, v: vOf(shown), edit: e.path,
    tpl: "standard", baked: !ringOn, cut: !!actor.getFlag(ID, "ring")?.cut,
    scale: inRange(tok.texture?.scaleX, 0.1, 10) ?? 1, correction: inRange(tok.ring?.subject?.scale, 0.1, 10) ?? 1,
    effects: ringOn ? validEffects((Number(tok.ring?.effects) || 0) & ~ringOnBit()) : null, size: null };
}

async function switchForm(doc, id) {
  const form = validForms(formActor(doc)).find((f) => f.id === id);
  if (!form) throw new Error("That variant isn't on this actor any more.");
  if (!doc.isOwner) throw new Error("You don't own this token.");
  await doc.update(formUpdate(form, doc._source));
}

// Puts a form on the prototype token, so every new drag uses it. Placed tokens keep what they wear.
async function setDefaultForm(actor, id) {
  if (!actor?.isOwner) throw new Error("You don't own this actor.");
  const form = validForms(actor).find((f) => f.id === id);
  if (!form) throw new Error("That variant isn't on this actor any more.");
  await actor.update({ ...formUpdate(form, actor._source.prototypeToken, "prototypeToken."), "prototypeToken.randomImg": false, [`flags.${ID}.defaultForm`]: id });
}

// Moves placed tokens on a removed form to the default (or clears the id). Returns the count.
async function rewearPlaced(actor, goneIds, form) {
  const gone = new Set(goneIds);
  let n = 0;
  for (const scene of game.scenes) {
    const ups = scene.tokens.filter((t) => t.actorId === actor.id && gone.has(t.getFlag(ID, "form")) && t.isOwner)
      .map((t) => ({ _id: t.id, ...(form ? formUpdate(form, t._source) : { [`flags.${ID}.form`]: null, ...sizeUpdate(t._source, null) }) }));
    if (ups.length) { await scene.updateEmbeddedDocuments("Token", ups); n += ups.length; }
  }
  return n;
}

// The actor's forms for the tool, or its single-send token as one.
function formsInfo(actor) {
  if (!actor || !canUse(actor)) return null;
  let forms = validForms(actor);
  const original = forms.length ? null : originalForm(actor);
  if (original) forms = [original];
  const def = defaultFormId(actor, forms) ?? forms[0]?.id;
  return { list: forms.map((f) => ({ id: f.id, name: f.name, img: fullUrl(formSrc(f)), isDefault: f.id === def, size: f.size, original: f === original, hasEdit: !!f.edit })),
    canEdit: !!actor.isOwner, wildcard: !!wildcardSet(actor) };
}
// A form's edit text; null if missing, { damaged } if unreadable.
async function formEditText(actor, formId) {
  if (!actor || !canUse(actor)) throw new Error("You can't open this actor's variants.");
  const forms = validForms(actor), list = forms.length ? forms : [originalForm(actor)].filter(Boolean);
  const f = list.find((x) => x.id === formId);
  if (!f?.edit) return null;
  const r = await readEditResult({ path: f.edit });
  return r.damaged ? r : r.text ?? null;
}

// World actors go by id, compendium actors by UUID. Compendium actors the tool has seen are kept here.
const packActors = new Map();
const keyOf = (a) => (a?.pack ? a.uuid : a?.id ?? "");
const getActor = (key) => (key ? game.actors.get(key) ?? packActors.get(key) ?? null : null);
const rememberPackActor = (a) => { if (a?.pack) packActors.set(a.uuid, a); return a; };
// Loaded again before a send, in case it was deleted or re-imported.
async function freshPackActor(key) {
  const a = await fromUuid(key).catch(() => null);
  if (a instanceof Actor && a.pack) return rememberPackActor(a);
  packActors.delete(key);
  return null;
}
Hooks.on("deleteActor", (a) => { if (a.pack) packActors.delete(a.uuid); });
const packAllowed = () => game.user.isGM && game.settings.get(ID, "compendiumActors");
const PACK_OFF = `${TITLE}: compendium actors are turned off. A GM can turn them on in the module settings.`;

// GMs always; players if allowed, for actors they own; compendium actors for GMs when turned on.
function canUse(actor) {
  if (actor?.pack) return packAllowed();
  if (game.user.isGM) return true;
  if (!game.settings.get(ID, "allowPlayers")) return false;
  return actor ? actor.isOwner : true;
}
let app = null;
// token: the placed token it was opened from (token HUD); otherwise the actor's prototype token.
function openApp(actor, token = null, fill = true) {
  if (actor?.pack && !packAllowed()) return ui.notifications.warn(PACK_OFF);
  rememberPackActor(actor);
  if (!canUse(actor)) return ui.notifications.warn(`${TITLE}: the GM hasn't let players use Feather & Frame.`);
  if (!app) app = new FeatherFrameApp();
  if (actor) app.actor = actor;
  app.fillPending = !!(actor && fill);
  app.opening = app.render({ force: true }).then(() => { if (actor) { app.setActor(actor); if (fill) fillFor(app, actor, token ?? actor.prototypeToken); } });
  return app;
}
// Starting art: the ring subject, then the portrait, then the token image (subjectPaths worked out here).
function tokenArt(token, actor) {
  const usable = (p) => !!p && !p.includes("*") && !isVideoPath(p) && !/^icons\/svg\/mystery-man/.test(stripV(p));
  const inferred = (src) => {
    for (const [from, to] of Object.entries(CONFIG.Token.ring?.subjectPaths ?? {})) if (src?.startsWith(from)) return src.replace(from, to);
    return null;
  };
  // In order; the tool tries the next if one fails to load (a mapped subject file may not exist).
  const paths = [...new Set([token?.ring?.subject?.texture, inferred(token?.texture?.src), actor?.img, token?.texture?.src].filter(usable).map(stripV))];
  return paths.map((path) => ({ url: fullUrl(path), path }));
}
// Module art is linked, not copied; its module must stay installed for the edit to reopen.
const moduleArt = (p) => typeof p === "string" && /^(modules|systems)\//.test(p) && pathOk(p, /\.(png|jpe?g|webp|gif|avif)$/i);
function linkModuleArt(json) {
  let doc; try { doc = JSON.parse(json); } catch (e) { return json; }
  const it = doc?.item, field = it?.origFile ? "origFile" : "file", f = it?.[field];
  if (!moduleArt(it?.from) || !f || f.link) return json;
  it[field] = { name: f.name, type: f.type, link: it.from };
  return JSON.stringify(doc);
}
// Opened from an actor: load its saved edits, or put its token's subject (or portrait) in the list.
async function fillFor(app, actor, token) {
  const started = Date.now();
  let tool = app.tool;
  while (!tool?.openedFor) {
    if (app.state === ApplicationV2.RENDER_STATES.CLOSED || Date.now() - started > 8000) return;
    await new Promise((r) => setTimeout(r, 100));
    tool = app.tool;
  }
  try { await tool.openedFor(tokenArt(token, actor), actor.name); }
  catch (e) { console.warn(`${TITLE} | couldn't fill the tool for ${actor.name}`, e); }
}

// Text going into a dialog's HTML (the GM approval dialog).
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Automatic update: the active GM's client rebuilds dynamic tokens in a hidden tool when the ring changes.
const isActiveGM = () => game.user.isGM && (game.users.activeGM ?? game.user) === game.user;

// Whether a token was cut for another ring or world.
function needsRecut(actor, sheet) {
  const note = actor?.getFlag?.(ID, "ring");
  return !!note && typeof note === "object" && (note.world !== game.world.id || note.sheet !== sheet);
}
// Saved edits that name their token image (sends from 2.0.0 on).
const recutEdits = (actor) => savedEdits(actor).filter((e) => pathOk(e.token, /\.webp$/i));
// Why an actor can't be rebuilt, or null.
function recutProblem(actor) {
  const forms = validForms(actor);
  if (forms.length) return forms.some((f) => !f.baked && f.edit) ? null : "no saved edits";
  const edits = recutEdits(actor), tok = actor.prototypeToken, set = actor.getFlag(ID, "wildcard");
  if (!edits.length) return "no saved edits";
  // The owner can change a set's folder, so it must be inside the token folder.
  if (set && actor.getFlag(ID, "ring")?.world === game.world.id && !inTokenFolder(set.folder)) return "set folder outside the token folder";
  if (set ? tok.texture?.src !== set.wild : stripV(tok.ring?.subject?.texture) !== edits[0].token) return "token changed by hand";
  return null;
}

/* The hidden copy of the tool, started in background mode. */
async function backgroundTool() {
  const frame = document.createElement("iframe");
  frame.name = "ff-background";
  frame.style.cssText = "position:fixed;left:-20px;top:-20px;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
  frame.srcdoc = await loadToolPage();
  document.body.append(frame);
  for (let i = 0; i < 150 && !frame.contentWindow?.CCS?.rebuildToken; i++) await new Promise((r) => setTimeout(r, 100));
  const tool = frame.contentWindow?.CCS;
  if (!tool?.rebuildToken) { frame.remove(); throw new Error("the background tool didn't start"); }
  return { tool, close: () => frame.remove() };
}

// Rebuilds one actor's tokens and points the actor and its placed tokens at them.
async function recutActor(actor, tool, sheet) {
  const note = actor.getFlag(ID, "ring"), set = actor.getFlag(ID, "wildcard"), adopt = note.world !== game.world.id;
  const ringSrc = await ringImage(actor, "ring");   // the holes only depend on the ring's own shape
  if (!ringSrc) throw new Error("the Active Ring couldn't be read");
  const forms = validForms(actor);
  const folder = forms.length ? `${actorFolder(actor)}/forms`
    : set ? (adopt ? `${actorFolder(actor)}/set-${Date.now().toString(36)}` : stripV(set.folder)) : actorFolder(actor);
  // Every form with a ring is rebuilt, each with its own overhang choice.
  const jobs = forms.length
    ? forms.filter((f) => !f.baked && f.edit).map((f) => ({ path: f.edit, token: f.token, cut: f.cut, name: baseName(f.token) }))
    : recutEdits(actor).map((e) => ({ path: e.path, token: e.token, cut: note.cut, name: set ? baseName(e.token) : `${fileName(actor)}-token.webp` }));
  const done = new Map();   // old token path -> new token path
  for (const j of jobs) {
    const text = await readEdit(j);
    let blob = text ? await tool.rebuildToken(text, ringSrc, j.cut) : null;
    if (!blob && adopt) blob = await fetch(`${routeOf(j.token)}?v=${Date.now().toString(36)}`).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
    if (!blob) continue;
    done.set(j.token, await upload(new File([blob], j.name, { type: "image/webp" }), folder));
  }
  if (!done.size) throw new Error("its saved edits couldn't be read");

  const tok = actor.prototypeToken, update = {
    [`flags.${ID}.ring`]: { world: game.world.id, sheet, cut: !!note.cut },
    [`flags.${ID}.edits`]: savedEdits(actor).map((e) => (done.has(e.token) ? { ...e, token: stripV(done.get(e.token)) } : e)),
  };
  if (forms.length) {
    const next = forms.map((f) => (done.has(f.token) ? { ...f, token: stripV(done.get(f.token)), v: vOf(done.get(f.token)) } : f));
    update[`flags.${ID}.forms`] = next;
    update[`flags.${ID}.edits`] = formEdits(next);
    // The prototype changes only if it still wears one of the old images.
    const sub = done.get(stripV(tok.ring?.subject?.texture)), src = done.get(stripV(tok.texture?.src));
    if (sub) update["prototypeToken.ring.subject.texture"] = sub;
    if (src) update["prototypeToken.texture.src"] = src;
  } else if (set) {
    const wild = `${stripV([...done.values()][0]).replace(/\/[^/]*$/, "")}/*.webp`;
    update["prototypeToken.texture.src"] = wild;
    update[`flags.${ID}.wildcard`] = { ...set, folder, wild };
  } else {
    const [oldPath, newPath] = [...done][0];
    update["prototypeToken.ring.subject.texture"] = newPath;
    if (stripV(tok.texture?.src) === oldPath) update["prototypeToken.texture.src"] = newPath;
  }
  await actor.update(update);
  // Placed tokens: only the ones still showing one of the old images.
  for (const scene of game.scenes) {
    const ups = [];
    for (const t of scene.tokens) {
      if (t.actorId !== actor.id) continue;
      const u = { _id: t.id }, sub = done.get(stripV(t.ring?.subject?.texture)), src = done.get(stripV(t.texture?.src));
      if (sub) u["ring.subject.texture"] = sub;
      if (src) u["texture.src"] = src;
      if (sub || src) ups.push(u);
    }
    if (ups.length) await scene.updateEmbeddedDocuments("Token", ups);
  }
}

// Rebuilds the actors that need it. Hopeless ones lose their note; failed ones are tried again next load.
let missingRingWarned = false;
async function recutTokens(actors) {
  if (!CONFIG.Token.ring.configIDs.includes(game.settings.get("core", "dynamicTokenRing"))) {
    if (!missingRingWarned) { missingRingWarned = true; ui.notifications.warn(`${TITLE}: the Active Ring isn't available (likely a ring pack that's off), so tokens weren't rebuilt. Turn the pack back on or pick another ring.`); }
    return;
  }
  const sheet = ringSheetPath();
  if (!sheet) return;
  const todo = actors.filter((a) => !a.pack && needsRecut(a, sheet));
  if (!todo.length) return;
  const skipped = [], failed = [], ready = [];
  for (const a of todo) {
    const why = recutProblem(a);
    if (!why) { ready.push(a); continue; }
    skipped.push(`${a.name} (${why})`);
    await a.update({ [`flags.${ID}.ring`]: null }).catch(() => {});
  }
  let updated = 0;
  if (ready.length) {
    ui.notifications.info(`${TITLE}: updating ${ready.length} token${ready.length > 1 ? "s" : ""} for the Active Ring...`);
    let bg = null;
    try {
      bg = await backgroundTool();
      for (const a of ready) {
        try { await recutActor(a, bg.tool, sheet); updated++; }
        catch (e) {
          failed.push(`${a.name} (${e?.message ?? e})`); console.warn(`${TITLE} | token update: ${a.name}`, e);
          // Art too big to open will never rebuild, so its note goes.
          if (e?.tooBig) await a.update({ [`flags.${ID}.ring`]: null }).catch(() => {});
        }
        await new Promise((r) => setTimeout(r, 150));
      }
    } catch (e) { failed.push(`all (${e?.message ?? e})`); console.warn(`${TITLE} | token update`, e); }
    finally { bg?.close(); }
  }
  const not = skipped.length + failed.length;
  if (updated || not) {
    const msg = `${TITLE}: updated ${updated} token${updated === 1 ? "" : "s"} for the Active Ring.` + (not ? ` ${not} couldn't be updated; see the console (F12).` : "");
    if (not) { ui.notifications.warn(msg); console.warn(`${TITLE} | not updated:\n${[...skipped, ...failed].join("\n")}`); }
    else ui.notifications.info(msg);
  }
}
// One update at a time.
let recutQueue = Promise.resolve();
const queueRecut = (actors) => { recutQueue = recutQueue.then(() => recutTokens(actors)).catch((e) => console.warn(`${TITLE} | token update`, e)); };
// On load, and when an actor is created or imported.
Hooks.once("ready", () => setTimeout(() => { if (isActiveGM()) queueRecut(game.actors.contents); }, 3000));
Hooks.on("createActor", (actor) => { if (isActiveGM() && !actor.pack) queueRecut([actor]); });

// Map preview upkeep
Hooks.on("refreshToken", (t) => app?.previewRefresh(t));
Hooks.on("canvasTearDown", () => app?.previewTearDown());
Hooks.on("controlToken", (t, controlled) => app?.previewControl(t, controlled));

// The tool's actor list follows the sidebar. One rebuild per burst, as imports make many at once.
let actorListTimer = null;
function refreshActorList(actor) {
  if (actor.pack || !app?.rendered) return;
  clearTimeout(actorListTimer);
  actorListTimer = setTimeout(() => app?.tool?.refreshActors?.(), 200);
}
Hooks.on("createActor", refreshActorList);
Hooks.on("deleteActor", refreshActorList);

// The grid box follows the prototype token, so the tool redraws when it changes.
Hooks.on("updateActor", (actor, changes) => {
  if (["name", "img", "ownership"].some((k) => k in changes)) refreshActorList(actor);
  if (!app?.rendered || keyOf(app.actor) !== keyOf(actor)) return;
  if (changes.prototypeToken) app.tool?.redraw?.();
  if (changes.flags?.[ID]) app.tool?.syncForms?.();
});

// dnd5e size locks: a window listing actors with a prototype token size or scale lock, to clear them.
const LOCK_TEXT = {
  menuName: "dnd5e size locks",
  menuLabel: "Review Locks",
  menuHint: "Lists actors with dnd5e's size or scale lock on, so you can clear them.",
  title: "dnd5e Size Locks",
  note: "Only the actors' prototype tokens change. Tokens already placed on scenes keep their own locks.",
  none: "No actor in this world has a size or scale lock.",
  actor: "Actor",
  size: "Size",
  locks: "Locks",
  lockSize: "Size",
  lockScale: "Scale",
  selectAll: "Select all",
  clear: "Clear Selected",
  confirm: (n) => `Clear the size and scale locks on ${n} ${n === 1 ? "actor" : "actors"}?`,
};

function lockedActors() {
  return game.actors.contents
    .filter((a) => { const f = a.prototypeToken?.flags?.dnd5e; return f?.lockScale || f?.lockSize; })
    .sort((a, b) => a.name.localeCompare(b.name));
}

class SizeLockApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "ff-size-locks",
    tag: "div",
    window: { title: LOCK_TEXT.title, icon: "fa-solid fa-lock" },
    position: { width: 480, height: "auto" },
    actions: { clearLocks: SizeLockApp.#onClear },
  };

  // Turns both locks off on every ticked actor, after asking.
  static async #onClear() {
    const ids = [...this.element.querySelectorAll('input[name="pick"]:checked')].map((p) => p.value);
    if (!ids.length) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: LOCK_TEXT.title, icon: "fa-solid fa-lock-open" },
      content: `<p>${escapeHtml(LOCK_TEXT.confirm(ids.length))}</p>`,
      rejectClose: false,
    });
    if (!ok) return;
    await Actor.implementation.updateDocuments(ids.map((_id) => ({
      _id, "prototypeToken.flags.dnd5e.lockScale": false, "prototypeToken.flags.dnd5e.lockSize": false,
    })));
    this.render();
  }

  async _renderHTML() {
    const esc = escapeHtml, actors = lockedActors();
    const wrap = document.createElement("div");
    const note = `<p class="hint">${esc(LOCK_TEXT.note)}</p>`;
    if (!actors.length) {
      wrap.innerHTML = `<p>${esc(LOCK_TEXT.none)}</p>${note}`;
      return wrap;
    }
    const rows = actors.map((a) => {
      const f = a.prototypeToken.flags.dnd5e;
      const size = CONFIG.DND5E?.actorSizes?.[a.system?.traits?.size]?.label;
      const locks = [f.lockSize && LOCK_TEXT.lockSize, f.lockScale && LOCK_TEXT.lockScale].filter(Boolean).join(", ");
      return `<tr><td><input type="checkbox" name="pick" value="${a.id}"></td><td>${esc(a.name)}</td>
        <td>${esc(size ? game.i18n.localize(size) : "")}</td><td>${esc(locks)}</td></tr>`;
    }).join("");
    wrap.innerHTML = `
      <div class="ff-locks-list"><table>
        <thead><tr><th><input type="checkbox" data-ff="all" aria-label="${esc(LOCK_TEXT.selectAll)}" data-tooltip="${esc(LOCK_TEXT.selectAll)}"></th>
          <th>${esc(LOCK_TEXT.actor)}</th><th>${esc(LOCK_TEXT.size)}</th><th>${esc(LOCK_TEXT.locks)}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      ${note}
      <button type="button" data-action="clearLocks" disabled><i class="fa-solid fa-lock-open"></i> ${esc(LOCK_TEXT.clear)}</button>`;
    // Select all; the button needs a ticked row.
    const all = wrap.querySelector('[data-ff="all"]'), picks = [...wrap.querySelectorAll('input[name="pick"]')];
    const clear = wrap.querySelector('[data-action="clearLocks"]');
    wrap.addEventListener("change", (event) => {
      if (event.target === all) for (const p of picks) p.checked = all.checked;
      const n = picks.filter((p) => p.checked).length;
      all.checked = n === picks.length;
      all.indeterminate = n > 0 && n < picks.length;
      clear.disabled = !n;
    });
    return wrap;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }
}

// Entry point: opens the tool with an image in the token list. Resolves true once added.
async function openWithImage({ actor = null, image, name } = {}) {
  const app = openApp(actor, null, false);
  if (!(app instanceof FeatherFrameApp)) return false;   // openApp already said why
  try { await app.opening; } catch (e) { return false; }   // a reopened window still reads CLOSED until render gets going
  const started = Date.now();
  let tool = app.tool;
  while (!tool?.addFromUrl) {
    if (app.state === ApplicationV2.RENDER_STATES.CLOSED || Date.now() - started > 8000) return false;
    await new Promise((r) => setTimeout(r, 100));
    tool = app.tool;
  }
  try { return await tool.addFromUrl(fullUrl(image), name); }
  catch (e) {
    console.error(`${TITLE} | open image`, e);
    ui.notifications.error(`${TITLE}: ${e?.message ?? e}`);
    return false;
  }
}

Hooks.once("ready", () => {
  game.modules.get(ID).api = {
    // open(), open(actor) or open({ actor, image, name }). With an image it returns a promise of true or false.
    open: (arg) => (arg == null || arg instanceof Actor ? openApp(arg) : "image" in arg ? openWithImage(arg) : openApp(arg.actor)),
    // Whether this user may open the tool.
    canOpen: () => canUse(),
    // For other modules to check before offering a button.
    features: { openImage: true },
  };
});

// Actors sidebar button
Hooks.on("renderActorDirectory", (dir, html) => {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root || root.querySelector(".ccs-open") || !game.settings.get(ID, "actorButton") || !canUse()) return;
  const target = root.querySelector(".header-actions") ?? root.querySelector(".directory-header");
  if (!target) return;
  const b = document.createElement("button");
  b.type = "button"; b.className = "ccs-open";
  b.innerHTML = `<i class="fa-solid fa-crow"></i> Feather &amp; Frame`;
  b.addEventListener("click", () => openApp());
  target.append(b);
});

// Portrait click: one capture listener covers both sheet kinds; returns the actor whose sheet holds an element.
function sheetActor(el) {
  const v2 = el.closest(".application");
  const app = v2 ? foundry.applications.instances.get(v2.id) : ui.windows[el.closest(".app")?.dataset.appid];
  const actor = app?.document ?? app?.actor;
  return actor instanceof Actor ? actor : null;
}
Hooks.once("ready", () => document.addEventListener("click", (event) => {
  if (event.shiftKey || !game.settings.get(ID, "portraitClick")) return;
  const img = event.target.closest?.('img[data-edit="img"], video[data-edit="img"], img[data-action="editImage"], video[data-action="editImage"]');
  const actor = img && sheetActor(img);
  if (!actor || !canUse(actor)) return;   // anyone not allowed the tool gets the file picker as usual
  event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
  openApp(actor);
}, true));

// Actor context menu
const contextEntry = {
  name: "Conjure Token", label: "Conjure Token",
  icon: '<i class="fa-solid fa-crow"></i>',
  condition: (li) => {
    const el = li instanceof HTMLElement ? li : li?.[0];
    return canUse(game.actors.get(el?.dataset?.entryId ?? el?.dataset?.documentId));
  },
  callback: (li) => {
    const el = li instanceof HTMLElement ? li : li?.[0];
    const id = el?.dataset?.entryId ?? el?.dataset?.documentId;
    openApp(game.actors.get(id));
  },
};
contextEntry.visible = contextEntry.condition;   // v14 name; v13 still reads condition
contextEntry.onClick = (event, li) => contextEntry.callback(li ?? event?.currentTarget);
Hooks.on("getActorContextOptions", (app, options) => { options.push(contextEntry); });

// Token HUD: forms palette and open button.
const HUD_TEXT = {
  forms: "Variants",
  open: "Open in Feather & Frame",
  makeDefault: "Make Default",
  isDefault: "Default Variant",
};
const FORMS_PALETTE = "ffForms";

function hudButton(icon, label) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "control-icon ff-hud";
  b.dataset.tooltip = label; b.setAttribute("aria-label", label);
  b.innerHTML = `<i class="fa-solid ${icon}"></i>`;
  return b;
}

function formsPalette(hud, doc, actor, forms) {
  const button = hudButton("fa-masks-theater", HUD_TEXT.forms);
  button.dataset.action = "togglePalette"; button.dataset.palette = FORMS_PALETTE;
  const palette = document.createElement("div");
  palette.className = "palette ff-forms"; palette.dataset.palette = FORMS_PALETTE;
  const wearing = doc.getFlag(ID, "form"), def = defaultFormId(actor, forms);
  const run = (job) => job().then(() => hud.render()).catch((e) => ui.notifications.warn(`${TITLE}: ${e?.message ?? e}`));
  for (const f of forms) {
    const row = document.createElement("div");
    row.className = "ff-form" + (f.id === wearing ? " active" : "");
    const pick = document.createElement("button");
    pick.type = "button"; pick.className = "ff-form-pick";
    const img = document.createElement("img"); img.src = routeOf(formSrc(f)); img.alt = "";
    const name = document.createElement("span"); name.textContent = f.name;
    pick.append(img, name);
    pick.addEventListener("click", () => run(() => switchForm(doc, f.id)));
    const star = document.createElement("button"), isDef = f.id === def, label = isDef ? HUD_TEXT.isDefault : HUD_TEXT.makeDefault;
    star.type = "button"; star.className = "ff-form-star" + (isDef ? " on" : "");
    star.dataset.tooltip = label; star.setAttribute("aria-label", label);
    star.innerHTML = `<i class="${isDef ? "fa-solid" : "fa-regular"} fa-star"></i>`;
    star.disabled = !actor.isOwner;
    star.addEventListener("click", () => run(() => setDefaultForm(actor, f.id)));
    row.append(pick, star); palette.append(row);
  }
  return [button, palette];
}

Hooks.on("renderTokenHUD", (hud, html) => {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const doc = hud.object?.document, actor = formActor(doc), col = root?.querySelector(".col.left");
  if (!col || !actor || col.querySelector(".ff-hud")) return;
  const forms = doc.isOwner ? validForms(actor) : [];
  // Foundry reopens an open palette after a redraw and expects its button, so it stays while open.
  if (forms.length || hud.activePalette === FORMS_PALETTE) col.append(...formsPalette(hud, doc, actor, forms));
  if (canUse(actor)) {
    const open = hudButton("fa-crow", HUD_TEXT.open);
    open.addEventListener("click", () => openApp(actor, doc));
    col.append(open);
  }
});
