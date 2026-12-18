// SPDX-License-Identifier: GPL-3.0-only
// ettorebox (beta 65): the sound package. All a pedal keeps that makes its sounds, read from one pedal (an Editor, pxedit.js)
// and written into another, or kept in a file between the two. No page here: the editor's side is docs/edpackage.js; the
// tests drive these against two simulated pedals (tests/test_editor.mjs).
//   - the presets, each with all a SAVE keeps beside it (its scenes with their sounds, switches, names, tones and INPUT steps,
//     path B), read by loading each saved preset (Editor.wholeOf) and written back the same way (putWhole, then SAVE into its
//     place); a place with no saved preset goes back to its free starting sound; the boosts' amounts (GLOBALS) with them;
//   - the 16 user NAM captures as the pedal keeps them: sent back by the pedal (editor protocol 16, NAM_READ), or, from an
//     older pedal, taken from the library (docs/pxlib.js: the copy kept of what was sent there); written with NAM_WRITE and
//     NAM_COMMIT as they came, into the same places, so the presets that play them find them;
//   - the pedal's settings (GLOBALS: the Chocolate, the expression pedal, the base switches, the starting points; MAP's sound
//     settings: GUITAR TONE and PICKUP, the EQ, TAILS, PLAY VIEW, the scenes' rules), written only when asked. The INPUT
//     level, the outputs, BT POWER and USB audio's routing belong to each pedal's own hardware: never copied.
// The file is JSON ({ format: "ettorebox-sounds", version: 1 }), the captures in it as base64. A package from a pedal whose
// catalogue differs (another firmware) brings its presets by their blocks' and models' names (presetFromJSON) and leaves their
// scenes and path B out; the result says so.

import { presetToJSON, presetFromJSON, clonePreset } from "./pxedit.js";
import { slotOk } from "./pxnam.js";
import { pedalKey, slotRef } from "./pxlib.js";

export const PKG_FORMAT = "ettorebox-sounds";
const pad2 = (n) => String(n).padStart(2, "0");
const P = (s) => pad2(s + 1);                         // a preset's place, as the pedal shows it
const U = (s) => `U${pad2(s + 1)}`;                   // a capture's place
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// (typed arrays as plain arrays: JSON keeps them that way, and the encoders map over them)
const plain = (v) => (ArrayBuffer.isView(v) ? Array.from(v) : Array.isArray(v) ? v.map(plain)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v);
function b64(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s) {
  let t;
  try { t = atob(String(s || "")); } catch (_) { return new Uint8Array(0); }
  const u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return u;
}
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);
// what putWhole needs of a scenes' reply (how the pedal reads it now, and what is saved, left out)
function scenesOf(sc) {
  const { rc, saved, ...keep } = sc || {};
  return plain(keep);
}

// ---- reading a pedal ----
// everything the pedal `ed` keeps of its sounds -> the package. lib: the library (null: none), for the captures a pedal before
// protocol 16 cannot send back; cat: the pedal's catalogue (null: not read), which lets another firmware take the presets by
// name. The pedal ends on the place it was playing (unsaved changes there are lost: ask before). progress(0..1, text)
export async function readPackage(ed, { lib = null, cat = null } = {}, progress = () => {}) {
  const info = ed.info;
  const pkg = { format: PKG_FORMAT, version: 1, made: new Date().toISOString(),
    from: { identity: info.identity, version: info.version, proto: info.proto, cat: info.cat || null },
    presets: [], globals: null, map: null, nam: null, missing: [] };
  const slots = await ed.list(), back = (await ed.state()).slot;
  const nl = ed.hasNam ? await ed.namList() : null, user = nl ? nl.models.filter((m) => m.user) : [];
  const total = slots.length + user.filter((m) => m.used).length + 1;
  let done = 0;
  const step = (text) => progress(Math.min(1, ++done / total), text);
  try {
    for (const s of slots) {
      if (!s.saved) { pkg.presets.push({ slot: s.slot, free: true }); step(`Preset ${P(s.slot)}`); continue; }
      let e;
      if (ed.hasScenes10) {                         // (all a SAVE keeps, by loading the preset)
        await ed.select(s.slot);
        const w = await ed.wholeOf();
        e = { slot: s.slot, name: s.name, preset: plain(w.preset), sc: scenesOf(w.sc), path: plain(w.path) };
      } else e = { slot: s.slot, name: s.name, preset: plain((await ed.slotGet(s.slot)).preset) };   // (before beta 56: the sound)
      if (cat) e.json = presetToJSON(e.preset, cat);
      pkg.presets.push(e);
      step(`Preset ${P(s.slot)} ${s.name}`);
    }
  } finally { if (ed.hasScenes10) await ed.select(back).catch(() => {}); }
  if (ed.hasScenes10) pkg.globals = plain(await ed.globals());
  if (ed.hasPedalLearn) pkg.map = plain(await ed.pedalMap());
  step("The settings");
  if (nl) {
    const held = lib ? await lib.onPedal(pedalKey(info.identity), "nam", user) : new Map();
    pkg.nam = { nfact: nl.nfact, nuser: nl.nuser, slots: [] };
    for (const m of user) {
      if (!m.used) { pkg.nam.slots.push({ slot: m.slot, empty: true }); continue; }
      let bytes = null;
      if (ed.hasNamRead) {
        const base = done / total, part = 1 / total;
        bytes = await ed.namRead(m.slot, (f) => progress(base + f * part, `Capture ${U(m.slot)} ${m.name}`));
      }
      if (!bytes && held.get(m.slot)) bytes = held.get(m.slot).bytes;
      if (bytes && slotOk(bytes)) pkg.nam.slots.push({ slot: m.slot, name: m.name, data: b64(bytes) });
      else { pkg.nam.slots.push({ slot: m.slot, name: m.name, missing: true }); pkg.missing.push(`${U(m.slot)} ${m.name}`); }
      step(`Capture ${U(m.slot)} ${m.name}`);
    }
  }
  return pkg;
}

