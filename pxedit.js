// SPDX-License-Identifier: GPL-3.0-only
// OpenPocket — the web editor's protocol over WebMIDI (docs/EDITOR-PROTOCOL.md; the pedal side: firmware/px_editor.h).
// Request / reply, one at a time; STATE frames the pedal pushes while watched go to onState.

import { PORT_RE } from "./pxota.js";
import { pack7, unpack7, slotOk, SLOT_BYTES } from "./pxnam.js";
import { IR_BYTES, IR_CHUNK } from "./pxir.js";
import { indexKnob } from "./pxlib.js";

const H = [0x7D, 0x4F, 0x50];
export const C = { INFO: 1, CAT_BLOCK: 2, CAT_TYPE: 3, TEXTS: 4, STATE: 5, SET: 6, ORDER: 7, NAME: 8, PUT: 9, SELECT: 10,
  FOCUS: 11, LIST: 12, SLOT_GET: 13, SLOT_PUT: 14, COMMIT: 15, SAVE: 16, WATCH: 17, PING: 18,
  NAM_LIST: 19, NAM_WRITE: 20, NAM_COMMIT: 21, NAM_ERASE: 22, DIAG: 23, IR_LIST: 24, IR_WRITE: 25, IR_COMMIT: 26, IR_ERASE: 27,
  USB_AUDIO: 28, MIDI_IN: 29, MAP: 30, NAM_RENAME: 31, PL: 32, SCENE: 33, TEMPO: 34, GLOBALS: 35, PATH: 36, NAM_READ: 37,
  TUNER: 38 };
export const NAM_CHUNK = 112;     // bytes per NAM_WRITE (firmware/px_models.h NM_CHUNK)
// test build 50: a scene's name as the pedal keeps it: ASCII 32..126, in capitals as the pedal draws them, max characters at most
// (Editor.sceneNameMax: 8 from protocol 11, ettorebox beta 59; 3 before)
export const cleanSceneName = (s, max = 8) => String(s ?? "").toUpperCase().replace(/[^\x20-\x7E]/g, "").trim().slice(0, max).trim();
// protocol 8 (test build 53): the GT page's input settings, as firmware/px_midi.h keeps them. GTR TONE in the pedal's knob order
// (1..9; 0 SETTINGS': the SETTINGS page's GUITAR TONE), PICKUP (1..3; 0 SETTINGS'), both in the GT block's 4th setting (tone +
// 10 x pickup); INPUT in its 5th (0 SETTINGS', 1..21 -10..+10 dB). A scene's tone: the same 0..9, 0 the preset's
export const TONES = ["BRIGHT", "NATURAL", "SMOOTH", "WARM", "WARMER", "PUNCHY", "DARK", "DARKER", "MUDDY"];
export const PICKUPS = ["SINGLE", "HUMBUCK", "P90"];
export const GT_TONE_K = 3, GT_INPUT_K = 4;
export const gtTone = (v) => (v | 0) % 10;
export const gtPickup = (v) => Math.min(3, Math.floor((v | 0) / 10));
export const gtPack = (tone, pickup) => (tone | 0) + 10 * (pickup | 0);
// a scene's INPUT step over its patch's INPUT: 0 none, then these dB (firmware/px_midi.h PX_SI_DB)
export const SCENE_STEPS_DB = [0, -6, -3, 3, 6, 9, 12, 15];
// protocol 17 (ettorebox beta 66): the input check's verdicts, as PING ends with them (firmware/ui.h ic_verdict's order):
// nothing heard, too low (change: the dB to add), right, too hot (change: the dB to take off), the guitar clips the converter
export const INPUT_CHECK = ["quiet", "low", "good", "hot", "clip"];
// a pitch as a tuner shows it: the nearest note (A4 = 440 Hz, as the pedal's), its octave, how far off in cents (-50..+50), in
// tune within 5 cents either way (the pedal's green), and the guitar's open string nearest to it in standard tuning
export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const STRINGS = [{ name: "E", n: 6, midi: 40 }, { name: "A", n: 5, midi: 45 }, { name: "D", n: 4, midi: 50 },
  { name: "G", n: 3, midi: 55 }, { name: "B", n: 2, midi: 59 }, { name: "E", n: 1, midi: 64 }];
