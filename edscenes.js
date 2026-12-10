// SPDX-License-Identifier: GPL-3.0-only
// OpenPocket web editor: the preset's scenes (editor protocol 6, the Bluetooth audio image's test build 49; docs/MIDI.md,
// "Scenes"). Four sets of blocks on and off a preset; recalling one switches the blocks to it, as CC 65 to 68 and the
// footswitches do on the pedal. The scene playing is the blocks as they are now: switching a block changes it, as on the
// pedal. Another scene's blocks are set here directly. SAVE keeps them with the sound; recalling one is no change. Since test
// build 50 a scene has a name of up to 3 characters (8 from ettorebox beta 59, protocol 11), typed here only: the pedal shows it
// in place of SCENE n. Since test build
// 53 (protocol 8) a guitar tone of its own, over the preset's (the GT page's GTR TONE, else the SETTINGS page's). Since ettorebox
// beta 56 (protocol 10) a scene is a whole sound, each block's model and settings too, and it has its own switches: what the
// pedal's FOOT L and FOOT R (in PLAY's SWITCHES view), the Chocolate's A to D and the expression pedal do while it plays.
// Since ettorebox beta 62 (protocol 13) there are base switches, the same table for every preset (the MIDI section's Base
// switches, the pedal's SETTINGS BASE SWITCHES): a scene's switch on BASE does the base's job, and a scene without switches of
// its own does all of the base's. The jobs BOOST, NOTHING (over the base's) and a setting between two values are new there.

import { app, $, h, fill, on, emit, blk, say, shownTypes } from "./edcore.js";
import { setOn } from "./edsound.js";
import { refreshState } from "./edpresets.js";
import { cleanSceneName, TONES, SCENE_STEPS_DB, J } from "./pxedit.js";
import { dualDefault } from "./pxmidi.js";
import { globalsNow, saveGlobals } from "./edmidi.js";

const N = 4;
let sc = null;          // the pedal's scenes (pxedit.js scenes()), or null: none in this pedal (or not read yet)
let slot = -1;          // the preset they were read for
let open = false;       // the grid shown
let busy = false;

async function load() {
  sc = null;
  slot = app.st ? app.st.slot : -1;
  if (app.conn === "ready" && app.ed && app.ed.hasScenes && app.st) {
    try { sc = await app.ed.scenes(); } catch (_) { sc = null; }
  }
  render();
}
async function change(fn) {
  if (busy) return;
  busy = true;
  try {
    const r = await fn();
    if (r.rc === 0) sc = r; else say("The pedal refused it.", "err");
    await refreshState();                          // (the blocks, and whether the preset differs from its saved one)
  } catch (e) { say(`Not changed: ${e.message}`, "err"); }
  finally { busy = false; render(); }
}
const stored = (n) => !!((sc.set >> n) & 1);
const title = (n) => (sc.names && sc.names[n]) || `Scene ${n + 1}`;   // (as the pedal shows it: its name, else SCENE n)
const nowMask = () => app.st.preset.on.reduce((m, v, b) => m | (v ? 1 << b : 0), 0);
const maskOf = (n) => (n === sc.cur ? nowMask() : sc.masks[n]);   // (the scene playing: the blocks as they are)
function toggle(n, b) {
  if (n === sc.cur) { setOn(b, !app.st.preset.on[b]); return; }   // (the scene playing keeps what is switched)
  change(() => app.ed.sceneSet(n, maskOf(n) ^ (1 << b)));
}

// ---- protocol 10 (ettorebox beta 56): a scene's sound and its switches ----
const has10 = () => !!(sc && sc.sounds && app.ed && app.ed.hasScenes10);
// the sound playing as a scene keeps it: each block's model and five settings (GT's guitar input is the preset's: 0)
function soundNow() {
  const p = app.st.preset;
  return app.cat.blocks.map((B, b) => ({ type: p.type[b], p: p.p[b].map((v, k) => (B.label === "GT" && k >= 3 ? 0 : v)) }));
}
const soundOf = (n) => (n === BASE || n === sc.cur ? soundNow() : sc.sounds[n]);   // (null: none kept, it takes the sound as it is;
                                                                                   // the base's: the sound playing, as on the pedal)