// a package from a file, checked before anything of it reaches a pedal -> the package, or throws with the reason
export function checkPackage(o) {
  if (!o || o.format !== PKG_FORMAT) throw new Error("not an ettorebox sound package");
  if (o.version !== 1) throw new Error(`a sound package of version ${o.version}, which this editor does not read: update the editor`);
  if (!o.from || typeof o.from.identity !== "string" || !Array.isArray(o.presets)) throw new Error("the package is damaged");
  for (const e of o.presets) {
    if (!e || !Number.isInteger(e.slot) || e.slot < 0) throw new Error("the package is damaged (a preset without its place)");
    const q = e.preset;
    if (!e.free && !(q && typeof q.name === "string" && ["on", "type", "p", "order"].every((k) => Array.isArray(q[k])) && q.p.every(Array.isArray))) {
      throw new Error(`the package is damaged (preset ${P(e.slot)})`);
    }
  }
  if (o.nam && !Array.isArray(o.nam.slots)) throw new Error("the package is damaged (its captures)");
  if (!Array.isArray(o.missing)) o.missing = [];
  return o;
}

// what a package holds, in words
export function describe(pkg) {
  const mine = pkg.presets.filter((e) => !e.free).length, nam = pkg.nam ? pkg.nam.slots.filter((s) => s.data).length : 0;
  return `${plural(mine, "preset")} with their scenes, ${plural(nam, "capture")}${pkg.globals || pkg.map ? ", the settings" : ""}`;
}
// the package and the pedal `info` run the same catalogue: the presets go across as they are, scenes and path B with them
export const exactFor = (pkg, info) => !!pkg.from.cat && pkg.from.cat === info.cat;