export function pitchOf(hz) {
  if (!(hz > 20)) return null;
  const st = 12 * Math.log2(hz / 440), r = Math.round(st), midi = 69 + r;
  const cents = Math.round((st - r) * 100);
  const s = STRINGS.reduce((b, x) => (Math.abs(x.midi - (69 + st)) < Math.abs(b.midi - (69 + st)) ? x : b));
  return { hz, midi, note: NOTE_NAMES[((midi % 12) + 12) % 12], octave: Math.floor(midi / 12) - 1, cents, inTune: cents > -5 && cents < 5,
    string: s, onString: s.midi === midi };
}
// ettorebox beta 64, protocol 15: the WAH SWEET SPOT's values (firmware/px_midi.h px_wahspot_ok): 0 EVEN, 20 to 80 in steps of 5
export const wahSpotOk = (v) => v === 0 || (Number.isInteger(v) && v >= 20 && v <= 80 && v % 5 === 0);
export const WAH_SPOTS = [0, ...Array.from({ length: 13 }, (_, i) => 20 + 5 * i)];
export const P_SIZE = 110;
// ettorebox beta 55 (protocol 9): TIME (DLY, every type) and RATE (MOD's CE CHORUS, FLANGER, PHASE 90, SMALL STONE, UNI-VIBE, the
// three tremolos, VIBRATO; SFX's LFO WAH, SLICER's step) go on past 100 into note values against the tempo, 101 = 1/16 ...
// (engine/px_dsp.h PX_NV_N). syncTop: the setting's top, 100 or 100 + the note values it takes (px_sync_top's)
export const NOTES = ["1/16", "1/8T", "1/8", "1/4T", "1/8.", "1/4", "1/4.", "1/2", "1 BAR", "2 BARS", "4 BARS"];
export const B_SFX = 3, B_MOD = 8, B_DLY = 9;
const MOD_SYNC = new Set([0, 2, 3, 4, 5, 6, 7, 8, 10]);        // (not DIMENSION, 1, nor ROTARY, 9)
export function syncTop(b, t, k) {
  if (k !== 0) return 100;
  if (b === B_DLY) return 108;
  if (b === B_MOD) return MOD_SYNC.has(t) ? 111 : 100;
  if (b === B_SFX) return t === 1 ? 111 : t === 4 ? 106 : 100;
  return 100;
}
// a note value its model plays: SAVE then keeps the tempo with the preset (firmware/px_store.h st_tempo)
export const usesNotes = (q) => [B_DLY, B_MOD, B_SFX].some((b) => q.p[b] && q.p[b][0] > 100 && q.p[b][0] <= syncTop(b, q.type[b], 0));
export const noteName = (v) => NOTES[v - 101] || "";
const validBpm = (x) => Number.isFinite(x) && x >= 30 && x <= 300;
const bpm10 = (bpm) => { const v = validBpm(bpm) ? Math.round(bpm * 10) : 0; return [v & 0x7F, (v >> 7) & 0x7F]; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function fail(code, msg) { const e = new Error(msg); e.code = code; return e; }
// (ettorebox beta 55) the replies that begin with their request's own numbers (firmware/px_editor.h): over a slow link (a
// phone's Bluetooth) a request asked again may be answered twice, and the late answer must not be taken for the next
// request's of the same kind
const ECHO = { [C.CAT_BLOCK]: 1, [C.CAT_TYPE]: 2, [C.TEXTS]: 3, [C.NAM_READ]: 3 };
// each firmware's catalogue, or the part of it read so far, for as long as this page lives (catalog): a connect after a lost
// link goes on from there even where the browser keeps nothing
const catMem = new Map();

// a reply's arguments, read in order
class Reader {
  constructor(a) { this.a = a; this.i = 0; }
  b() { if (this.i >= this.a.length) throw fail("short", "reply too short"); return this.a[this.i++]; }
  s() { let t = ""; for (;;) { const c = this.b(); if (!c) return t; t += String.fromCharCode(c); } }
  bytes(n) { const r = this.a.slice(this.i, this.i + n); if (r.length < n) throw fail("short", "reply too short"); this.i += n; return r; }
}

// preset <-> the 110 bytes of px_preset_t
export function decodePreset(b, nblk = 12, npar = 5) {
  let i = 0;
  const name = String.fromCharCode(...b.slice(0, 14)).replace(/\0.*$/s, "");
  i = 14;
  const on = [...b.slice(i, i + nblk)].map((x) => x ? 1 : 0); i += nblk;
  const type = [...b.slice(i, i + nblk)]; i += nblk;
  const p = []; for (let k = 0; k < nblk; k++) { p.push([...b.slice(i, i + npar)]); i += npar; }
  const order = [...b.slice(i, i + nblk)];
  return { name, on, type, p, order };
}
export function encodePreset(q, nblk = 12, npar = 5, notes = false) {   // notes: the pedal takes note values (protocol 9)
  const out = [];
  const nm = cleanName(q.name);
  for (let i = 0; i < 14; i++) out.push(i < nm.length ? nm.charCodeAt(i) : 0);
  for (let k = 0; k < nblk; k++) out.push(q.on[k] ? 1 : 0);
  for (let k = 0; k < nblk; k++) out.push(q.type[k] & 0x7F);
  for (let k = 0; k < nblk; k++) for (let j = 0; j < npar; j++) {
    out.push(Math.max(0, Math.min(notes && j === 0 && (k === B_DLY || k === B_MOD || k === B_SFX) ? 111 : 100, q.p[k][j] | 0)));
  }
  for (let k = 0; k < nblk; k++) out.push(q.order[k] & 0x7F);
  return out;
}
export function cleanName(s, max = 13) {
  return String(s || "").replace(/[^\x20-\x7E]/g, "?").slice(0, max);
}
export const clonePreset = (q) => ({ name: q.name, on: [...q.on], type: [...q.type], p: q.p.map((r) => [...r]), order: [...q.order],
  tempo: q.tempo || 0 });                                       // (protocol 9: its own tempo in BPM, 0 none)

export class Editor {
  constructor(access, opts = {}) {
    this.access = access;
    this.timeout = opts.timeout || 1500;
    this.onState = null;          // (state) => {}: pushed by the pedal
    this.onLost = null;           // () => {}: the pedal stopped answering
    this.onMidi = null;           // (bytes) => {}: a musical message the pedal sent (docs/MIDI.md), not SysEx
    this.onMidiIn = null;         // ({ type: "cc" | "pc", n1, n2, count }) => {}: protocol 5, what a controller sent the pedal
    this.onTuner = null;          // (tuner) => {}: protocol 17, the pedal's tuner as it reads (Editor._tuner), pushed and replied
    this.tap = null;              // ("in" | "out", bytes) => {}: every message both ways (the editor's diary, eddiary.js)
    this.link = null;
    this.queue = Promise.resolve();
    this.waiting = null;          // { cmd, resolve, reject, timer }
    this.info = null;
    this.cat = null;
  }

  // ---- transport ----
  _onMessage(data) {
    const d = data instanceof Uint8Array ? data : Uint8Array.from(data);
    if (this.tap) { try { this.tap("in", d); } catch (_) { } }
    if (d.length && d[0] !== 0xF0) { if (this.onMidi) { try { this.onMidi(d); } catch (_) { } } return; }
    if (d.length < 6 || d[0] !== 0xF0 || d[1] !== H[0] || d[2] !== H[1] || d[3] !== H[2] || d[d.length - 1] !== 0xF7) return;
    const cmd = d[4], args = d.slice(5, d.length - 1);
    if (this.waiting && this.waiting.cmd === cmd && !(cmd === C.TUNER && args[0] === 2)) {   // (TUNER: rc 2, a push)
      const w = this.waiting;
      if (w.echo && w.args.slice(0, w.echo).some((x, i) => (x & 0x7F) !== args[i])) return;   // (an earlier request's, late)
      this.waiting = null; clearTimeout(w.timer); w.resolve(args);
      return;
    }
    if (cmd === C.STATE && this.onState) { try { this.onState(this._state(args)); } catch (_) { } }
    if (cmd === C.MIDI_IN && this.onMidiIn && args.length >= 4) {
      try { this.onMidiIn({ type: args[0] === 1 ? "pc" : "cc", n1: args[1], n2: args[2], count: args[3] }); } catch (_) { }
    }
    if (cmd === C.TUNER && this.onTuner && args.length >= 6) { try { this.onTuner(this._tuner(args)); } catch (_) { } }
  }
  _send(cmd, args) {
    if (!this.link) throw fail("closed", "not connected");
    const m = [0xF0, ...H, cmd, ...args.map((x) => x & 0x7F), 0xF7];
    if (this.tap) { try { this.tap("out", m); } catch (_) { } }
    this.link.output.send(m);
  }
  _once(cmd, args, timeout) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting = null; reject(fail("timeout", "the pedal did not answer")); }, timeout);
      this.waiting = { cmd, args, echo: ECHO[cmd] || 0, resolve, reject, timer };
      try { this._send(cmd, args); } catch (e) { clearTimeout(timer); this.waiting = null; reject(e); }
    });
  }
  // one request at a time. A timeout asks again, `tries` times in all, each wait longer than the last (timeout, twice it, three
  // times, up to 5 s; a longer timeout as given): a phone's Bluetooth link can hold a reply back for seconds, and the pedal drops
  // a request that comes while the one before still waits (ettorebox beta 55: before, one retry after the same 1.5 s)
  request(cmd, args = [], timeout = this.timeout, tries = 3) {
    const run = async () => {
      for (let i = 0; ; i++) {
        try { return await this._once(cmd, args, Math.max(timeout, Math.min(timeout * (i + 1), 5000))); }
        catch (e) {
          if (e.code !== "timeout") throw e;
          if (i + 1 >= tries) { if (this.onLost) this.onLost(); throw e; }
          await sleep(50);
        }
      }
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  // the first OpenPocket port that answers INFO
  async connect() {
    const outs = [...this.access.outputs.values()];
    // (a copy of the list: MIDIWeb 2.5 puts a port it opened back into it, and the loop came round to the same port again)
    for (const input of [...this.access.inputs.values()]) {
      if (input.state === "disconnected" || !PORT_RE.test(input.name || "")) continue;
      // (ettorebox, 2026-12-02: a phone may list a pedal it met before beside the one there now, both by the same name)
      const output = outs.find((o) => o.name === input.name && o.state !== "disconnected") || outs.find((o) => o.name === input.name) ||
        (outs.length === 1 ? outs[0] : null);
      if (!output) continue;
      try { await input.open(); await output.open(); } catch (_) { continue; }
      this.link = { input, output };
      input.onmidimessage = (ev) => this._onMessage(ev.data);
      try {
        const r = new Reader(await this.request(C.INFO, [], 600));
        const info = { proto: r.b(), version: r.s(), identity: r.s(), nblk: r.b(), npar: r.b(), nslot: r.b(), nameMax: r.b(), port: input.name };
        // (protocol 12, ettorebox beta 60: the catalogue's fingerprint, which the kept catalogue is filed under)
        if (r.i + 3 <= r.a.length) info.cat = (r.b() | r.b() << 7 | r.b() << 14).toString(36);
        if (info.proto >= 1) { this.info = info; return info; }
      } catch (_) { }
      input.onmidimessage = null;
      this.link = null;
    }
    return null;
  }
  // the log channel: its text lines; a timeout when this firmware has none (only the Bluetooth test image answers)
  async diag() {
    const r = new Reader(await this.request(C.DIAG, [], 600, 2));   // (two tries: a firmware without it is told at once)
    return Array.from({ length: r.b() }, () => r.s());
  }
  close() {
    if (this.link) { try { this.link.input.onmidimessage = null; } catch (_) { } }
    this.link = null;
  }

  // ---- the catalogue: blocks, types, parameter names and value texts (cached per firmware) ----
  // Kept under the pedal's identity and firmware version, in this page (catMem) and in the browser (localStorage). A read cut
  // short (a phone's Bluetooth link that stopped answering) keeps the types it read, in the page and in the browser under
  // "-part", and the next connect goes on from there instead of starting over (ettorebox beta 55)
  async catalog(progress = () => {}) {
    // (protocol 12: under the catalogue's fingerprint too: beta 59's builds all said "v42 FX14", and a phone kept an older one)
    const key = `openpocket-cat-${this.info.identity}-${this.info.version}${this.info.cat ? `-${this.info.cat}` : ""}`, partKey = `${key}-part`, nblk = this.info.nblk;
    const whole = (c) => !!c && !c.part && Array.isArray(c.blocks) && c.blocks.length === nblk;
    const begun = (c) => !!c && c.part === true && Array.isArray(c.blocks) && c.blocks.length <= nblk &&
      c.blocks.every((x) => x && typeof x.label === "string" && Array.isArray(x.types));
    const stored = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (_) { return null; } };
    let c = catMem.get(key);
    if (!whole(c)) { const s = stored(key); if (whole(s)) c = s; }
    if (whole(c)) {
      catMem.set(key, c);
      this.cat = c;
      if (this.hasNam) await this.namTexts();
      if (this.hasIr) await this.irTexts();
      return c;
    }
    let part = begun(c) ? c : stored(partKey);
    if (!begun(part)) part = { part: true, blocks: [] };
    catMem.set(key, part);
    const blocks = part.blocks;
    let kept = Date.now(), total = 0, done = 0, at = "";
    const keep = (now) => {                            // (the part read so far, into the browser: every 2 s and when cut short)
      if (!now && Date.now() - kept < 2000) return;
      kept = Date.now();
      try { localStorage.setItem(partKey, JSON.stringify(part)); } catch (_) { }
    };
    try {
      for (let b = blocks.length; b < nblk; b++) {
        at = `block ${b + 1}`;
        const r = new Reader(await this.request(C.CAT_BLOCK, [b]));
        r.b();
        const label = r.s(), name = r.s(), ntypes = r.b();
        const c = r.b() | r.b() << 7 | r.b() << 14;
        const rgb = `#${(((c >> 11) & 31) * 255 / 31 | 0).toString(16).padStart(2, "0")}${(((c >> 5) & 63) * 255 / 63 | 0).toString(16).padStart(2, "0")}${((c & 31) * 255 / 31 | 0).toString(16).padStart(2, "0")}`;
        blocks.push({ label, name, color: rgb, types: Array.from({ length: ntypes }, () => null) });
      }
      total = blocks.reduce((s, x) => s + x.types.length, 0);
      done = blocks.reduce((s, x) => s + x.types.filter(Boolean).length, 0);
      if (done) progress(done / total);
      for (let b = 0; b < blocks.length; b++) {
        for (let t = 0; t < blocks[b].types.length; t++) {
          if (blocks[b].types[t]) continue;
          at = `${blocks[b].label} type ${t + 1}`;
          const r = new Reader(await this.request(C.CAT_TYPE, [b, t]));
          r.b(); r.b();
          const name = r.s(), np = r.b(), mask = r.b();
          const params = [];
          for (let k = 0; k < np; k++) params.push({ name: r.s(), texts: null });
          for (let k = 0; k < np; k++) {
            if (!(mask >> k & 1)) continue;
            const q = new Reader(await this.request(C.TEXTS, [b, t, k]));
            q.b(); q.b(); q.b();
            const texts = []; for (let v = 0; v <= 100; v++) texts.push(q.s());
            params[k].texts = texts;
          }
          // ettorebox beta 59: "~NAME" is a model the pedal still plays where a preset has it, but no longer offers (hidden)
          blocks[b].types[t] = name[0] === "~" ? { name: name.slice(1), params, hidden: true } : { name, params };
          progress(++done / total);
          keep(false);
        }
      }
    } catch (e) {
      keep(true);
      const sofar = total ? `${done} of ${total} types read and kept` : `${blocks.length} of ${nblk} blocks read and kept`;
      throw fail(e.code || "error", `${e.message} at ${at}: ${sofar}, connect again to go on`);
    }
    this.cat = { blocks };
    catMem.set(key, this.cat);
    try {
      // (the same pedal's older catalogues go: a phone's browser keeps little)
      const mine = `openpocket-cat-${this.info.identity}-`;
      for (const k of Object.keys(localStorage)) if (k.startsWith(mine) && k !== key) localStorage.removeItem(k);
      localStorage.setItem(key, JSON.stringify(this.cat));
    } catch (_) { }
    if (this.hasNam) await this.namTexts();
    if (this.hasIr) await this.irTexts();
    return this.cat;
  }
  // v37: the AMP NAM type's MODEL texts name the user models, which change: always asked again (not cached)
  async namTexts() {
    const b = this.cat.blocks.findIndex((x) => x.label === "AMP");
    const t = b < 0 ? -1 : this.cat.blocks[b].types.findIndex((x) => x && x.name === "NAM");
    if (t < 0) return;
    const q = new Reader(await this.request(C.TEXTS, [b, t, 0]));
    q.b(); q.b(); q.b();
    const texts = []; for (let v = 0; v <= 100; v++) texts.push(q.s());
    this.cat.blocks[b].types[t].params[0].texts = texts;
  }

  // ---- the current sound ----
  _state(args) {
    const r = new Reader(args);
    const slot = r.b(), flags = r.b(), focus = r.b();
    const st = { slot, dirty: !!(flags & 1), saved: !!(flags & 2), focus, preset: decodePreset(r.bytes(P_SIZE), this.info.nblk, this.info.npar) };
    if (this.hasTempo) {                                        // protocol 9: the tempo playing, the slot's own (0 none)
      st.tempo = this._bpm(r); st.own = this._bpm(r);
      st.preset.tempo = usesNotes(st.preset) ? Math.round(st.tempo) : 0;   // (what SAVE would keep)
    }
    if (this.hasScenes10 && r.i + 2 <= r.a.length) st.boost = { on: !!r.b(), db: r.b() };   // (protocol 10: the boost)
    return st;
  }
  _bpm(r) { const lo = r.b(), hi = r.b(); return (lo | hi << 7) / 10; }
  async state() { return this._state(await this.request(C.STATE)); }
  async set(block, what, k, v) { const r = await this.request(C.SET, [block, what, k, v]); return r[3]; }
  setParam(block, k, v) { return this.set(block, 0, k, v); }
  setOn(block, on) { return this.set(block, 1, 0, on ? 1 : 0); }
  setType(block, t) { return this.set(block, 2, 0, t); }
  async order(order) { return (await this.request(C.ORDER, order))[0]; }
  async name(s) { return new Reader(await this.request(C.NAME, [...cleanName(s, this.info.nameMax)].map((c) => c.charCodeAt(0)).concat([0]))).s(); }
  async put(q) {                                                 // (protocol 9: its tempo, if it has one, plays)
    const a = encodePreset(q, this.info.nblk, this.info.npar, this.hasTempo);
    if (this.hasTempo && validBpm(q.tempo)) a.push(...bpm10(q.tempo));
    return (await this.request(C.PUT, a))[0];
  }
  async select(slot) { return (await this.request(C.SELECT, [slot]))[1]; }
  async focus(block) { await this.request(C.FOCUS, [block]); }

  // ---- the slots ----
  async list() {
    const out = [];
    for (let s = 0; s < this.info.nslot; s += 26) {
      const r = new Reader(await this.request(C.LIST, [s, Math.min(26, this.info.nslot - s)]));
      r.b(); const n = r.b();
      for (let i = 0; i < n; i++) out.push({ slot: s + i, saved: !!r.b(), name: r.s() });
    }
    return out;
  }
  async slotGet(slot) {
    const r = new Reader(await this.request(C.SLOT_GET, [slot]));
    r.b(); const saved = !!r.b();
    const preset = decodePreset(r.bytes(P_SIZE), this.info.nblk, this.info.npar);
    preset.tempo = this.hasTempo ? Math.round(this._bpm(r)) : 0;  // (protocol 9: the slot's own tempo, 0 none)
    return { slot, saved, preset };
  }
  // q null: back to the factory preset. commit: write the flash now
  async slotPut(slot, q, commit) {
    const args = [slot, (q ? 1 : 0) | (commit ? 2 : 0)];
    if (q) args.push(...encodePreset(q, this.info.nblk, this.info.npar, this.hasTempo));
    if (q && this.hasTempo) args.push(...bpm10(q.tempo));        // (protocol 9: its tempo, 0 none)
    return (await this.request(C.SLOT_PUT, args, commit ? 4000 : this.timeout))[1];
  }
  async commit() { return (await this.request(C.COMMIT, [], 4000))[0]; }
  async save(slot) { return (await this.request(C.SAVE, [slot], 4000))[1]; }
  // (protocol 5: bit 1 also asks for MIDI_IN, what a controller sends the pedal, pushed while watched)
  async watch(on) { return (await this.request(C.WATCH, [on ? (this.hasPedalLearn ? 3 : 1) : 0]))[0]; }
  async ping() {
    let r = await this.request(C.PING);
    const p = { load: r[0], bypass: !!(r[1] & 1), c1: !!(r[1] & 2) };
    if (this.hasTuner && r.length >= 8) {   // protocol 17 (ettorebox beta 66): 6 bytes after all the others
      const t = r.slice(r.length - 6), chk = (v, c) => ({ verdict: INPUT_CHECK[v] || "quiet", change: c - 64 });
      p.battery = t[0] <= 100 ? t[0] : null;          // (%, null: no reading)
      p.usbPower = !!(t[1] & 1);
      p.inputCheck = { settings: chk(t[2], t[3]), preset: chk(t[4], t[5]) };
      r = r.slice(0, r.length - 6);
    }
    if (r.length >= 8) Object.assign(p, { peak: r[2], peakAll: r[3], xrun: r[4] | r[5] << 7, clip: r[6] | r[7] << 7 });   // v40.1
    if (r.length >= 12) Object.assign(p, { stackFree: (r[8] | r[9] << 7) * 4, irqStackFree: (r[10] | r[11] << 7) * 4 });
    // v40.2: then a count and that many 2-byte figures (the DSP profile, tools/dsp.mjs): the stack figures end before it
    const base = [12, 16].find((b) => r.length > b && r.length === b + 1 + 2 * r[b]);
    if ((base ?? r.length) >= 16) Object.assign(p, { bleHeapFree: (r[12] | r[13] << 7) * 4, bleTaskStackFree: (r[14] | r[15] << 7) * 4 });
    if (base) {                   // each block's share of an audio block's time (%), in the block order, then the NAM network's
      const f = [], n = this.info ? this.info.nblk : 12;
      for (let i = base + 1; i + 1 < r.length; i += 2) f.push(r[i] | r[i + 1] << 7);
      p.prof = f.slice(0, n); p.profNam = f[n];
    }
    return p;
  }
  // v37 (protocol 2): NAM models. list -> { nfact, nuser, models: [{ index, user, slot, used, name }] }
  get hasNam() { return !!(this.info && this.info.proto >= 2); }
  async namList() {
    const r = new Reader(await this.request(C.NAM_LIST));
    const nfact = r.b(), nuser = r.b(), models = [];
    for (let i = 0; i < nfact + nuser; i++) {
      const used = !!r.b(), name = r.s();
      models.push({ index: i, user: i >= nfact, slot: i - nfact, used, name });
    }
    return { nfact, nuser, models };
  }
  // a packed model (pxnam.js packModel) into user slot `slot`: pieces, then the flash write. rc 0 ok, 1 invalid, 2 flash
  async namUpload(slot, bytes, progress = () => {}) {
    if (bytes.length !== SLOT_BYTES) throw new Error("model: wrong size");
    const n = Math.ceil(bytes.length / NAM_CHUNK);
    for (let i = 0; i < n; i++) {
      const piece = bytes.slice(i * NAM_CHUNK, (i + 1) * NAM_CHUNK);
      const r = await this.request(C.NAM_WRITE, [i & 0x7F, i >> 7, ...pack7(piece)]);
      if (r[2]) throw new Error(`model: piece ${i} refused`);
      progress((i + 1) / (n + 1));
    }
    const rc = (await this.request(C.NAM_COMMIT, [slot], 6000))[1];
    progress(1);
    return rc;
  }
  async namErase(slot) { return (await this.request(C.NAM_ERASE, [slot], 6000))[1]; }
  // test build 40 (protocol 5): a user slot's name only, on the pedal (11 characters at most) -> rc (0 ok, 1 nothing to
  // rename, 2 flash)
  get hasNamRename() { return !!(this.info && this.info.proto >= 5); }
  async namRename(slot, name) {
    const b = [...String(name).slice(0, 11)].map((c) => c.charCodeAt(0) & 0x7F);
    return (await this.request(C.NAM_RENAME, [slot, ...b, 0], 6000))[1];
  }
  // protocol 16 (ettorebox beta 65): a user slot sent back as the pedal keeps it, the very bytes namUpload sends (pxnam.js
  // SLOT_BYTES: the header with its name, level trim and CRC, then the weights) -> Uint8Array, or null for an empty slot.
  // Checked here as the pedal checks a commit (pxnam.js slotOk); one that came out damaged is read once more from the start
  get hasNamRead() { return !!(this.info && this.info.proto >= 16); }
  // protocol 17 (ettorebox beta 66): the pedal's tuner (TUNER), its battery and input check (PING's last bytes), SETTINGS'
  // CHANNEL, SEND and CLOCK > TEMPO (MAP's last bytes). tuner(): read; tuner(true): open the pedal's own tuner page (its output
  // fades to silence while it is open, as on the pedal), tuner(false): close it. While the editor watches and the page is open
  // (from here or on the pedal) the pedal pushes each reading, about 20 a second, and once more as it closes: onTuner. The
  // reply goes to onTuner too (each frame says it all)
  // -> { rc (0 ok, 1 the pedal is on another page: not opened), open, muted, hz (0: no note), pushed (a push: rc 2 on the wire) }
  get hasTuner() { return !!(this.info && this.info.proto >= 17); }
  _tuner(r) {
    return { rc: r[0] === 2 ? 0 : r[0] | 0, open: !!r[1], muted: !!r[2], hz: ((r[3] | 0) | (r[4] | 0) << 7 | (r[5] | 0) << 14) / 100, pushed: r[0] === 2 };
  }
  async tuner(open) {
    const t = this._tuner(await this.request(C.TUNER, open === undefined ? [] : [open ? 1 : 0]));
    if (this.onTuner) { try { this.onTuner(t); } catch (_) { } }
    return t;
  }
  async namRead(slot, progress = () => {}) {
    const n = Math.ceil(SLOT_BYTES / NAM_CHUNK);
    for (let attempt = 0; attempt < 2; attempt++) {
      const out = new Uint8Array(SLOT_BYTES);
      let i = 0;
      for (; i < n; i++) {
        const r = await this.request(C.NAM_READ, [slot, i & 0x7F, i >> 7], i ? this.timeout : 3000);
        if (r[3]) { if (i === 0) return null; break; }           // (empty; or it emptied meanwhile: once more from the start)
        const want = Math.min(NAM_CHUNK, SLOT_BYTES - i * NAM_CHUNK), piece = unpack7(r.slice(4), want);
        if (piece.length !== want) break;
        out.set(piece, i * NAM_CHUNK);
        progress((i + 1) / n);
      }
      if (i === n && slotOk(out)) return out;
    }
    throw new Error(`the pedal sent capture U${String(slot + 1).padStart(2, "0")} back damaged`);
  }
  // v38 (protocol 3): cabinet IRs. list -> [{ slot, used, name }]
  get hasIr() { return !!(this.info && this.info.proto >= 3); }
  async irList() {
    const r = new Reader(await this.request(C.IR_LIST));
    const n = r.b(), out = [];
    for (let i = 0; i < n; i++) { const used = !!r.b(), name = r.s(); out.push({ slot: i, used, name }); }
    return out;
  }
  // a packed IR (pxir.js packIr) into slot `slot`: pieces, then the flash write. rc 0 ok, 1 invalid, 2 flash
  async irUpload(slot, bytes, progress = () => {}) {
    if (bytes.length !== IR_BYTES) throw new Error("IR: wrong size");
    const n = Math.ceil(bytes.length / IR_CHUNK);
    for (let i = 0; i < n; i++) {
      const piece = bytes.slice(i * IR_CHUNK, (i + 1) * IR_CHUNK);
      const r = await this.request(C.IR_WRITE, [i & 0x7F, i >> 7, ...pack7(piece)]);
      if (r[2]) throw new Error(`IR: piece ${i} refused`);
      progress((i + 1) / (n + 1));
    }
    const rc = (await this.request(C.IR_COMMIT, [slot], 6000))[1];
    progress(1);
    return rc;
  }
  async irErase(slot) { return (await this.request(C.IR_ERASE, [slot], 6000))[1]; }
  // v42 (protocol 4): USB AUDIO, the pedal as a USB sound card (docs/USB-AUDIO.md). usbAudio() reads the setting and
  // the streams; usbAudio(true / false) sets it first: the pedal then leaves USB for a second and comes back as a
  // device with or without the audio streams, so this connection ends (connect again after about 3 s).
  // -> { on, rc (0 ok, 1 not in this firmware, 2 flash), recording, flowing, playing, sounding, counts: {...} }
  get hasUsbAudio() { return !!(this.info && this.info.proto >= 4); }
  async usbAudio(on) {
    const r = await this.request(C.USB_AUDIO, on === undefined ? [] : [on ? 1 : 0], 3000);
    const n = r[3] || 0, v = [];
    for (let i = 0; i < n && 4 + 4 * i + 3 < r.length; i++) { const k = 4 + 4 * i; v.push(r[k] | r[k + 1] << 7 | r[k + 2] << 14 | r[k + 3] << 21); }
    const names = ["recStarts", "recPackets", "recFrames", "recEmpty", "recFull", "recNoPacket", "recStalls", "recLonger", "recShorter",
      "recFillLow", "recFillHigh", "playStarts", "playPackets", "playFrames", "playEmpty", "playFull", "blockTicks", "recSkipped", "playSkipped", "blockSwaps"];
    return { on: !!r[0], rc: r[1], recording: !!(r[2] & 1), flowing: !!(r[2] & 2), playing: !!(r[2] & 4), sounding: !!(r[2] & 8),
      counts: Object.fromEntries(names.map((k, i) => [k, v[i] ?? 0])) };
  }
  // the CAB USER IR type's IR texts name the slots, which change: always asked again (not cached)
  // test build 39 (protocol 5, the Bluetooth audio image): controls learned on the pedal (firmware/px_midi.h mid_map) and
  // SWITCH (CC 8..19 flip on every message: "each"), INPUT (-10..+10 dB), (test build 40) TAILS and BT POWER and (test build
  // 42) OUTPUT, (test build 43) USB audio's routing. pedalMap() reads them; setPedalMap(each, entries, inputDb, tails, btPower,
  // outMode, usb) writes all of them and the flash (the sound holds a moment, as a save). entries: PEDAL_MAP_N of { src, dst,
  // mode } or null; mode 0 press, 1 each, 2 value (docs/pxmidi.js). usb: { send (0 OUTPUT, 1 DI, 2 DI + OUT), ret (0 OUTPUT,
  // 1 INPUT, 2 + b before block b), cut (the guitar cut from there while the computer plays) }, null from a pedal before
  // test build 43 (and left as it is when null is written).
  // -> { rc (0 ok, 1 invalid, 2 flash), each, inputDb, tails, btPower, outMode, entries, usb, more }
  // Protocol 6 (test builds 46 to 49): more, after the routing: { tone: GUITAR TONE (0 NATURAL, 1 SMOOTH, 2 WARM, 3 WARMER,
  // 4 PUNCHY, 5 DARK, 6 DARKER, 7 MUDDY, 8 BRIGHT), pickup: PICKUP (0 SINGLE, 1 HUMBUCK, 2 P90), view: PLAY VIEW (0 CHAIN,
  // 1 SWITCHES, 2 SCENES), sceneWins: SCENE+SWITCH (false SWITCH WINS), feetPresets: SCENE FOOTSW (false SCENES), volAt (protocol
  // 7, test build 51): VOL PEDAL, where the expression pedal's volume acts (0 AT INPUT, 1 BEFORE DLY) }, null before.
  // Protocol 8 (ettorebox beta 53): eq, SETTINGS' EQ, { bass, mid, treble (dB), freq, width (indices) }, null from a pedal before
  get hasPedalLearn() { return !!(this.info && this.info.proto >= 5); }
  _map(r) {
    const q = new Reader(r), rc = q.b(), each = !!q.b(), inputDb = q.b() - 10, fl = q.b(), n = q.b(), entries = [];
    for (let i = 0; i < n; i++) { const on = q.b(), src = q.b(), dst = q.b(), mode = q.b(); entries.push(on ? { src, dst, mode } : null); }
    const ur = q.i < q.a.length ? q.b() : -1;   // (test build 43: after the entries)
    const tb = q.i < q.a.length ? q.b() : -1, vb = q.i < q.a.length ? q.b() : -1;   // (protocol 6: then two more)
    const eb = q.i + 5 <= q.a.length ? [q.b(), q.b(), q.b(), q.b(), q.b()] : null;   // (protocol 8, ettorebox beta 53: then the EQ)
    const mb = eb && q.i + 2 <= q.a.length ? [q.b(), q.b()] : null;   // (protocol 17, ettorebox beta 66: then CHANNEL, SEND, CLOCK)
    return { rc, each, inputDb, tails: !!(fl & 1), btPower: (fl >> 1) & 3, outMode: (fl >> 3) & 3, entries,
      usb: ur < 0 ? null : { send: ur & 3, cut: !!(ur & 4), ret: (ur >> 3) & 15 },
      more: tb < 0 || vb < 0 ? null : { tone: tb & 15, pickup: (tb >> 4) & 3, view: vb & 3, sceneWins: !!(vb & 4), feetPresets: !!(vb & 8), volAt: (vb >> 4) & 1 },
      eq: eb && { bass: eb[0] - 12, mid: eb[1] - 12, freq: eb[2], width: eb[3], treble: eb[4] - 12 },
      midi: mb && { chan: mb[0], send: !!(mb[1] & 1), clock: !!(mb[1] & 2) } };
  }
  async pedalMap() { return this._map(await this.request(C.MAP)); }
  // inputDb: SETTINGS' INPUT, -10..+10 dB (the guitar's level into the chain); tails: TAILS; btPower: 0 HIGH, 1 MID, 2 LOW;
  // outMode: OUTPUT, 0 MONO, 1 STEREO (DELAY's and REVERB's wet to the sides), 2 GTR+BASS (the guitar left, LOW OCTAVE's octave right)
  // more (protocol 6): as _map gives it; null leaves those settings as they are (the routing must then be sent too: usb)
  // eq (protocol 8, ettorebox beta 53): SETTINGS' EQ, as _map gives it, { bass, mid, treble: -12..+12 dB, freq: 0..15
  // (EQ_HZ's), width: 0..4 (VERY WIDE .. VERY NARROW) }; null leaves it as it is (usb and more must then be sent too)
  // midi (protocol 17, ettorebox beta 66): SETTINGS' { chan (0 OMNI, 1..16), send, clock (CLOCK > TEMPO) }, as _map gives it; null
  // leaves them as they are (usb, more and eq must then be sent too)
  async setPedalMap(each, entries, inputDb = 0, tails = false, btPower = 0, outMode = 0, usb = null, more = null, eq = null, midi = null) {
    const a = [1, each ? 1 : 0, Math.max(0, Math.min(20, Math.round(inputDb) + 10)),
      (tails ? 1 : 0) | (Math.max(0, Math.min(2, btPower | 0)) << 1) | (Math.max(0, Math.min(2, outMode | 0)) << 3)];
    for (const e of entries) a.push(...(e ? [1, e.src, e.dst, e.mode] : [0, 0, 0, 0]));
    if (usb) a.push((Math.max(0, Math.min(2, usb.send | 0))) | (usb.cut ? 4 : 0) | (Math.max(0, Math.min(13, usb.ret | 0)) << 3));
    if (usb && more) a.push(Math.max(0, Math.min(8, more.tone | 0)) | Math.max(0, Math.min(2, more.pickup | 0)) << 4,
      Math.max(0, Math.min(2, more.view | 0)) | (more.sceneWins ? 4 : 0) | (more.feetPresets ? 8 : 0) |
      (this.hasTwoJobs && more.volAt ? 16 : 0));   // (bit 4 only to protocol 7: a test build 50 pedal refuses it)
    const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v) || 0));
    if (usb && more && eq) a.push(cl(eq.bass, -12, 12) + 12, cl(eq.mid, -12, 12) + 12, cl(eq.freq, 0, 15), cl(eq.width, 0, 4), cl(eq.treble, -12, 12) + 12);
    if (usb && more && eq && midi && this.hasTuner) a.push(cl(midi.chan, 0, 16), (midi.send ? 1 : 0) | (midi.clock ? 2 : 0));
    return this._map(await this.request(C.MAP, a, 4000));
  }
  // protocol 6 (test builds 46 to 49): a preset's own controls learned on the pedal (firmware/px_midi.h mid_pl), which its rows
  // answer to before the ones above. presetMap(slot) reads them; presetPut(slot, e) learns one, in place of the preset's entry
  // for the same control or the same row; presetForget(slot, src) forgets one. Each writes the flash (as a save; an unsaved
  // sound stays as it is). An entry: { src, dst, mode, lo, hi, clo, chi } (docs/pxmidi.js). One entry a request: a request
  // over Bluetooth MIDI is 160 bytes at most
  // -> { rc (0 ok, 1 invalid, 2 flash, 3 no place left), slot, used (every preset's), places, entries }
  get hasPresetLearn() { return !!(this.info && this.info.proto >= 6 && this.info.proto < 10); }   // (protocol 10: none)
  // protocol 7 (test build 51): a preset's own pedal with two jobs (an entry's mode bit 6, docs/pxmidi.js PL_DUAL), and MAP's
  // VOL PEDAL (more.volAt)
  get hasTwoJobs() { return !!(this.info && this.info.proto >= 7); }
  // protocol 8 (test build 53): the GT page is the preset's input (its 4th setting: the guitar's tone + 10 x the pickup, 0 each
  // SETTINGS'; its 5th: INPUT, 0 SETTINGS', 1..21 -10..+10 dB), and each scene has a tone of its own (sceneTone)
  get hasInputPerPreset() { return !!(this.info && this.info.proto >= 8); }
  // protocol 9 (ettorebox beta 55): note values (syncTop), the tempo in STATE and the presets, TEMPO. tempo(): the one playing;
  // tempo(bpm, downbeat): set it (30..300, a tenth of a BPM), downbeat: the beat falls now (the TAP button)
  // -> { rc (0 ok, 1 out of range), tempo (BPM playing), own (the preset's as its slot keeps it, 0 none) }
  get hasTempo() { return !!(this.info && this.info.proto >= 9); }
  async tempo(bpm, downbeat) {
    const r = new Reader(await this.request(C.TEMPO, bpm === undefined ? [] : [...bpm10(bpm), downbeat ? 1 : 0]));
    const rc = r.b();
    return { rc, tempo: this._bpm(r), own: this._bpm(r) };
  }
  _pl(r) {
    const q = new Reader(r), rc = q.b(), slot = q.b(), used = q.b(), places = q.b(), n = q.b(), entries = [];
    for (let i = 0; i < n; i++) entries.push({ src: q.b(), dst: q.b(), mode: q.b(), lo: q.b(), hi: q.b(), clo: q.b(), chi: q.b() });
    return { rc, slot, used, places, entries };
  }
  async presetMap(slot) { return this._pl(await this.request(C.PL, [slot])); }
  async presetPut(slot, e) { return this._pl(await this.request(C.PL, [slot, 1, e.src, e.dst, e.mode, e.lo, e.hi, e.clo, e.chi], 4000)); }
  // hold (ettorebox beta 55, a fourth byte): true forgets only src's HOLD entry, false only its other one; left out, both. A
  // pedal before beta 55 has one entry a control and takes no fourth byte: leave it out there
  async presetForget(slot, src, hold) {
    return this._pl(await this.request(C.PL, [slot, 2, src, ...(hold === true ? [1] : hold === false ? [0] : [])], 4000));
  }
  // protocol 6 (test build 49): the playing preset's four scenes (firmware/px_midi.h px_sc), each the blocks it turns on (a
  // bit each, in the catalogue's block order). The scene playing is the blocks as they are now. Nothing here writes the
  // flash: SAVE keeps them with the sound, as on the pedal.
  // -> { rc (0 ok, 1 invalid), cur (the scene playing), set (the scenes stored, a bit each), masks [4], names [4] (test build
  //    50: each scene's name, up to 3 characters, 8 from protocol 11, "" none; null from a pedal before it), tones [4] (protocol 8: each scene's
  //    GUITAR TONE, 0 the preset's, 1..9 in the pedal's knob order; null before it), steps [4] (each scene's INPUT step over the
  //    patch's, 0..7: SCENE_STEPS_DB), saved: { cur, set, masks, names, tones, steps } (as
  //    saved with the preset) }
  get hasScenes() { return !!(this.info && this.info.proto >= 6); }
  // protocol 10 (ettorebox beta 56): each scene a whole sound and its own switches; GLOBALS, PATH, the boost; nothing learned
  get hasScenes10() { return !!(this.info && this.info.proto >= 10); }
  // protocol 12 (ettorebox beta 60): the Chocolate tells its long presses itself (GLOBALS' long numbers, scene 1-4); the pedal
  // reads only A-D, their long presses and the expression pedal from a controller, no number of its own
  get hasLong() { return !!(this.info && this.info.proto >= 12); }
  // protocol 13 (ettorebox beta 62): the base switches (GLOBALS' base, SETTINGS' BASE SWITCHES): each switch's and the pedal's job
  // in every preset, where a scene has none of its own; a switch's job of 4 bits (BOOST, NOTHING, a setting between two values);
  // the boost a job (GLOBALS' boost switch always 0)
  get hasBase() { return !!(this.info && this.info.proto >= 13); }
  // protocol 14 (ettorebox beta 63): GLOBALS' last byte: the Chocolate linked by Bluetooth (SETTINGS' CHOC BLUETOOTH, off at
  // first) and the buttons pressed twice for the previous and the next preset (DOUBLE TAP PREV and NEXT: 0 none, 1-4 A-D; none
  // at first)
  get hasChocLink() { return !!(this.info && this.info.proto >= 14); }
  // protocol 15 (ettorebox beta 64): GLOBALS' byte after that: the WAH SWEET SPOT, where along the pedal's travel the WAH played
  // by the expression pedal sweeps fastest (0 EVEN, the same all along; 20 to 80 in steps of 5: that percent of the travel)
  get hasWahSpot() { return !!(this.info && this.info.proto >= 15); }
  // protocol 11 (ettorebox beta 59): a scene's name of up to 8 characters (3 before)
  get sceneNameMax() { return this.info && this.info.proto >= 11 ? 8 : 3; }
  _sc(r) {
    const q = new Reader(r), rc = q.b();
    const one = () => { const cur = q.b(), set = q.b(), masks = []; for (let i = 0; i < 4; i++) masks.push(q.b() | q.b() << 7); return { cur, set, masks }; };
    const now = one(), saved = one();
    const names = () => {                       // (test build 50: after what 49 sent; 3 bytes a scene, a name ends at its first 0)
      if (q.i + 12 > q.a.length) return null;
      return Array.from({ length: 4 }, () => { const b = [q.b(), q.b(), q.b()], z = b.indexOf(0); return String.fromCharCode(...(z < 0 ? b : b.slice(0, z))); });
    };
    let nn = names(), sn = nn && names();
    const four = () => (q.i + 4 > q.a.length ? null : [q.b(), q.b(), q.b(), q.b()]);   // (protocol 8: after the names)
    const tn = nn && four(), ts = tn && four(), st = ts && four(), ss = st && four();   // (the tones, then the INPUT steps)
    let ten = null, sw4 = null;                                     // (protocol 10: the scenes' sounds and switches)
    if (ss && q.i + 1 + 4 * SCENE_SOUND + 4 * SCENE_SW <= q.a.length) {
      const flags = q.b(), sounds = [], switches = [];
      for (let n = 0; n < 4; n++) { const b = q.bytes(SCENE_SOUND); sounds.push(flags >> n & 1 || n === now.cur ? decodeSceneSound(b) : null); }
      for (let n = 0; n < 4; n++) { const b = q.bytes(SCENE_SW); switches.push(flags >> (4 + n) & 1 ? decodeSwitches(b) : null); if (n === 3) sw4 = b; }
      ten = { flags, sounds, switches };
    }
    if (ten && sn && q.i + 40 <= q.a.length) {        // (protocol 11: the names' characters 4 to 8, as they play and as saved)
      const more = (a) => a.map((s) => { const b = q.bytes(5), z = b.indexOf(0), t = String.fromCharCode(...(z < 0 ? b : b.slice(0, z)));
        return s.length === 3 ? s + t : s; });
      nn = more(nn); sn = more(sn);
      // (protocol 13: one byte more, the flags' bit 7, scene 4 having switches of its own: the 7-bit flags byte loses it)
      if (q.i < q.a.length && q.b() & 1) { ten.flags |= 0x80; ten.switches[3] = decodeSwitches(sw4); }
    }
    return { rc, ...now, names: nn, tones: tn, steps: st, ...(ten || {}), saved: { ...saved, names: sn, tones: ts, steps: ss } };
  }
  async scenes() { return this._sc(await this.request(C.SCENE)); }
  async sceneRecall(n) { return this._sc(await this.request(C.SCENE, [1, n])); }          // (as CC 65 + n)
  async sceneSet(n, mask) { return this._sc(await this.request(C.SCENE, [2, n, mask & 0x7F, (mask >> 7) & 0x1F])); }   // (stored; the
  // scene playing switches its blocks to it)
  async sceneForget(n) { return this._sc(await this.request(C.SCENE, [3, n])); }          // (it takes the blocks as they are when next recalled)
  // test build 50: scene n's name, as cleanSceneName leaves it, sceneNameMax characters at most ("" none: the pedal shows SCENE
  // n); a change until SAVE
  async sceneName(n, text) {
    const m = this.sceneNameMax, t = cleanSceneName(text, m);
    return this._sc(await this.request(C.SCENE, [4, n, ...Array.from({ length: m }, (_, i) => (i < t.length ? t.charCodeAt(i) : 0))]));
  }
  // protocol 8: scene n's own GUITAR TONE (0: the preset's, 1..9: BRIGHT, NATURAL, SMOOTH, WARM, WARMER, PUNCHY, DARK, DARKER,
  // MUDDY); a scene not stored is stored as things are. A change until SAVE
  async sceneTone(n, tone) { return this._sc(await this.request(C.SCENE, [5, n, Math.max(0, Math.min(9, tone | 0))])); }
  // protocol 8: scene n's INPUT step over the patch's INPUT (0 none, 1..7: SCENE_STEPS_DB); a change until SAVE
  async sceneStep(n, step) { return this._sc(await this.request(C.SCENE, [6, n, Math.max(0, Math.min(7, step | 0))])); }
  // protocol 10: scene n's whole sound ({ type, p } a block, the catalogue's order; GT's guitar input the preset's) and its
  // switches (decodeSwitches' shape); a change until SAVE, the scene playing's sound heard at once
  async sceneSound(n, sound) { return this._sc(await this.request(C.SCENE, [7, n, ...encodeSceneSound(sound)])); }
  async sceneSwitches(n, sw) { return this._sc(await this.request(C.SCENE, [8, n, ...encodeSwitches(sw)])); }
  // protocol 10: SETTINGS' controller and boost, the starting points, every preset's boost, the boost on (written to the flash)
  _globals(r) {
    const q = new Reader(r), rc = q.b(), off = (v) => (v === 127 ? null : v);
    const choc = [q.b(), q.b(), q.b(), q.b()].map(off), expCc = off(q.b()), expHeel = q.b(), expToe = q.b(), boostSw = q.b(), flags = q.b();
    const start = [q.b(), q.b(), q.b(), q.b()].map(off), boost = []; for (let i = 0; i < 52; i++) boost.push(q.b());
    const boostOn = !!q.b();
    // (protocol 12: the Chocolate's long presses, the numbers it sends for them; null where a pedal before it has none)
    const long = q.i + 4 <= q.a.length ? [q.b(), q.b(), q.b(), q.b()].map(off) : null;
    // (protocol 13: the base switches, a scene's table's shape (decodeSwitches); null where a pedal before it has none)
    const base = long && q.i + SCENE_SW <= q.a.length ? decodeSwitches(q.bytes(SCENE_SW)) : null;
    // (protocol 14: the Chocolate by Bluetooth, bit 0; the double taps' buttons, bits 1-3 and 4-6; null where a pedal before it
    // has none)
    const ctl = base && q.i < q.a.length ? q.b() : null, btn = (x) => (x <= 4 ? x : 0);
    const chocBt = ctl === null ? null : !!(ctl & 1);
    const twicePrev = ctl === null ? null : btn((ctl >> 1) & 7), twiceNext = ctl === null ? null : btn((ctl >> 4) & 7);
    // (protocol 15: the WAH SWEET SPOT, 0 EVEN or 20 to 80; null where a pedal before it has none)
    const ws = ctl !== null && q.i < q.a.length ? q.b() : null, wahSpot = ws === null ? null : wahSpotOk(ws) ? ws : 0;
    return { rc, choc, expCc, expHeel, expToe, boostSw, boostStays: !!(flags & 1), start, boostDb: boost.map((b) => (b ? b - 1 : 6)), boostRaw: boost, boostOn, long, base, chocBt, twicePrev, twiceNext, wahSpot };
  }
  async globals() { return this._globals(await this.request(C.GLOBALS)); }
  async boost(on) { return this._globals(await this.request(C.GLOBALS, [on ? 1 : 0])); }   // (the boost alone, nothing written)
  // (the long presses to a pedal of protocol 12 and up, the base switches after them to one of 13 and up, the Chocolate's byte
  // after those to one of 14 and up, the WAH SWEET SPOT after it to one of 15 and up: left out, the pedal keeps its own; a pedal
  // of 13 takes no boost switch, the boost a job of the base switches)
  async setGlobals(g) {
    const v = (x) => (x === null || x === undefined ? 127 : x & 127);
    const raw = g.boostRaw ? [...g.boostRaw] : g.boostDb.map((d) => (d === 6 ? 0 : 1 + d));
    const base = this.hasBase && g.base ? encodeSwitches(g.base) : [];
    const btn = (x) => (Number.isInteger(x) && x >= 0 && x <= 4 ? x : 0), tp = btn(g.twicePrev), tn = btn(g.twiceNext) === tp ? 0 : btn(g.twiceNext);
    const ctl = base.length && this.hasChocLink && typeof g.chocBt === "boolean" && typeof g.twicePrev === "number" && typeof g.twiceNext === "number"
      ? [(g.chocBt ? 1 : 0) | tp << 1 | tn << 4] : [];   // (the same button for both: the next's none, as the pedal does)
    // (a spot the pedal does not take, sent as it is: refused, as a heel past 100 is)
    const wah = ctl.length && this.hasWahSpot && Number.isInteger(g.wahSpot) ? [g.wahSpot & 127] : [];
    const tail = this.hasLong && g.long ? [...g.long.map(v), ...base, ...ctl, ...wah] : [];
    return this._globals(await this.request(C.GLOBALS, [...g.choc.map(v), v(g.expCc), g.expHeel & 127, g.expToe & 127, this.hasBase ? 0 : (g.boostSw | 0) & 127,
      g.boostStays ? 1 : 0, ...g.start.map(v), ...raw.map((b) => b & 127), g.boostOn ? 1 : 0, ...tail], 4000));
  }
  // protocol 10: the playing preset's parallel section, Helix's path B: split and merge (columns of the order, the merge one past
  // the last; null none), the blocks on path B, the two paths' levels (0 off, 1..37: -30..+6 dB, 31: 0 dB). A change until SAVE
  _path(r) {
    const q = new Reader(r), rc = q.b(), sp = q.b(), mg = q.b(), bm = q.b() | q.b() << 7, la = q.b(), lb = q.b();
    return { rc, split: sp === 127 ? null : sp, merge: mg === 127 ? null : mg, blocksB: bm, levelA: la, levelB: lb };
  }
  async path() { return this._path(await this.request(C.PATH)); }
  async setPath(p) {
    return this._path(await this.request(C.PATH, p.split === null ? [127, 127, 0, 0, 31, 31]
      : [p.split, p.merge, p.blocksB & 127, (p.blocksB >> 7) & 31, p.levelA, p.levelB]));
  }
  // protocol 10: all a SAVE keeps of the preset playing, as it plays: its sound, its scenes (each one's blocks, tone, INPUT
  // step, name, sound and switches; the one playing), path B, its boost's amount. putWhole puts it back on the preset playing
  // (SAVE then writes it into a slot; the boost's amount is GLOBALS'). Moving a preset uses them (docs/edpresets.js)
  async wholeOf() {
    const st = await this.state(), sc = await this.scenes(), path = await this.path();
    return { preset: st.preset, boostDb: st.boost ? st.boost.db : 6, sc, path };
  }
  async putWhole(w) {
    const sc = w.sc;
    let now = await this.scenes();
    if (now.cur !== sc.cur) now = await this.sceneRecall(sc.cur);   // (the scene playing first: a recall stores the one left)
    for (let n = 0; n < 4; n++) now = await this.sceneForget(n);   // (none stored, no sound or switches of their own)
    await this.put(w.preset);
    for (let n = 0; n < 4; n++) {
      if (sc.names && sc.names[n] !== now.names[n]) await this.sceneName(n, sc.names[n]);
      if (sc.set >> n & 1) {
        await this.sceneSet(n, sc.masks[n] & 0xFFF);
        if (sc.tones && sc.tones[n]) await this.sceneTone(n, sc.tones[n]);
        if (sc.steps && sc.steps[n]) await this.sceneStep(n, sc.steps[n]);
        if (sc.sounds && sc.sounds[n] && n !== sc.cur) await this.sceneSound(n, sc.sounds[n]);
      }
      if (sc.switches && sc.switches[n]) await this.sceneSwitches(n, sc.switches[n]);
    }
    const p = w.path;
    return this.setPath(p && p.split !== null ? p : { split: null });
  }
  async irTexts() {
    const b = this.cat.blocks.findIndex((x) => x.label === "CAB");
    const t = b < 0 ? -1 : this.cat.blocks[b].types.findIndex((x) => x && x.name === "USER IR");
    if (t < 0) return;
    const q = new Reader(await this.request(C.TEXTS, [b, t, 0]));
    q.b(); q.b(); q.b();
    const texts = []; for (let v = 0; v <= 100; v++) texts.push(q.s());
    this.cat.blocks[b].types[t].params[0].texts = texts;
  }
}