const typeIn = (n, b) => { const s = soundOf(n), t = s ? s[b].type : app.st.preset.type[b]; return blk(b).types[t] || blk(b).types[0]; };
const scShort = (n) => (sc.names && sc.names[n]) || `SC ${n + 1}`;
export const SW_LABEL = ["FOOT L", "FOOT R", "A", "B", "C", "D"];
const SW_LONG = ["The pedal's left footswitch", "The pedal's right footswitch", "The Chocolate's A", "The Chocolate's B", "The Chocolate's C", "The Chocolate's D"];
const NONE = { short: "—", long: "Nothing" };
// (protocol 13) the base switches: openSwitch's scene BASE is them; hasBase, the pedal has them
export const BASE = "base";
const hasBase = () => !!(app.ed && app.ed.hasBase);
const baseNow = () => { const g = globalsNow(); return g && g.base ? g.base : null; };
const tableOf = (n) => (n === BASE ? baseNow() : (sc.switches && sc.switches[n]) || null);
const emptyTable = () => ({ sw: Array.from({ length: 6 }, () => ({ job: 0, block: 0, a: 0, b: 0 })), exp: { job: 0, block: 0, k: 0, dual: false, heel: 0, toe: 100 } });
const isBoost = (i) => { const g = globalsNow(); return !hasBase() && !!g && g.boostSw === i + 1; };   // (before protocol 13: the boost's switch)
const typeName = (b, t) => (blk(b).types[t] ? blk(b).types[t].name : "?");
// switch i (0..5) in scene n (BASE: the base's), in words: short for a tile, long for a list; base: the base's job, the scene
// having none of its own there (protocol 13)
export function switchWords(n, i) {
  if (!sc && n !== BASE) return NONE;
  if (isBoost(i)) return { short: "BOOST", long: "The boost, in every preset and scene (the MIDI section's Controller)", boost: true };
  const t = tableOf(n), s = t && t.sw[i];
  if (n !== BASE && hasBase() && (!s || s.job === J.NONE)) {
    const x = baseNow(), w = x ? entryWords(x.sw[i], n) : { short: "BASE", long: "The base's" };
    return { ...w, base: true, long: `${w.long} (the base's, in every preset)` };
  }
  return s ? entryWords(s, n) : NONE;
}
function entryWords(s, n) {
  const B = s.block < app.cat.blocks.length ? blk(s.block) : null;
  if (s.job === J.ON && B) return { short: B.label, long: `${B.name} on / off`, b: s.block };
  if (s.job === J.AB && B) return { short: `${B.label} A/B`, long: `${B.name}: ${typeName(s.block, s.a)} / ${typeName(s.block, s.b)}`, b: s.block, ab: true };
  if (s.job === J.SCENE && s.a < N && sc) return { short: scShort(s.a), long: title(s.a), scene: s.a };
  if (s.job === J.TAP) return { short: "TAP", long: "Tap tempo" };
  if (s.job === J.NEXT) return { short: "NEXT", long: "Next preset" };
  if (s.job === J.PREV) return { short: "PREV", long: "Previous preset" };
  if (s.job === J.HOLD && B) return { short: `${B.label} HOLD`, long: `${B.name} while held`, b: s.block };   // (protocol 11)
  if (s.job === J.BOOST) return { short: "BOOST", long: "The boost (each preset's amount: the MIDI section)", boost: true };   // (protocol 13)
  if (s.job >= J.SET && s.job < J.SET + 5 && B) {                  // (protocol 13: a setting between two values)
    const k = s.job - J.SET, P = typeIn(n, s.block).params[k];
    return { short: `${B.label} ${P ? P.name : `SET ${k + 1}`}`, b: s.block, k, on: s.a, set: true,
      long: `${B.name} · ${P ? P.name : `setting ${k + 1}`}: ${valText(P, s.a)} pressed, ${valText(P, s.b)} pressed again` };
  }
  if (s.job === J.NOTHING) return { ...NONE, long: "Nothing (not the base's)", job: "none" };
  return NONE;
}
const valText = (P, v) => (P && P.texts && P.texts[v]) || String(v);
const AUTO = { short: "AUTO", long: "The pedal's own: a WHAMMY that is on, else a WAH or AUTO WAH that is on, else VOLUME", job: "auto" };
// the expression pedal in scene n (BASE: the base's), in words; base: the base's, the scene's AUTO (protocol 13)
export function expWords(n) {
  const t = (sc || n === BASE) && tableOf(n), e = t ? t.exp : null;
  if (n !== BASE && hasBase() && (!e || e.job === 0)) {
    const x = baseNow(), w = x ? expEntryWords(x.exp, n) : AUTO;
    return { ...w, base: true, long: `${w.long} (the base's, in every preset)` };
  }
  return expEntryWords(e, n);
}
function expEntryWords(e, n) {
  if (e && e.job === 1) return { ...NONE, job: "none" };
  if (e && e.job === 2 && e.block < app.cat.blocks.length) {
    const B = blk(e.block), P = typeIn(n, e.block).params[e.k];
    return { short: `${B.label} ${P ? P.name : ""}${e.dual ? " +VOL" : ""}`, job: "set", b: e.block, k: e.k, dual: e.dual,
      long: `${B.name} · ${P ? P.name : `setting ${e.k + 1}`}, heel ${valText(P, e.heel)}, toe ${valText(P, e.toe)}${e.dual ? `; VOLUME while ${B.label} is off` : ""}` };
  }
  return AUTO;
}
// a change to scene n's switches (BASE: the base's, written to the pedal at once); row (0..5, "exp"): with "every scene" ticked,
// that row as scene n has it in the others too (the pedal's FOR THIS PRESET), a scene without its own taking the base's elsewhere
function putSwitches(n, edit, row) {
  const t = structuredClone(tableOf(n) || emptyTable());
  edit(t);
  if (n === BASE) return saveGlobals({ base: t });               // (it says "globals": drawn again)
  if (!swAll || row === undefined) return change(() => app.ed.sceneSwitches(n, t));
  return change(async () => {
    let r = await app.ed.sceneSwitches(n, t);
    for (let m = 0; m < N && r.rc === 0; m++) {
      if (m === n) continue;
      const u = structuredClone((r.switches && r.switches[m]) || emptyTable());
      if (row === "exp") u.exp = structuredClone(t.exp); else u.sw[row] = { ...t.sw[row] };
      r = await app.ed.sceneSwitches(m, u);
    }
    return r;
  });
}