// ---- writing a pedal ----
// the package into the pedal `ed`: its captures into the same places, then every preset in its place, then the boosts'
// amounts, and (settings) the settings. -> { warn: [what did not come through, in words] }. The pedal ends on the place it
// was playing. lib: the library, told which capture each place now holds (null: none); cat: the pedal's catalogue, needed
// when the package comes from another firmware
export async function writePackage(ed, pkg, { lib = null, cat = null, settings = false } = {}, progress = () => {}) {
  const warn = [], key = pedalKey(ed.info.identity), from = pedalKey(pkg.from.identity);
  const exact = exactFor(pkg, ed.info);
  if (!exact && !cat) throw new Error("the package comes from another firmware, and this pedal's catalogue is not read");
  const slots = await ed.list(), back = (await ed.state()).slot;
  const nl = ed.hasNam ? await ed.namList() : null;
  const caps = pkg.nam && nl ? pkg.nam.slots : [];
  const total = caps.length + pkg.presets.length + 2;
  let done = 0;
  const step = (text) => progress(Math.min(1, ++done / total), text);

  // 1. the captures (first: the presets that play them find them there)
  if (pkg.nam && !nl) warn.push(`This pedal plays no NAM capture: the package's ${plural(pkg.nam.slots.filter((c) => c.data).length, "capture")} stayed out.`);
  if (caps.length && (nl.nfact !== pkg.nam.nfact || nl.nuser !== pkg.nam.nuser)) {
    warn.push(`The captures were not copied: this pedal has ${nl.nfact} factory models and ${nl.nuser} places, the package ${pkg.nam.nfact} and ${pkg.nam.nuser}.`);
    done += caps.length;
  } else if (caps.length) {
    const user = nl.models.filter((m) => m.user);
    const held = lib ? await lib.onPedal(key, "nam", user) : new Map();
    for (const c of caps) {
      const here = user[c.slot];
      if (!here) { step(""); continue; }
      if (c.missing) {
        warn.push(`Capture ${U(c.slot)} ${c.name} was not in the package (its pedal could not send it back): its place here is as it was.`);
        step(""); continue;
      }
      if (c.empty) {
        if (here.used) {
          if (await ed.namErase(c.slot)) throw new Error(`the pedal could not empty capture place ${U(c.slot)}`);
          if (lib) lib.setLink(key, "nam", c.slot, null);
        }
        step(`Capture place ${U(c.slot)} empty`);
        continue;
      }
      const bytes = unb64(c.data);
      if (!slotOk(bytes)) { warn.push(`Capture ${U(c.slot)} ${c.name} is damaged in the package: its place here is as it was.`); step(""); continue; }
      const had = held.get(c.slot), kept = here.used && had && same(had.bytes, bytes);
      if (!kept) {
        const base = done / total, part = 1 / total;
        const rc = await ed.namUpload(c.slot, bytes, (f) => progress(base + f * part, `Capture ${U(c.slot)} ${c.name}`));
        if (rc) throw new Error(rc === 2 ? "the pedal could not write its memory" : `the pedal refused capture ${U(c.slot)} ${c.name}`);
      }
      if (lib) {
        const e = kept ? had : await lib.add({ kind: "nam", name: c.name, bytes, detail: `from the ${from}`, source: { from: "pedal", file: `from the ${from}` } });
        lib.setLink(key, "nam", c.slot, e.id);
      }
      step(`Capture ${U(c.slot)} ${c.name}`);
    }
  }

  // 2. the presets, each into its place with all it keeps
  const ref = !exact && nl ? slotRef(cat, "nam", nl.nfact, nl.nuser) : null;
  let unsaved = false, bare = 0;          // (unsaved: places written without SAVE, kept by one COMMIT at the end)
  try {
    for (const e of pkg.presets) {
      const here = slots[e.slot];
      if (!here) { if (!e.free) warn.push(`Preset ${P(e.slot)} ${e.name} has no place on this pedal (it has ${slots.length}).`); step(""); continue; }
      if (e.free) {
        if (here.saved) { if (await ed.slotPut(e.slot, null, false)) throw new Error(`the pedal could not free place ${P(e.slot)}`); unsaved = true; }
        step(`Place ${P(e.slot)} free`);
        continue;
      }
      if (exact && !(e.sc && ed.hasScenes10)) {     // (a pedal before beta 56, or a package without scenes: the sound into its place)
        if (await ed.slotPut(e.slot, e.preset, false)) throw new Error(`the pedal refused preset ${P(e.slot)} ${e.name}`);
        unsaved = true;
        step(`Preset ${P(e.slot)} ${e.name}`);
        continue;
      }
      await ed.select(e.slot);
      if (exact) await ed.putWhole({ preset: e.preset, sc: e.sc, path: e.path });
      else {
        if (!e.json) { warn.push(`Preset ${P(e.slot)} ${e.name} comes from another firmware without its blocks' names: left out.`); step(""); continue; }
        // (the place's own scenes and path B away first: SAVE keeps them with the sound put here)
        if (ed.hasScenes) for (let n = 0; n < 4; n++) await ed.sceneForget(n);
        if (ed.hasScenes10) await ed.setPath({ split: null });
        const r = presetFromJSON(e.json, cat, clonePreset((await ed.state()).preset), ref);
        if (await ed.put(r.preset)) throw new Error(`the pedal refused preset ${P(e.slot)} ${e.name}`);
        for (const w of r.warn) warn.push(`${P(e.slot)} ${e.name}: ${w}.`);
        if (e.sc && e.sc.set) bare++;
      }
      if (await ed.save(e.slot)) throw new Error("the pedal could not write its memory");
      step(`Preset ${P(e.slot)} ${e.name}`);
    }
    if (unsaved && (await ed.commit())) throw new Error("the pedal could not write its memory");
  } finally { await ed.select(back).catch(() => {}); }
  if (bare) warn.push(`${plural(bare, "preset")} came without their scenes: the package comes from another firmware. Put the same ettorebox on both pedals to copy them whole.`);

  // 3. the boosts' amounts, and the settings when asked
  if (ed.hasScenes10 && pkg.globals) {
    const g = await ed.globals(), p = pkg.globals;
    const raw = Array.isArray(p.boostRaw) ? g.boostRaw.map((x, i) => p.boostRaw[i] ?? x) : g.boostRaw;
    const next = settings ? { ...g, ...p, boostRaw: raw, boostOn: g.boostOn } : { ...g, boostRaw: raw };
    const r = await ed.setGlobals(next);
    if (r.rc) warn.push(settings ? "The pedal refused the controller's and the switches' settings: they are as they were." : "The pedal refused the boosts' amounts.");
  }
  step("The boosts and the settings");
  if (settings && ed.hasPedalLearn && pkg.map) {
    const m = await ed.pedalMap(), p = pkg.map, more = m.usb ? p.more || m.more : null;
    if (!m.usb && (p.more || p.eq)) warn.push("This pedal's firmware is too old for the package's GUITAR TONE, EQ and scenes' rules.");
    const r = await ed.setPedalMap(m.each, m.entries, m.inputDb, p.tails, m.btPower, m.outMode, m.usb, more, more ? p.eq || m.eq : null);
    if (r.rc) warn.push("The pedal refused the sound settings (GUITAR TONE, the EQ, TAILS): they are as they were.");
  }
  step("");
  return { warn };
}