// ---- protocol 10 (ettorebox beta 56): a scene's sound and its switches ----
export const SCENE_SOUND = 72, SCENE_SW = 24;
export const SW_NAMES = ["FOOT L", "FOOT R", "CHOC A", "CHOC B", "CHOC C", "CHOC D"];
// a switch's job (HOLD: protocol 11; BOOST, NOTHING and SETTING, the block's setting k = job - J.SET between a, pressed, and b,
// pressed again: protocol 13). NONE: a scene's, the base's job (firmware/px_midi.h px_sw_at); the base's, nothing. NOTHING: a
// scene's, nothing over the base's
export const J = { NONE: 0, ON: 1, AB: 2, SCENE: 3, TAP: 4, NEXT: 5, PREV: 6, HOLD: 7, BOOST: 8, NOTHING: 9, SET: 10 };
export const SW_JOBS = ["NONE", "ON/OFF", "A/B", "SCENE", "TAP", "NEXT", "PREV", "HOLD", "BOOST", "NOTHING", "SET 1", "SET 2", "SET 3", "SET 4", "SET 5"];
export const EXP_JOBS = ["AUTO", "NONE", "SETTING"];   // (AUTO: a scene's, the base's; the base's, the pedal's own)
export function decodeSceneSound(b) { return Array.from({ length: 12 }, (_, i) => ({ type: b[i * 6], p: b.slice(i * 6 + 1, i * 6 + 6) })); }
export function encodeSceneSound(s) { return s.flatMap((x) => [x.type & 127, ...x.p.map((v) => v & 127)]); }
// (protocol 13: a job's fourth bit is bit i of byte 22, firmware/px_editor.h ed_sw_byte; 0 from a pedal before it)
export function decodeSwitches(b) {
  const sw = [];
  for (let i = 0; i < 6; i++) { const j = (b[3 * i] >> 4 & 7) | (b[22] >> i & 1) << 3; sw.push({ job: j, block: b[3 * i] & 15, a: b[3 * i + 1], b: b[3 * i + 2] }); }
  const e = 18;
  return { sw, exp: { job: b[e] >> 4 & 3, block: b[e] & 15, k: b[e + 1] & 7, dual: !!(b[e + 1] & 0x40), heel: b[e + 2], toe: b[e + 3] } };
}
export function encodeSwitches(x) {
  const out = [];
  let ext = 0;
  for (let i = 0; i < 6; i++) {
    const s = x.sw[i] || { job: 0, block: 0, a: 0, b: 0 }, j = s.job | 0;
    out.push((j & 7) << 4 | (s.block & 15), (s.a | 0) & 127, (s.b | 0) & 127);
    ext |= (j >> 3 & 1) << i;
  }
  const e = x.exp;
  out.push((e.job & 3) << 4 | (e.block & 15), (e.k & 7) | (e.dual ? 0x40 : 0), e.heel & 127, e.toe & 127);
  out.push(ext, 0);                                             // (byte 22: the jobs' fourth bits, protocol 13; 23 spare)
  return out;
}