// a switch's job in a scene, in a dialog (here, on a phone's scene, on the LIVE page; protocol 13: the MIDI section's base
// switches, scene BASE): what (0..5 a switch, "exp" the pedal). swAll: a change in every scene of the preset (the pedal's FOR
// THIS PRESET), ticked at first in a preset without scenes, as there
let swDlg = null, swAt = null, swAll = false;
export function openSwitch(n, what) {
  if (n === BASE ? !hasBase() || !baseNow() || !app.st : !sc || !has10()) return;
  swAt = { n, what };
  swAll = n !== BASE && hasBase() && sc.set === 0;
  if (!swDlg) {
    swDlg = h("dialog", { class: "dlg ph-scdlg sw-dlg", "aria-label": "A switch's job" });
    swDlg.addEventListener("click", (e) => { if (e.target === swDlg) swDlg.close(); });
    document.body.append(swDlg);
  }
  drawSwitch();
  if (!swDlg.open) swDlg.showModal();
}
const where = (n) => (n === BASE ? "the base switches" : title(n));
function drawSwitch() {
  if (!swDlg || !swAt || !app.st) return;
  const { n, what } = swAt, isExp = what === "exp", g = globalsNow(), isBase = n === BASE;
  if (isBase ? !baseNow() : !sc) return;
  const head = h("div", { class: "ph-dh" }, h("h2", { text: `${isExp ? "Expression pedal" : SW_LABEL[what]} · ${isBase ? "Base switches" : title(n)}` }),
    h("button", { type: "button", class: "btn primary small", text: "Done", onclick: () => swDlg.close() }));
  const body = h("div", { class: "dlg-body" });
  const num = isExp ? (g ? g.expCc : 117) : what >= 2 ? (g ? g.choc[what - 2] : what - 1) : undefined;
  const scn = (k) => (isBase ? `scene ${k + 1}` : title(k));
  body.append(h("p", { class: "dim small", text: isExp ? `It sends ${num === null ? "nothing (EXP CC is OFF)" : `CC ${num}`}: the MIDI section's Controller, or SETTINGS' EXP CC.`
    : what >= 2 ? (app.ed && app.ed.hasLong
      ? `${SW_LONG[what]}, ${num === null ? "OFF (no number)" : `CC ${num}`}. A press does its job here, at once; its long press recalls ${scn(what - 2)} in every preset.`
      : `${SW_LONG[what]}, ${num === null ? "OFF (no number)" : `CC ${num}`}. Held 0.6 s it recalls ${scn(what - 2)} in every preset; a tap does its job here, when it is let go.`)
    : hasBase() ? `${SW_LONG[what]}: its job in STOMP (both footswitches let go at once change the mode). In PRESETS it steps the presets.`
    : `${SW_LONG[what]}, in PLAY's SWITCHES view.` }));
  if (!isExp && isBoost(what)) body.append(h("p", { class: "lv-warn", text: "This switch is the boost's (the MIDI section's Controller, SETTINGS' BOOST SWITCH): the boost wins over its job below." }));
  if (!isBase && hasBase()) {
    const all = h("input", { type: "checkbox", checked: swAll, onchange: () => { swAll = all.checked; } });
    body.append(h("label", { class: "tick sw-all" }, all, " Change it in every scene of this preset"));
  }
  if (isExp) expRows(body, n); else swRows(body, n, what);
  body.append(h("p", { class: "dim small", text: isBase ? "The base switches are the same in every preset: written to the pedal at once, as its SETTINGS' BASE SWITCHES. A scene's switch on Base does the base's job."
    : "A change is the scene's until SAVE, as on the pedal's SWITCHES page." }));
  fill(swDlg, head, body);
}
function swRows(body, n, i) {
  const order = app.st.preset.order, t = tableOf(n), s = (t && t.sw[i]) || { job: 0, block: 0, a: 0, b: 0 };
  const b13 = hasBase(), inherit = b13 && n !== BASE, x0 = baseNow();   // (protocol 13: a scene's switch can be the base's)
  const key = s.job === J.NONE ? (inherit ? "base" : "nothing") : s.job === J.ON ? `on:${s.block}` : s.job === J.AB ? `ab:${s.block}` :
    s.job === J.SCENE ? `scene:${s.a}` : s.job === J.TAP ? "tap" : s.job === J.NEXT ? "next" : s.job === J.PREV ? "prev" : s.job === J.HOLD ? `hold:${s.block}` :
    s.job === J.BOOST ? "boost" : s.job >= J.SET ? `set:${s.block}:${s.job - J.SET}` : "nothing";
  const valueNow = (b, k) => { const x = soundOf(n), v = x ? x[b].p[k] : app.st.preset.p[b][k]; return Math.min(100, v | 0); };
  const pick = h("select", { "aria-label": `${SW_LABEL[i]} in ${where(n)}`, onchange: () => {
    const [k, a, c] = pick.value.split(":"), b = +a;
    putSwitches(n, (x) => {
      if (k === "on") x.sw[i] = { job: J.ON, block: b, a: 0, b: 0 };
      else if (k === "ab") { const v = shownTypes(b), ta = Math.max(0, blk(b).types.indexOf(typeIn(n, b))), at = Math.max(0, v.indexOf(ta)); x.sw[i] = { job: J.AB, block: b, a: ta, b: v[(at + 1) % v.length] }; }
      else if (k === "scene") x.sw[i] = { job: J.SCENE, block: 0, a: b, b: 0 };
      else if (k === "hold") x.sw[i] = { job: J.HOLD, block: b, a: 0, b: 0 };
      // (a setting: OFF where it is now, ON 20 from it, as the pedal sets it)
      else if (k === "set") { const kk = +c, v = valueNow(b, kk); x.sw[i] = { job: J.SET + kk, block: b, a: v <= 80 ? v + 20 : v - 20, b: v }; }
      else if (k === "nothing") x.sw[i] = { job: inherit ? J.NOTHING : J.NONE, block: 0, a: 0, b: 0 };
      else x.sw[i] = { job: { boost: J.BOOST, tap: J.TAP, next: J.NEXT, prev: J.PREV }[k] || J.NONE, block: 0, a: 0, b: 0 };
    }, i);
  } },
    inherit && h("option", { value: "base", text: `Base: ${x0 ? entryWords(x0.sw[i], n).long : "the base's"}` }),
    h("option", { value: "nothing", text: "Nothing" }),
    b13 && h("option", { value: "boost", text: "Boost" }),
    h("optgroup", { label: "A block on / off" }, order.map((b) => h("option", { value: `on:${b}`, text: `${blk(b).name} on / off` }))),
    b13 && h("optgroup", { label: "A setting between two values" }, order.filter((b) => blk(b).label !== "GT").flatMap((b) =>
      typeIn(n, b).params.slice(0, 5).map((P, k) => h("option", { value: `set:${b}:${k}`, text: `${blk(b).label} · ${P.name}` })))),
    app.ed.info.proto >= 11 && h("optgroup", { label: "A block while held (on if it is off)" }, order.map((b) => h("option", { value: `hold:${b}`, text: `${blk(b).name} while held` }))),
    h("optgroup", { label: "A block's two models in turn" }, order.filter((b) => shownTypes(b).length > 1).map((b) => h("option", { value: `ab:${b}`, text: `${blk(b).name}: two models` }))),
    h("optgroup", { label: "A scene" }, Array.from({ length: N }, (_, k) => h("option", { value: `scene:${k}`, text: n === BASE ? `Scene ${k + 1}` : title(k) }))),
    h("optgroup", { label: "Tempo and presets" }, h("option", { value: "tap", text: "Tap tempo" }), h("option", { value: "next", text: "Next preset" }), h("option", { value: "prev", text: "Previous preset" })));
  pick.value = key;
  if (pick.value !== key) { pick.prepend(h("option", { value: key, text: entryWords(s, n).long })); pick.value = key; }
  body.append(h("label", { class: "sc-row" }, h("span", { text: "A press" }), pick));
  if (s.job === J.AB && s.block < app.cat.blocks.length) {
    const T = blk(s.block).types, model = (k, label) => {
      const x = h("select", { "aria-label": `${blk(s.block).name}, ${label}`, onchange: () => putSwitches(n, (y) => { y.sw[i][k] = +x.value; }, i) },
        T.map((ty, j) => ty && ty.name && h("option", { value: String(j), text: ty.name })));
      x.value = String(s[k]);
      return h("label", { class: "sc-row" }, h("span", { text: label }), x);
    };
    body.append(model("a", "Model A"), model("b", "Model B"));
  }
  if (s.job >= J.SET && s.job < J.SET + 5 && s.block < app.cat.blocks.length) {   // (protocol 13: the two values)
    const P = typeIn(n, s.block).params[s.job - J.SET], end = (k, label) => {
      const x = h("select", { "aria-label": `${blk(s.block).name} ${P ? P.name : ""}, ${label}`, onchange: () => putSwitches(n, (y) => { y.sw[i][k] = +x.value; }, i) },
        Array.from({ length: 101 }, (_, v) => h("option", { value: String(v), text: valText(P, v) })));
      x.value = String(Math.min(100, s[k] | 0));
      return h("label", { class: "sc-row" }, h("span", { text: label }), x);
    };
    body.append(end("a", "ON"), end("b", "OFF"), h("p", { class: "dim small", text: "A press sets ON; pressed again, at ON, OFF. The tile is lit at ON." }));
  }
}
function expRows(body, n) {
  const t = tableOf(n), e = (t && t.exp) || emptyTable().exp, order = app.st.preset.order;
  const inherit = hasBase() && n !== BASE, x0 = baseNow();       // (protocol 13: a scene's AUTO is the base's)
  const key = e.job === 1 ? "none" : e.job === 2 ? `set:${e.block}:${e.k}` : "auto";
  const pick = h("select", { "aria-label": `What the expression pedal moves in ${where(n)}`, onchange: () => {
    const [k, a, c] = pick.value.split(":");
    putSwitches(n, (x) => {
      if (k === "set") { const b = +a, kk = +c; x.exp = { job: 2, block: b, k: kk, dual: dualDefault(b, typeIn(n, b).name, kk), heel: 0, toe: 100 }; }
      else x.exp = { ...x.exp, job: k === "none" ? 1 : 0 };
    }, "exp");
  } },
    h("option", { value: "auto", text: inherit ? `Base: ${x0 ? expEntryWords(x0.exp, n).long : "the base's"}` : "The pedal's own: WHAMMY, else WAH, else VOLUME" }),
    h("option", { value: "none", text: "Nothing" }),
    order.filter((b) => blk(b).label !== "GT").map((b) => {
      const T = typeIn(n, b);
      return T.params.length ? h("optgroup", { label: `${blk(b).name} (${T.name})` }, T.params.map((P, k) => h("option", { value: `set:${b}:${k}`, text: `${blk(b).label} · ${P.name}` }))) : null;
    }));
  pick.value = key;
  if (pick.value !== key) { pick.prepend(h("option", { value: key, text: expEntryWords(e, n).long })); pick.value = key; }
  body.append(h("label", { class: "sc-row" }, h("span", { text: "It moves" }), pick));
  if (e.job !== 2 || e.block >= app.cat.blocks.length) return;
  const B = blk(e.block), P = typeIn(n, e.block).params[e.k];
  const end = (k, label) => {
    const x = h("select", { "aria-label": `${P ? P.name : "The setting"} ${label}`, onchange: () => putSwitches(n, (y) => { y.exp[k] = +x.value; }, "exp") },
      Array.from({ length: 101 }, (_, v) => h("option", { value: String(v), text: valText(P, v) })));
    x.value = String(e[k]);
    return x;
  };
  body.append(h("div", { class: "sc-row" }, h("span", { text: "Heel, toe" }), h("div", { class: "lv-ends" }, end("heel", "at the heel"), end("toe", "at the toe"))));
  const two = h("input", { type: "checkbox", checked: e.dual, onchange: () => putSwitches(n, (y) => { y.exp.dual = two.checked; }, "exp") });
  body.append(h("label", { class: "tick lv-two" }, two, ` or VOLUME while ${B.label} is off`));
}

// drawn again: here, and on a phone (edphone.js, which hears "scenes")
function render() { draw(); if (swDlg && swDlg.open) drawSwitch(); emit("scenes"); }
function draw() {
  const el = $("scenes");
  if (!el) return;
  el.textContent = "";
  el.hidden = !sc || app.conn !== "ready" || !app.st;
  if (el.hidden) return;
  const order = app.st.preset.order;
  const btn = (n) => {
    const playing = n === sc.cur, known = playing || stored(n), m = maskOf(n);
    const names = order.filter((b) => (m >> b) & 1).map((b) => blk(b).label);
    return h("button", { type: "button", class: `sc-b${playing ? " on" : ""}${known ? "" : " empty"}`, "data-scene": n, "aria-pressed": playing ? "true" : "false",
      title: !known ? "Not stored yet: recalled, it takes the blocks as they are" : names.length ? `On: ${names.join(", ")}` : "Every block off",
      onclick: () => { if (!playing) change(() => app.ed.sceneRecall(n)); } },
      h("span", { class: "sc-n", text: title(n) }),
      h("span", { class: "sc-dots", "aria-hidden": "true" }, order.map((b) => h("i", { class: (m >> b) & 1 && known ? "on" : "", style: `--c:${blk(b).color}` }))));
  };
  fill(el,                                         // (fill leaves out a closed grid's false, as h() does)
    h("div", { class: "sc-bar" },
      h("span", { class: "sc-l", text: "Scenes" }),
      Array.from({ length: N }, (_, n) => btn(n)),
      h("button", { type: "button", class: "btn small", id: "scedit", "aria-expanded": open ? "true" : "false", "aria-controls": "scgrid",
        text: open ? "Close" : "Edit scenes", onclick: () => { open = !open; render(); } })),
    open && grid(order));
}
// (test build 50) a scene's name: up to 3 characters (beta 59: 8, Editor.sceneNameMax), in capitals as the pedal draws them;
// empty, the pedal shows SCENE n
function nameField(n) {
  const f = h("input", { class: "sc-name", value: sc.names[n], maxLength: app.ed.sceneNameMax, spellcheck: false, autocomplete: "off", autocapitalize: "characters",
    "aria-label": `Name of scene ${n + 1}, ${app.ed.sceneNameMax} characters at most`, placeholder: "–",
    oninput: () => { const t = cleanSceneName(f.value, app.ed.sceneNameMax); if (t !== f.value.trim()) f.value = t; },
    onchange: () => { const t = cleanSceneName(f.value, app.ed.sceneNameMax); f.value = t; if (t !== sc.names[n]) change(() => app.ed.sceneName(n, t)); },
    onkeydown: (e) => { if (e.key === "Enter") f.blur(); } });
  return f;
}
// (test build 53) a scene's own guitar tone: "Preset" (0: the preset's), or one of the nine in the pedal's knob order
function toneField(n) {
  const s = h("select", { class: "sc-tone", "aria-label": `Guitar tone in scene ${n + 1}`,
    title: "This scene's guitar tone: Preset follows the preset's (the GT page's GTR TONE, else the SETTINGS page's)",
    onchange: () => change(() => app.ed.sceneTone(n, +s.value)) },
    h("option", { value: 0, text: "Preset" }), TONES.map((t, i) => h("option", { value: i + 1, text: t })));
  s.value = String(sc.tones[n] | 0);
  return s;
}
// (test build 53) a scene's INPUT step over the patch's INPUT: "Patch" (none), or -6 .. +15 dB
function stepField(n) {
  const s = h("select", { class: "sc-tone", "aria-label": `Input level in scene ${n + 1}`,
    title: "This scene's INPUT over the patch's (the GT page's INPUT, else the SETTINGS page's): a piezo scene, for example",
    onchange: () => change(() => app.ed.sceneStep(n, +s.value)) },
    SCENE_STEPS_DB.map((db, i) => h("option", { value: i, text: i ? `${db > 0 ? "+" : ""}${db} DB` : "Patch" })));
  s.value = String(sc.steps[n] | 0);
  return s;
}
// (protocol 10) block b's model in scene n, where it is not the one playing (a scene not kept: none)
function modelTag(n, b) {
  if (n === sc.cur || !(n === sc.cur || stored(n)) || !sc.sounds[n]) return null;
  const T = typeIn(n, b), now = blk(b).types[app.st.preset.type[b]];
  return T !== now ? h("small", { class: "sc-m", text: T.name, title: `${blk(b).name} in ${title(n)}: ${T.name}` }) : null;
}
function grid(order) {
  return h("div", { class: "sc-grid", id: "scgrid" },
    h("div", { class: "sc-wrap" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", { scope: "col", text: "Block" }),
        Array.from({ length: N }, (_, n) => h("th", { scope: "col" }, `Scene ${n + 1}`, sc.names && nameField(n),
          n === sc.cur ? h("small", { text: "playing" }) : !stored(n) ? h("small", { text: "not stored" }) : null)))),
      h("tbody", {}, order.map((b) => h("tr", { style: `--c:${blk(b).color}` },
        h("th", { scope: "row", text: blk(b).label }),
        Array.from({ length: N }, (_, n) => h("td", {}, h("input", { type: "checkbox", checked: !!((maskOf(n) >> b) & 1),
          "aria-label": `${blk(b).label} in scene ${n + 1}`, onchange: () => toggle(n, b) }), has10() && modelTag(n, b))))),
        has10() && h("tr", { class: "sc-tonerow" }, h("th", { scope: "row", text: "SOUND" }),
          Array.from({ length: N }, (_, n) => h("td", {}, n === sc.cur ? h("small", { class: "dim", text: "playing" })
            : h("button", { type: "button", class: "btn small", text: "Take it", title: `${title(n)} takes the sound playing: every block's model and settings`,
              "aria-label": `${title(n)} takes the sound playing`, onclick: () => change(() => app.ed.sceneSound(n, soundNow())) })))),
        sc.tones && h("tr", { class: "sc-tonerow" }, h("th", { scope: "row", text: "TONE" }),
          Array.from({ length: N }, (_, n) => h("td", {}, toneField(n)))),
        sc.steps && h("tr", { class: "sc-tonerow" }, h("th", { scope: "row", text: "INPUT" }),
          Array.from({ length: N }, (_, n) => h("td", {}, stepField(n)))),
        has10() && h("tr", { class: "sc-swhead" }, h("th", { scope: "row", colSpan: N + 1, text: "Switches" })),
        has10() && [0, 1, 2, 3, 4, 5, "exp"].map((i) => h("tr", { class: "sc-swrow" }, h("th", { scope: "row", text: i === "exp" ? "EXP" : SW_LABEL[i] }),
          Array.from({ length: N }, (_, n) => { const w = i === "exp" ? expWords(n) : switchWords(n, i);
            return h("td", {}, h("button", { type: "button", class: `sc-sw${w === NONE || w.job === "none" ? " none" : ""}${w.boost ? " boost" : ""}${w.base ? " inh" : ""}`, text: w.short, title: w.long,
              "aria-label": `${i === "exp" ? "Expression pedal" : SW_LABEL[i]} in ${title(n)}: ${w.long}. Change it`, onclick: () => openSwitch(n, i) })); })))))),
    h("p", { class: "dim small", text: `The scene playing is the blocks as they are: switch one and the scene keeps it. Another scene's blocks are set here, and setting one stores it.${has10() ? " Each scene keeps its whole sound, every block's model and settings: change them while it plays, or Take it gives a scene the sound playing. The model is shown where it is not the one playing." : ""}${sc.names ? ` A name of up to ${app.ed.sceneNameMax} characters shows on the pedal in place of SCENE n.` : ""}${sc.tones ? " TONE: the scene's own guitar tone; Preset follows the preset's (its GT page, else SETTINGS)." : ""}${sc.steps ? " INPUT: the scene's level over the patch's, for a quieter pickup (a piezo)." : ""}${has10() ? ` Switches: what each does while the scene plays (FOOT L and FOOT R in ${hasBase() ? "STOMP" : "the pedal's SWITCHES view"}; the Chocolate's A to D ${app.ed && app.ed.hasLong ? "pressed long" : "held 0.6 s"} recall scenes 1 to 4).${hasBase() ? " In italics: the base's job (the MIDI section's Base switches), where the scene has none of its own." : ""}` : ""} Save the preset to keep its scenes; recalling a scene is not a change.` }),
    h("div", { class: "sc-forget" }, Array.from({ length: N }, (_, n) => n).filter((n) => stored(n) && n !== sc.cur).map((n) =>
      h("button", { type: "button", class: "btn small", text: `Forget scene ${n + 1}`, title: "Not stored any more: recalled, it takes the blocks as they are",
        onclick: () => change(() => app.ed.sceneForget(n)) }))));
}

// ---- for the phone's Sound section (edphone.js): the same scenes, one at a time ----
export const scenesNow = () => (sc && app.conn === "ready" && app.st ? sc : null);
export const sceneTitle = (n) => title(n);
export const sceneShort = (n) => (sc && sc.names && sc.names[n]) || String(n + 1);
export const sceneMask = (n) => maskOf(n);
export const sceneKnown = (n) => n === sc.cur || stored(n);
export function recallScene(n) { if (sc && n !== sc.cur) change(() => app.ed.sceneRecall(n)); }
export function toggleScene(n, b) { if (sc) toggle(n, b); }
// one scene: its name, guitar tone and INPUT step, its blocks (the scene playing: the blocks as they are), play, forget
export function sceneForm(n) {
  if (!sc || !app.st) return null;
  const order = app.st.preset.order, playing = n === sc.cur, known = playing || stored(n), m = maskOf(n);
  return h("div", { class: "sc-form" },
    sc.names && h("label", { class: "sc-row" }, h("span", { text: "Name" }), nameField(n)),
    sc.tones && h("label", { class: "sc-row" }, h("span", { text: "Guitar tone" }), toneField(n)),
    sc.steps && h("label", { class: "sc-row" }, h("span", { text: "Input" }), stepField(n)),
    h("p", { class: "sc-sub", text: playing ? "Its blocks: the scene playing is the blocks as they are now." : known ? "Its blocks:"
      : "Not stored yet: played, it takes the blocks as they are. Setting a block stores it." }),
    h("div", { class: "sc-blocks", role: "group", "aria-label": `Blocks in ${title(n)}` }, order.map((b) => h("button", { type: "button",
      style: `--c:${blk(b).color}`, "aria-pressed": known && (m >> b) & 1 ? "true" : "false", text: blk(b).label,
      "aria-label": `${blk(b).name} in ${title(n)}`, onclick: () => toggle(n, b) }))),
    has10() && h("p", { class: "sc-sub", text: "Its switches:" }),
    has10() && h("div", { class: "sc-sws" }, [0, 1, 2, 3, 4, 5, "exp"].map((i) => {
      const w = i === "exp" ? expWords(n) : switchWords(n, i);
      return h("button", { type: "button", class: `sc-sw${w === NONE || w.job === "none" ? " none" : ""}${w.boost ? " boost" : ""}${w.base ? " inh" : ""}`,
        "aria-label": `${i === "exp" ? "Expression pedal" : SW_LABEL[i]} in ${title(n)}: ${w.long}. Change it`, onclick: () => openSwitch(n, i) },
        h("small", { text: i === "exp" ? "EXP" : SW_LABEL[i] }), w.short);
    })),
    has10() && !playing && h("div", { class: "sc-acts" },
      h("button", { type: "button", class: "btn", text: "Take the sound playing", title: `${title(n)} takes the sound playing: every block's model and settings`,
        onclick: () => change(() => app.ed.sceneSound(n, soundNow())) })),
    !playing && h("div", { class: "sc-acts" },
      h("button", { type: "button", class: "btn primary", text: `Play ${title(n)}`, onclick: () => change(() => app.ed.sceneRecall(n)) }),
      stored(n) && h("button", { type: "button", class: "btn", text: "Forget it", title: "Not stored any more: played, it takes the blocks as they are",
        onclick: () => change(() => app.ed.sceneForget(n)) })));
}

export function initScenes() {
  on("conn", () => { open = false; if (swDlg && swDlg.open && app.conn !== "ready") swDlg.close(); load(); });
  // (protocol 10: the boost's switch, the Chocolate's numbers; 13: the base switches, their dialog too without scenes)
  on("globals", () => { if (sc) render(); else if (swDlg && swDlg.open) drawSwitch(); });
  // another preset, or a change on the pedal (a scene recalled by a footswitch or a controller): read again; else drawn again
  on("state", (o) => {
    if (!app.st || app.conn !== "ready") return;
    if (slot !== app.st.slot || (o && o.push)) load(); else render();
  });
}