// ---- preset files (JSON, blocks and types by name) ----
export function presetToJSON(q, cat, slot) {
  return {
    slot: slot === undefined ? undefined : slot + 1,
    v: 36,                                                       // v36 (preset LEVEL); v35 scales (delay TIME up to 2 s)
    name: q.name,
    tempo: validBpm(q.tempo) ? q.tempo : undefined,               // (ettorebox beta 55: its own tempo, BPM)
    blocks: cat.blocks.map((b, i) => ({ block: b.label, on: !!q.on[i], type: b.types[q.type[i]] ? b.types[q.type[i]].name : q.type[i], params: [...q.p[i]] })),
    order: q.order.map((i) => cat.blocks[i] ? cat.blocks[i].label : i),
  };
}
export function filePresets(presets) { return { format: "openpocket-presets", version: 1, presets }; }

// v34: amps, drives and cabs were replaced by fitted models (docs/FITTED-MODELS.md); a preset file from v32 / v33
// names the old types: each one -> the nearest new type, the same choice the pedal makes for its saved presets (px_type_v34)
export const V33_TYPES = {"AMP": {"TWIN CLEAN": "TWIN", "DELUXE 65": "TWIN", "PRINCETONE": "TWIN", "TWEED 59": "SHIRLEY", "TWEED CHAMP": "AC15 TB", "AC 30 TB": "AC15 TB", "AC 15": "AC15 TB", "JTM 45": "SHIRLEY", "PLEXI 68": "SHIRLEY", "BRIT 800": "JCM900", "BRIT JVM": "JCM2000", "HIWATT DR": "JCM900", "ORANGE 120": "JCM2000", "CHIME 30": "AC15 TB", "ODS LEAD": "MARK IV", "SLO 100": "PRO MOD", "MARK IIC+": "MARK IV", "RECTIFIED": "5150", "5150 LEAD": "5150", "5150 III": "5150", "ECSTASY": "PRO MOD", "BE LEAD": "PRO MOD", "UBER VH4": "5150", "EURO BALL": "5150", "REVV GEN": "5150", "JC CLEAN": "TWIN", "SUPRO 64": "AC15 TB", "TWO-ROCK": "TWIN", "SVT BASS": "TWIN"}, "DRV": {"TS 808": "TS9", "TS 9": "TS9", "SD-1 OD": "TS9", "KLONE": "KLON", "BD BLUES": "KLON", "OCD DRIVE": "M77 OD", "RAT DIST": "SWEDE HM-2", "DS-1 DIST": "SWEDE HM-2", "DIST PLUS": "M77 OD", "BLUESBREAKER": "KLON", "KING OF TONE": "KLON", "TIMMY": "KLON", "ZEN DRIVE": "TS9", "MUFF PI": "M77 OD", "RAMS HEAD": "M77 OD", "GREEN RUSSIAN": "M77 OD", "FACE GERMAN.": "M77 OD", "FACE SILICON": "M77 OD", "BENDER MK2": "M77 OD", "OCTAFUZZ": "M77 OD", "FUZZ FACTORY": "M77 OD", "TREBLE BOOST": "M77 OD", "EP BOOST": "KLON", "METAL ZONE": "SWEDE HM-2", "PRECISION": "TS9", "BASS DI 7K": "KLON"}, "CAB": {"1x10 OPEN": "1x12 US OPEN", "2x10 VIBRO": "1x12 US OPEN", "2x12 BRIT": "4x12 GREEN", "4x10 TWEED": "1x12 US OPEN", "4x12 H30": "4x12 V30", "1x15 OPEN": "1x12 US OPEN", "8x10 BASS": "4x12 V30", "4x10 HORN": "1x12 US OPEN"}};

// v35: delay TIME 20..1000 ms in 100 steps became 20..1000 ms in 80 steps, then up to 2 s (px_dly_time_v35)
export const dlyTimeV35 = (v) => Math.min(80, Math.floor(v * (9.8 / 12.25) + 0.5));

// ettorebox beta 57: the Bluetooth image has no fitted amp (their names are empty in its catalogue). A file's fitted amp, or a
// v32/v33 one through its v34 name, becomes the NAM amp on the player's first profile with its GAIN, BASS, MID and TREBLE, as
// the pedal turns a saved one (engine/px_dsp.c px_amp_fix): a fitted amp's settings are GAIN, BASS, MID, TREBLE, PRESENCE, a
// NAM one's MODEL, GAIN, BASS, MID, TREBLE
export const FITTED_AMPS = ["TWIN", "AC15 TB", "JCM900", "JCM2000", "MARK IV", "SHIRLEY", "PRO MOD", "5150"];

// a preset from its JSON; problems (unknown block or type) are listed, the rest still comes through. nam: the pedal's NAM
// places ({ base, n }, docs/pxlib.js slotRef), for a fitted amp turned into a NAM one
export function presetFromJSON(o, cat, base, nam) {
  const q = clonePreset(base), warn = [];
  q.name = cleanName(o.name || q.name);
  q.tempo = validBpm(Number(o.tempo)) ? Math.round(Number(o.tempo)) : 0;   // (beta 55: its own tempo, else none)
  const byLabel = new Map(cat.blocks.map((b, i) => [b.label, i]));
  for (const ob of Array.isArray(o.blocks) ? o.blocks : []) {
    const i = byLabel.get(ob.block);
    if (i === undefined) { warn.push(`unknown block ${ob.block}`); continue; }
    q.on[i] = ob.on ? 1 : 0;
    let t = typeof ob.type === "number" ? ob.type : cat.blocks[i].types.findIndex((x) => x.name && x.name === ob.type);
    const moved = typeof ob.type === "string" && t < 0 && V33_TYPES[ob.block] && V33_TYPES[ob.block][ob.type];
    if (moved) {
      t = cat.blocks[i].types.findIndex((x) => x.name && x.name === moved);
      if (t >= 0) warn.push(`${ob.block}: ${ob.type} (before v34) -> ${moved}`);
    }
    const namT = ob.block === "AMP" && t < 0 && FITTED_AMPS.includes(moved || ob.type) ? cat.blocks[i].types.findIndex((x) => x.name === "NAM") : -1;
    if (namT >= 0) {                                               // (beta 57: a fitted amp, on a pedal without them)
      const g = Array.isArray(ob.params) ? ob.params : [];
      q.p[i][0] = nam ? indexKnob(nam.base, nam.n) : base.type[i] === namT ? base.p[i][0] : 0;
      for (let k = 0; k < 4; k++) { const v = Number(g[k]); if (Number.isFinite(v)) q.p[i][k + 1] = Math.max(0, Math.min(100, Math.round(v))); }
      q.type[i] = namT;
      warn.push(`AMP: ${ob.type} is not in this firmware -> NAM on ${nam ? "your first profile" : "the profile it had"}, the same GAIN, BASS, MID, TREBLE`);
      continue;
    }
    if (t < 0 || t >= cat.blocks[i].types.length) { warn.push(`${ob.block}: unknown type ${ob.type}`); t = q.type[i]; }
    q.type[i] = t;
    if (Array.isArray(ob.params)) for (let k = 0; k < q.p[i].length; k++) {
      const v = Number(ob.params[k]);
      if (Number.isFinite(v)) q.p[i][k] = Math.max(0, Math.min(syncTop(i, t, k), Math.round(v)));   // (beta 55: a note value kept)
    }
    if (!(o.v >= 36) && ob.block === "GT") q.p[i][2] = 50;           // before v36: no preset LEVEL (0 dB)
    if (!(o.v >= 35) && ob.block === "DLY" && cat.blocks[i].types[q.type[i]] && cat.blocks[i].types[q.type[i]].name !== "REVERSE") {
      const old = q.p[i][0], now = dlyTimeV35(old);                // a file from before v35: TIME was 20..1000 ms
      if (now !== old) { q.p[i][0] = now; warn.push(`DLY: TIME ${old} (before v35) -> ${now}, same delay`); }
    }
  }
  if (Array.isArray(o.order)) {
    const ord = o.order.map((l) => typeof l === "number" ? l : byLabel.get(l));
    if (ord.length === q.order.length && new Set(ord).size === ord.length && ord.every((x) => x !== undefined && x >= 0 && x < q.order.length)) q.order = ord;
    else warn.push("block order not usable: default order kept");
  }
  return { preset: q, warn };
}
export function parsePresetFile(text) {
  const o = JSON.parse(text);
  if (o && o.format === "openpocket-presets" && Array.isArray(o.presets)) return o.presets;
  if (o && Array.isArray(o.blocks)) return [o];                // a bare preset
  throw fail("format", "not an OpenPocket preset file");
}
