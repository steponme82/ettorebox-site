// SPDX-License-Identifier: GPL-3.0-only
// OpenPocket web editor: the current sound. Its name and what can be done with it, the signal chain (the order, what is
// on), and the block editor (type, settings). Every change plays at once on the pedal; a change made on the pedal shows here.

import { app, $, h, icon, on, emit, blk, blockIndex, typeOf, choices, act, menu, slotName, fill, say, shownTypes } from "./edcore.js";
import { save, saveAs, revert, exportOne, setCompare, comparing, duplicate, moveTo, restoreFactory } from "./edpresets.js";
import { knobIndex, indexKnob, KINDS } from "./pxlib.js";
import { t3kLink } from "./pxt3k.js";
import { TONES, PICKUPS, GT_TONE_K, gtTone, gtPickup, gtPack, NOTES, syncTop, noteName, usesNotes, B_SFX } from "./pxedit.js";
import { globalsNow, loadGlobals, saveGlobals } from "./edmidi.js";
import { pedalArt } from "./edpedal.js";

let dragging = null;

// ---- live editing (also what a learned MIDI control calls) ----
let pendingParam = null, sendingParam = false;
export function sendParam(b, k, v) {
  if (!app.ed || comparing()) return;
  app.st.preset.p[b][k] = v;
  pendingParam = { b, k, v };
  if (!sendingParam) flushParam();
}
async function flushParam() {
  sendingParam = true;
  try {
    for (;;) {
      while (pendingParam) {
        const q = pendingParam; pendingParam = null;
        await app.ed.setParam(q.b, q.k, q.v);
      }
      await sync();
      if (!pendingParam) break;                     // a value that came in meanwhile goes out too
    }
  } catch (_) { } finally { sendingParam = false; }
}
// the pedal's word on the sound after a change of ours (its "edited" flag): the other sections hear of it
async function sync() { app.st = await app.ed.state(); renderHeader(); emit("state", { own: true }); }

export function setFocus(b, tell = true) {
  app.focus = b; renderTiles(); renderPage();
  if (tell) act(() => app.ed.focus(b));
}
export function setOn(b, v) {
  if (comparing()) return undefined;
  return act(async () => { app.st.preset.on[b] = await app.ed.setOn(b, v); await sync(); renderTiles(); renderPage(); });
}
export const toggle = (b) => setOn(b, !app.st.preset.on[b]);
export function setType(b, t) {
  if (comparing()) return undefined;
  const n = blk(b).types.length;
  t = ((t % n) + n) % n;
  return act(async () => { app.st.preset.type[b] = await app.ed.setType(b, t); await sync(); renderTiles(); renderPage(); });
}
// the previous or next model the block has (beta 57: the hidden ones passed by)
function stepType(b, d) {
  const v = shownTypes(b), i = v.indexOf(app.st.preset.type[b]);
  if (v.length > 1) setType(b, v[((i < 0 ? 0 : i) + d + v.length) % v.length]);
}
async function sendOrder(order) {
  await act(async () => { if (await app.ed.order(order) === 0) app.st.preset.order = order; await sync(); renderTiles(); renderPage(); });
}
// a block one place earlier (d -1) or later (d 1) in the chain, as the pedal's MOVE does it one KNOB step at a time (ettorebox
// beta 66: also the phone's block page, edphone.js)
export function moveBy(b, d) {
  if (comparing()) return Promise.resolve();
  const o = [...app.st.preset.order], i = o.indexOf(b), j = i + d;
  if (i < 0 || j < 0 || j >= o.length) return Promise.resolve();
  [o[i], o[j]] = [o[j], o[i]];
  return sendOrder(o);
}
function moveBlock(b, d) {
  moveBy(b, d).then(() => document.querySelector(`.tile[data-b="${b}"] .tsel`)?.focus());
}

// ---- the header ----
function renderHeader() {
  const st = app.st, cmp = comparing();
  $("num").textContent = slotName(st.slot);
  if (document.activeElement !== $("name")) $("name").value = st.preset.name;
  $("name").disabled = cmp;
  const star = $("star");
  star.textContent = cmp ? "Hearing the saved preset" : st.dirty ? "Edited" : "";
  star.className = `state${cmp ? " cmp" : st.dirty ? " dirty" : ""}`;
  $("save").disabled = !st.dirty && !cmp;
  $("revert").disabled = !st.dirty && !cmp;
  $("compare").disabled = !st.dirty && !cmp;
  $("compare").setAttribute("aria-pressed", cmp ? "true" : "false");
  $("compare").textContent = cmp ? "Back to my changes" : "Compare";
  document.title = `${st.dirty ? "• " : ""}${slotName(st.slot)} ${st.preset.name} · ettorebox Editor`;
  $("view-sound").classList.toggle("comparing", cmp);
  for (const id of ["tiles", "block"]) $(id).inert = cmp;
  const lb = gateBlock(), lc = $("plvl");
  if (lc && lb >= 0) {
    if (!(lc.dataset.held || (document.activeElement === lc && pendingParam))) lc.value = st.preset.p[lb][LVL_K];
    showLevel();
  }
  $("plevel").inert = cmp;
  $("plevel").classList.toggle("dim", cmp);
  showBoost();
  $("hint").textContent = cmp ? "This is the preset as it is saved. Press “Back to my changes” to go on editing."
    : matchMedia("(pointer: coarse)").matches ? "Hold a block, then drag it to move it. The arrows in the panel below move it too."
    : "Drag a block to move it. Arrow keys choose a block, Space switches it, Alt + arrows move it.";
}

// ---- the preset's level, beside its name ----
// On the pedal it is the GT page's third line (PRESET LVL: the gate block's setting 3, engine/px_dsp.c PX_PATCH_LEVEL):
// -15..+15 dB in steps of 0.3 dB, 50 = 0 dB, applied whether the gate is on or off. Few players look for it in the noise
// gate, so the header shows it too. The same setting: moving either moves the other.
export const LVL_K = 2;
const gateBlock = () => (app.cat ? blockIndex("GT") : -1);
export function levelText(v) {
  const b = gateBlock(), P = b >= 0 && app.st ? typeOf(app.st.preset, b).params[LVL_K] : null, t = P && P.texts && P.texts[v];
  if (t) return t.replace(/\s*DB$/i, " dB");
  const d = (v - 50) * 0.3;
  return `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d).toFixed(1)} dB`;
}
function showLevel() {
  const c = $("plvl"), out = $("plvlv");
  if (!c || !out) return;
  const v = +c.value, t = levelText(v);
  out.textContent = t;
  c.style.setProperty("--p", `${v}%`);
  c.setAttribute("aria-valuetext", t);
}
function setLevel(v) {
  const b = gateBlock(), c = $("plvl");
  if (b < 0 || !c || comparing()) return;
  v = Math.max(0, Math.min(100, Math.round(v)));
  c.value = v; showLevel();
  sendParam(b, LVL_K, v);
  if (app.focus === b) renderPage();                   // the gate's own panel shows the same setting
}
function buildLevel() {
  const box = $("plevel");
  if (!box || $("plvl")) return;
  const ctl = h("input", { type: "range", id: "plvl", min: 0, max: 100, step: 1, value: 50 });
  ctl.oninput = () => setLevel(+ctl.value);
  ctl.onpointerdown = () => { ctl.dataset.held = "1"; };
  ctl.onpointerup = ctl.onpointercancel = () => { delete ctl.dataset.held; };
  const step = (d) => h("button", { type: "button", class: "nudge", tabIndex: -1, "aria-label": `Preset level ${d < 0 ? "down" : "up"} 0.3 dB`,
    onclick: () => setLevel(+ctl.value + d) }, icon(d < 0 ? "minus" : "plus"));
  box.append(h("label", { for: "plvl", text: "Level", title: "This preset's own level, -15 to +15 dB (on the pedal: the GT page, PRESET LVL)" }),
    step(-1), ctl, step(1), h("output", { class: "val", id: "plvlv", for: "plvl" }));
  showLevel();
}

// ---- ettorebox beta 56 (editor protocol 10): the boost, beside the level; path B, under the chain ----
// The boost: the preset's last fader pushed up, on or off for every preset (the pedal's boost switch, CC 69, here), its amount
// this preset's own, written to the pedal at once (SETTINGS' BOOST HERE). Path B: one parallel section in a row of six of the
// chain, as the pedal draws it (two rows of six): from the split to the merge the blocks marked B play beside the others, the
// two paths added at the merge at their levels. A change until SAVE, as the order.
const ten = () => !!(app.ed && app.ed.hasScenes10);
function buildBoost() {
  const box = $("plevel");
  if (!box || $("pboost")) return;
  const sel = h("select", { id: "pbdb", "aria-label": "This preset's boost", title: "How much the boost raises this preset (SETTINGS, BOOST HERE): written to the pedal at once",
    onchange: () => setBoostDb(+sel.value) }, Array.from({ length: 13 }, (_, i) => h("option", { value: String(i), text: `+${i} dB` })));
  const btn = h("button", { type: "button", id: "pbst", class: "btn small pbst", "aria-pressed": "false", title: "The boost, on or off in every preset: the chain's last fader pushed up",
    onclick: () => toggleBoost() }, "Boost");
  box.append(h("span", { class: "pboost", id: "pboost", hidden: true }, btn, sel));
}
function showBoost() {
  const w = $("pboost");
  if (!w) return;
  w.hidden = !ten() || !app.st || !app.st.boost;
  if (w.hidden) return;
  const on1 = !!app.st.boost.on;
  $("pbst").setAttribute("aria-pressed", on1 ? "true" : "false");
  $("pbst").classList.toggle("on", on1);
  if (document.activeElement !== $("pbdb")) $("pbdb").value = String(app.st.boost.db);
}
async function toggleBoost() {
  try { await app.ed.boost(!(app.st.boost && app.st.boost.on)); await sync(); } catch (e) { say(`Not changed: ${e.message}`, "err"); }
}
async function setBoostDb(db) {
  const g = globalsNow() || await loadGlobals();
  if (!g) return;
  const d = [...g.boostDb]; d[app.st.slot] = db;
  await saveGlobals({ boostDb: d, boostRaw: null });
  await sync();
}
let pth = null, pthSlot = -1, pthBusy = false, pthAgain = false;
async function loadPath() {
  if (pthBusy) { pthAgain = true; return; }          // (pushes come in bursts while a knob turns on the pedal: one read at a time)
  pthBusy = true;
  try {
    pthSlot = app.st ? app.st.slot : -1;
    if (app.conn === "ready" && ten()) { try { pth = await app.ed.path(); } catch (_) { pth = null; } } else pth = null;
  } finally { pthBusy = false; }
  renderPath(); if (app.st) renderTiles();
  if (pthAgain) { pthAgain = false; loadPath(); }
}
async function putPath(p) {
  try {
    const r = await app.ed.setPath(p);
    if (r.rc === 0) pth = r; else say("The pedal refused it: path B stays in one row of six, and the AMP stays on path A.", "err");
    await sync();
  } catch (e) { say(`Not changed: ${e.message}`, "err"); }
  renderPath(); renderTiles();
}
const rowEnd = (c) => Math.floor(c / 6) * 6 + 6;
const lvText = (v) => (!v ? "off" : v === 31 ? "0 dB" : `${v > 31 ? "+" : "−"}${Math.abs(v - 31)} dB`);
// the blocks on path B kept within the columns sp..mg-1, never the AMP
function bOf(order, sp, mg, bm) { let m = 0; for (let c = sp; c < mg; c++) if ((bm >> order[c]) & 1) m |= 1 << order[c]; return m & ~(1 << blockIndex("AMP")); }
function addPath() {
  const order = app.st.preset.order, b = app.focus, c = Math.max(0, order.indexOf(b));
  putPath({ split: c, merge: c + 1, blocksB: b === blockIndex("AMP") ? 0 : 1 << b, levelA: 31, levelB: 31 });
}
function renderPath() {
  const box = $("pathb");
  if (!box) return;
  box.hidden = !ten() || !app.st || app.conn !== "ready" || comparing();
  if (box.hidden) return;
  const order = app.st.preset.order, amp = blockIndex("AMP");
  if (!pth || pth.split === null) {
    fill(box, h("span", { class: "pb-l", text: "Path B" }),
      h("button", { type: "button", class: "btn small", text: "Add path B", title: "A parallel path, as Helix's: the selected block plays beside the others, then the two paths add",
        onclick: () => addPath() }),
      h("span", { class: "dim small", text: "Two paths side by side in a row of six: a delay beside a reverb, a drive blended with the clean sound." }));
    return;
  }
  const sp = pth.split, mg = pth.merge;
  const sel = (label, v, opts, pick) => { const s = h("select", { "aria-label": label, onchange: () => pick(+s.value) }, opts); s.value = String(v); return s; };
  const split = sel("Path B splits before", sp, order.map((b, c) => h("option", { value: String(c), text: `before ${blk(b).label}` })), (c) => {
    const m = mg > c && mg <= rowEnd(c) ? mg : Math.min(c + 1, rowEnd(c));
    putPath({ ...pth, split: c, merge: m, blocksB: bOf(order, c, m, pth.blocksB) });
  });
  const merges = []; for (let c = sp + 1; c <= rowEnd(sp); c++) merges.push(h("option", { value: String(c), text: `after ${blk(order[c - 1]).label}` }));
  const merge = sel("Path B merges after", mg, merges, (m) => putPath({ ...pth, merge: m, blocksB: bOf(order, sp, m, pth.blocksB) }));
  const level = (label, v, k) => sel(label, v, Array.from({ length: 38 }, (_, i) => h("option", { value: String(i), text: lvText(i) })), (x) => putPath({ ...pth, [k]: x }));
  const onB = order.slice(sp, mg).map((b) => {
    const box1 = h("input", { type: "checkbox", checked: !!((pth.blocksB >> b) & 1), disabled: b === amp,
      onchange: () => putPath({ ...pth, blocksB: box1.checked ? pth.blocksB | 1 << b : pth.blocksB & ~(1 << b) }) });
    return h("label", { class: "tick", style: `--c:${blk(b).color}`, title: b === amp ? "The AMP stays on path A" : `${blk(b).name} on path B` }, box1, ` ${blk(b).label}`);
  });
  fill(box, h("span", { class: "pb-l", text: "Path B" }),
    h("label", { class: "pb-f" }, "Split ", split), h("label", { class: "pb-f" }, "Merge ", merge),
    h("span", { class: "pb-on", role: "group", "aria-label": "The blocks on path B" }, h("span", { class: "dim", text: "On B:" }), onB),
    h("label", { class: "pb-f" }, "Level A ", level("Path A's level", pth.levelA, "levelA")),
    h("label", { class: "pb-f" }, "Level B ", level("Path B's level", pth.levelB, "levelB")),
    h("button", { type: "button", class: "btn small", text: "Remove path B", onclick: () => putPath({ split: null }) }));
}

// ---- the chain ----
// Protocol 10 (ettorebox beta 56): drawn as the pedal's PLAY draws it, as Helix does. Two rows of six, the preset's order, a line
// through them: from IN along the first row, down at its end, back along under it, down to the second row and along it to
// OUT. Path B is a third row under its half, its blocks there and an empty piece of line in their place on path A, with a dot
// where it splits off the line and a dot where it merges back (each opens path B's settings). Before protocol 10: one row
let hxLast = null;                                  // (the last Helix layout drawn: its lines are drawn again on a resize)
function renderTiles() {
  const box = $("tiles"), p = app.st.preset, had = box.contains(document.activeElement);
  const hx = ten(), sec = hx && pth && pth.split !== null ? pth : null, half = sec ? Math.floor(sec.split / 6) : -1;
  const rowA = [1, half === 0 ? 3 : 2], rowB = half === 0 ? 2 : half === 1 ? 3 : 0;   // (the grid rows: path A's halves, path B)
  box.classList.toggle("helix", hx);
  box.parentElement.classList.toggle("helix", hx);
  const art = !document.body.classList.contains("phone");
  box.classList.toggle("art", art);
  box.textContent = "";
  p.order.forEach((b, i) => {
    const B = blk(b), is = !!p.on[b], sel = b === app.focus, T = typeOf(p, b), v = p.p[b] || [];
    // (2026-12-02) the gear it stands for, in the tile (edpedal.js); not on a phone, where this chain is not shown
    const t0 = T.params && T.params[0] && T.params[0].texts ? T.params[0].texts[v[0]] || "" : "";
    const what = B.label === "AMP" && /^NAM$/i.test(T.name) && t0 ? t0 : T.name;            // (the AMP: its NAM model's name)
    const tsel = h("button", { type: "button", class: "tsel", tabIndex: sel ? 0 : -1, "aria-pressed": sel ? "true" : "false",
      "aria-label": `${B.name}, ${what}, ${is ? "on" : "off"}, ${i + 1} of ${p.order.length}`, "aria-keyshortcuts": "Space Alt+ArrowLeft Alt+ArrowRight" },
      art && h("span", { class: "tart", "aria-hidden": "true", innerHTML: pedalArt(B.label, T.name, is, v, t0, B.color) }),
      h("span", { class: "tl", text: B.label }), h("span", { class: "tt", text: what }));
    const pw = h("button", { type: "button", class: "pw", tabIndex: -1, role: "switch", "aria-checked": is ? "true" : "false", "aria-label": `${B.name} ${is ? "on" : "off"}` },
      h("i"), h("span", { text: is ? "ON" : "OFF" }));
    const inS = !!pth && pth.split !== null && i >= pth.split && i < pth.merge, onB = inS && !!((pth.blocksB >> b) & 1);   // (protocol 10: path B)
    const t = h("div", { class: `tile${is ? " on" : ""}${sel ? " sel" : ""}${dragging && dragging.b === b ? " drag" : ""}${inS ? " ps" : ""}${onB ? " pb" : ""}`, "data-b": b, style: `--c:${B.color}`,
      title: onB ? `${B.name}: on path B` : inS ? `${B.name}: on path A, beside path B` : null }, tsel, pw, h("i", { class: "share" }), onB && h("b", { class: "pbadge", "aria-hidden": "true", text: "B" }));
    pw.onclick = () => toggle(b);
    tsel.onpointerdown = (e) => startDrag(e, t, b);
    tsel.onkeydown = (e) => {
      const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (d && e.altKey) { e.preventDefault(); moveBlock(b, d); }
      else if (d) { e.preventDefault(); const n = p.order[i + d]; if (n !== undefined) { setFocus(n); document.querySelector(`.tile[data-b="${n}"] .tsel`)?.focus(); } }
      else if (e.key === " ") { e.preventDefault(); toggle(b); }
      else if (e.key === "Enter") { e.preventDefault(); $("type").focus(); }
    };
    tsel.onclick = (e) => { if (e.detail === 0) setFocus(b); };      // (a pointer's click is the end of startDrag)
    t.dataset.i = String(i);
    if (hx) {                                       // (its place on the grid; a block on path B leaves the line empty on path A)
      const r = onB ? rowB : rowA[Math.floor(i / 6)];
      t.style.gridArea = `${r} / ${i % 6 + 1}`; t.dataset.r = String(r); t.dataset.c = String(i % 6);
      if (onB) box.append(h("i", { class: "hx-wire", "aria-hidden": "true", style: `grid-area:${rowA[Math.floor(i / 6)]} / ${i % 6 + 1}`, "data-r": String(rowA[Math.floor(i / 6)]), "data-c": String(i % 6) }));
    }
    box.append(t);
  });
  hxLast = hx ? { sec, half, rowA, rowB } : null;
  if (hx) {
    box.append(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
    box.lastChild.setAttribute("class", "hx-lines"); box.lastChild.setAttribute("aria-hidden", "true");
    if (sec) for (const k of [0, 1]) box.append(h("button", { type: "button", class: "hx-dot", "data-k": String(k),
      "aria-label": k ? "Path B's merge: its settings" : "Path B's split: its settings", title: k ? "Path B merges here" : "Path B splits here",
      onclick: () => { const f = document.querySelector(`#pathb select[aria-label="${k ? "Path B merges after" : "Path B splits before"}"]`); if (f) { f.scrollIntoView({ block: "nearest" }); f.focus(); } } }));
    requestAnimationFrame(drawLines);
  }
  if (had) box.querySelector(".tile.sel .tsel")?.focus();
  renderShares();
}
// the Helix layout's lines, measured from the grid as laid out (an SVG under the tiles), and path B's two dots on them
function drawLines() {
  const box = $("tiles"), svg = box.querySelector("svg.hx-lines"), L = hxLast;
  if (!svg || !L) return;
  const R = box.getBoundingClientRect(), W = R.width, H = R.height;
  if (!W || !H) return;
  const rel = (el) => { const r = el.getBoundingClientRect(); return { l: r.left - R.left, r: r.right - R.left, t: r.top - R.top, b: r.bottom - R.top }; };
  const at = (r, c) => box.querySelector(`[data-r="${r}"]${c === undefined ? "" : `[data-c="${c}"]`}`);
  const rowY = (r) => { const e = at(r); if (!e) return 0; const q = rel(e); return (q.t + q.b) / 2; };
  const colEdge = (c, right) => { const e = at(L.rowA[0], c) || at(L.rowA[1], c); if (!e) return 0; const q = rel(e); return right ? q.r : q.l; };
  const ya0 = rowY(L.rowA[0]), ya1 = rowY(L.rowA[1]);
  const above = at(L.rowA[1] - 1), top1 = at(L.rowA[1]) ? rel(at(L.rowA[1])).t : ya1;
  const yr = above ? (rel(above).b + top1) / 2 : (ya0 + ya1) / 2;   // (the line back, between the second row and what is above it)
  const xl = 1, xr = W - 1;
  let d = `M${xl} ${ya0}H${xr}V${yr}H${xl}V${ya1}H${xr}`;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("width", String(W)); svg.setAttribute("height", String(H));
  svg.textContent = "";
  const path = (dd, cls) => { const e = document.createElementNS("http://www.w3.org/2000/svg", "path"); e.setAttribute("d", dd); if (cls) e.setAttribute("class", cls); svg.append(e); };
  if (L.sec) {
    const sp = L.sec.split, mg = L.sec.merge, ya = L.half ? ya1 : ya0, yb = rowY(L.rowB);
    const sx = sp % 6 ? (colEdge(sp % 6 - 1, true) + colEdge(sp % 6, false)) / 2 : xl + 1;
    const mx = (mg - 1) % 6 === 5 ? xr - 1 : (colEdge((mg - 1) % 6, true) + colEdge(mg % 6, false)) / 2;
    path(`M${sx} ${ya}V${yb}H${mx}V${ya}`, "b");
    for (const dot of box.querySelectorAll(".hx-dot")) { const x = +dot.dataset.k ? mx : sx; dot.style.left = `${x}px`; dot.style.top = `${ya}px`; }
  }
  path(d);
}
new ResizeObserver(() => { if (hxLast) drawLines(); }).observe(document.getElementById("tiles") || document.body);
function renderShares() {
  const prof = app.ping && app.ping.prof;
  for (const t of $("tiles").querySelectorAll(".tile")) {
    const v = prof ? prof[+t.dataset.b] || 0 : 0;
    t.querySelector(".share").style.width = `${Math.min(100, v * 2)}%`;
    t.title = prof && v ? `${blk(+t.dataset.b).name}: ${v} % of the processor` : "";
  }
}
function startDrag(e, el, b) {
  if (e.button !== 0) return;
  const x0 = e.clientX, y0 = e.clientY, touch = e.pointerType === "touch";
  let ghost = null, order = null, armed = !touch;
  const lift = (ev) => {
    dragging = { b }; order = [...app.st.preset.order];
    ghost = el.cloneNode(true); ghost.classList.add("ghost"); ghost.style.width = `${el.getBoundingClientRect().width}px`;
    document.body.append(ghost); renderTiles(); place(ev);
  };
  const place = (ev) => { ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`; };
  // a finger holds still first, so that a swipe over the chain still scrolls the page
  const hold = touch ? setTimeout(() => { armed = true; lift(e); }, 280) : 0;
  const move = (ev) => {
    const far = Math.hypot(ev.clientX - x0, ev.clientY - y0) >= 6;
    if (!ghost) {
      if (!armed) { if (far) end(); return; }
      if (!far) return;
      lift(ev);
    }
    place(ev);
    // the tile under the pointer: the dragged block takes its place
    let best = -1, bd = 1e9;
    $("tiles").querySelectorAll(".tile").forEach((t) => { const r = t.getBoundingClientRect(); const d = Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2)); if (d < bd) { bd = d; best = +t.dataset.i; } });
    const cur = order.indexOf(b);
    if (best >= 0 && best !== cur) { order.splice(cur, 1); order.splice(best, 0, b); app.st.preset.order = [...order]; renderTiles(); }
  };
  const end = () => {
    clearTimeout(hold);
    removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
  };
  const up = () => {
    end();
    if (ghost) { ghost.remove(); dragging = null; renderTiles(); sendOrder(order); }
    else { setFocus(b); document.querySelector(`.tile[data-b="${b}"] .tsel`)?.focus({ preventScroll: true }); }
  };
  addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
}

// ---- the block editor ----
// protocol 8 (test build 53): the GT block's 4th setting holds the guitar's tone and its pickup (tone + 10 x pickup, 0 each:
// the SETTINGS page's), shown as the pedal shows them: two rows, GTR TONE and PICKUP. Its 5th, INPUT, is a list from the catalogue
export const gtSplit = (b, k) => k === GT_TONE_K && b === blockIndex("GT") && !!(app.ed && app.ed.hasInputPerPreset);
function gtRows(box, b, k) {
  const pack = () => gtPack(+$("p3t").value, +$("p3p").value);
  const row = (id, label, names, title) => {
    const ctl = h("select", { id, class: "choice", title, onchange: () => { sendParam(b, k, pack()); renderNote(); } },
      h("option", { value: 0, text: "SETTINGS" }), names.map((n, i) => h("option", { value: i + 1, text: n })));
    box.append(h("div", { class: "prm one" }, h("label", { for: id, text: label }), ctl));
  };
  row("p3t", "GTR TONE", TONES, "This preset's guitar tone (SETTINGS: the SETTINGS page's GUITAR TONE)");
  row("p3p", "PICKUP", PICKUPS, "The pickup this preset's tone assumes (SETTINGS: the SETTINGS page's PICKUP)");
}
// ettorebox beta 55 (protocol 9): TIME and RATE free (the slider) or a note value against the tempo; the tempo, typed or tapped
export const notesOn = (b, t) => !!(app.ed && app.ed.hasTempo) && syncTop(b, t, 0) > 100;
function noteRow(box, b, t) {
  const top = syncTop(b, t, 0);
  const ctl = h("select", { id: "p0n", class: "choice", title: "Free: the slider sets it. A note value follows the tempo",
    onchange: () => { sendParam(b, 0, +ctl.value || 50); renderPage(); } },
    h("option", { value: 0, text: "Free (the slider)" }), NOTES.slice(0, top - 100).map((n, i) => h("option", { value: 101 + i, text: n })));
  box.append(h("div", { class: "prm one" }, h("label", { for: "p0n", text: "NOTE" }), ctl));
}
const taps = [];
export async function setTempo(bpm, downbeat) {
  if (!app.ed || !(bpm >= 30 && bpm <= 300)) return;
  const r = await app.ed.tempo(Math.round(bpm * 10) / 10, downbeat);
  if (app.st && r.rc === 0) { app.st.tempo = r.tempo; app.st.own = r.own; showTempo(); }
}
export function tapTempo() { tap(); }               // (edmidi.js: a switch learned in this page as Tap tempo)
function tap() {                                    // as the pedal's: 200 ms to 2 s apart, the last three intervals averaged
  const t = performance.now();
  if (taps.length && (t - taps[taps.length - 1] > 2000)) taps.length = 0;
  if (taps.length && t - taps[taps.length - 1] < 200) return;
  taps.push(t); if (taps.length > 4) taps.shift();
  if (taps.length < 2) return;
  const iv = taps.slice(1).map((x, i) => x - taps[i]);
  setTempo(60000 / (iv.reduce((a, x) => a + x, 0) / iv.length), true);
}
function tempoRow(box) {
  const inp = h("input", { type: "number", id: "tempo", min: 30, max: 300, step: 0.1, inputmode: "decimal", class: "tempo-in",
    "aria-label": "Tempo in BPM", onchange: () => setTempo(+inp.value, false) });
  box.append(h("div", { class: "prm one" }, h("label", { for: "tempo", text: "TEMPO" }),
    h("div", { class: "tempo-ctl" }, inp, h("span", { class: "dim", text: "BPM" }),
      h("button", { type: "button", class: "btn small", text: "TAP", title: "Tap the beat: two taps set the tempo", onclick: tap }),
      h("span", { id: "tempo-own", class: "dim" }))));
}
function showTempo() {
  const inp = $("tempo"), own = $("tempo-own");
  if (!inp || !app.st || app.st.tempo === undefined) return;
  if (document.activeElement !== inp) inp.value = (Math.round(app.st.tempo * 10) / 10).toString();
  const p = app.st.preset, keep = usesNotes(p) && Math.round(app.st.tempo) !== Math.round(app.st.own || 0);
  own.textContent = app.st.own ? `saved with the preset: ${app.st.own} BPM${keep ? "; SAVE keeps this one" : ""}`
    : usesNotes(p) ? "SAVE keeps it with the preset" : "";
}
// the options of a setting that is a choice; the MODEL and IR settings count the pedal's slots (two can share a name)
export function paramChoices(b, t, k, param) {
  for (const kind of ["nam", "ir"]) {
    const ref = app.refs[kind];
    if (ref && b === ref.b && t === ref.t && k === 0 && param.texts) {
      return Array.from({ length: ref.n }, (_, i) => {
        const value = indexKnob(i, ref.n), slot = i - ref.base, list = kind === "nam" ? app.nam.models : app.irs;
        const it = kind === "nam" ? list[i] : list[slot];
        // (gone: a factory place with no model built in, ettorebox beta 56's Bluetooth image: left out of the lists)
        return { label: it ? it.name : param.texts[value], value, index: i, slot, kind, empty: slot >= 0 && it && !it.used, gone: slot < 0 && kind === "nam" && !!it && !it.used,
          tag: slot >= 0 ? KINDS[kind].tag(slot) : "" };
      });
    }
  }
  return choices(param);
}
export const optionOf = (opts, v) => opts.find((o) => o.index !== undefined ? knobIndex(v, opts.length) === o.index : v >= o.lo && v <= o.hi) || opts[0];

function renderPage(fromPush) {
  const b = app.focus, B = blk(b), p = app.st.preset, T = typeOf(p, b), is = !!p.on[b];
  $("block").style.setProperty("--c", B.color);
  $("block").classList.toggle("off", !is);
  $("bname").textContent = B.name;
  const pos = p.order.indexOf(b);
  $("bpos").textContent = `${pos + 1} of ${p.order.length} in the chain`;
  const sw = $("onoff");
  sw.setAttribute("aria-checked", is ? "true" : "false");
  sw.setAttribute("aria-label", `${B.name} ${is ? "on" : "off"}`);
  sw.querySelector("span").textContent = is ? "On" : "Off";
  $("mvl").disabled = pos <= 0; $("mvr").disabled = pos >= p.order.length - 1;
  const sel = $("type");
  const vis = shownTypes(b);
  if (sel.dataset.b !== String(b) || sel.options.length !== vis.length) {
    sel.textContent = "";
    vis.forEach((i) => sel.append(h("option", { value: i, text: B.types[i].name })));
    sel.dataset.b = b;
  }
  sel.value = p.type[b];
  sel.setAttribute("aria-label", `${B.name} type`);
  const one = vis.length < 2;
  sel.disabled = one; $("tprev").disabled = one; $("tnext").disabled = one;
  {   // ettorebox beta 59: the model drawn as the gear it stands for (its first setting's text names the NAM model, the body)
    const t0 = T.params[0] && T.params[0].texts ? T.params[0].texts[p.p[b][0]] || "" : "";
    const art = pedalArt(B.label, T.name, is, p.p[b] || [], t0, B.color), box = $("bart");
    if (box.dataset.k !== art) { box.innerHTML = art; box.dataset.k = art; }
  }

  const box = $("params");
  const names = (T.params[0] && T.params[0].texts ? T.params[0].texts.join("|") : "");     // (the slots' names change)
  const sig = `${b}:${p.type[b]}:${names}`;
  if (box.dataset.sig !== sig) {
    box.textContent = "";
    T.params.forEach((param, k) => {
      if (gtSplit(b, k)) { gtRows(box, b, k); return; }
      const id = `p${k}`, opts = paramChoices(b, p.type[b], k, param);
      let ctl;
      if (opts && opts.length <= 4) {
        ctl = h("div", { class: "seg", id, role: "radiogroup", "aria-label": param.name }, opts.map((o) =>
          h("button", { type: "button", role: "radio", "data-v": o.value, text: o.label, onclick: () => { sendParam(b, k, o.value); showVal(k); } })));
      } else if (opts) {
        ctl = h("select", { id, class: "choice", onchange: () => { sendParam(b, k, +ctl.value); showVal(k); renderNote(); } });
        const now = optionOf(opts, p.p[b][k]), keep = (o) => !o.gone || o === now;   // (a place with no model: only while it is the one set)
        const groups = opts[0].index === undefined ? null : [["Factory", opts.filter((o) => o.slot < 0 && keep(o))], [opts[0].kind === "nam" ? "Your captures" : "Your IRs", opts.filter((o) => o.slot >= 0)]];
        const opt = (o) => h("option", { value: o.value, text: o.tag ? `${o.tag}  ${o.empty ? "empty" : o.label}` : o.label, disabled: !!o.empty || !!o.gone });
        if (groups) for (const [name, list] of groups) { if (list.length) ctl.append(h("optgroup", { label: name }, list.map(opt))); }
        else ctl.append(...opts.map(opt));
      } else {
        ctl = h("input", { type: "range", id, min: 0, max: 100, step: 1 });
        ctl.oninput = () => { sendParam(b, k, +ctl.value); showVal(k); if (k === 4) renderNote(); };   // (beta 55: the value
                                                                                       // first: a note value left; a WAH's AUTO OFF note)
        ctl.onpointerdown = () => { ctl.dataset.held = "1"; };
        ctl.onpointerup = ctl.onpointercancel = () => { delete ctl.dataset.held; };
      }
      const step = (d) => h("button", { type: "button", class: "nudge", tabIndex: -1, "aria-label": `${param.name} ${d < 0 ? "down" : "up"} one step`,
        onclick: () => { const v = Math.max(0, Math.min(100, +ctl.value + d)); ctl.value = v; showVal(k); sendParam(b, k, v); } }, icon(d < 0 ? "minus" : "plus"));
      const range = ctl.type === "range";
      box.append(h("div", { class: `prm${range ? "" : " one"}` },
        h("label", { for: range || ctl.tagName === "SELECT" ? id : null, text: param.name }),
        range && step(-1), ctl, range && step(1),
        range && h("output", { class: "val", for: id })));
      if (k === 0 && range && notesOn(b, p.type[b])) noteRow(box, b, p.type[b]);
    });
    if (T.params.length && notesOn(b, p.type[b])) tempoRow(box);
    if (!T.params.length) box.append(h("p", { class: "dim", text: "This type has no settings." }));
    box.dataset.sig = sig;
  }
  T.params.forEach((_, k) => {
    if (gtSplit(b, k)) { const v = p.p[b][k]; $("p3t").value = gtTone(v); $("p3p").value = gtPickup(v); return; }
    const c = $(`p${k}`), v = p.p[b][k];
    if (c.type === "range") { if (!(fromPush && (c.dataset.held || (document.activeElement === c && pendingParam)))) c.value = v; }
    if (k === 0 && $("p0n")) $("p0n").value = v > 100 && v <= syncTop(b, p.type[b], 0) ? v : 0;   // (beta 55)
    else if (c.tagName === "SELECT") { const o = optionOf(paramChoices(b, p.type[b], k, T.params[k]), v); c.value = o.value; }
    showVal(k);
  });
  showTempo();
  renderNote();
}
function showVal(k) {
  const c = $(`p${k}`), b = app.focus, p = app.st.preset, param = typeOf(p, b).params[k];
  if (!c || !param) return;
  if (c.type === "range") {
    const raw = p.p[b][k], note = k === 0 && raw > 100 && raw <= syncTop(b, p.type[b], 0) ? noteName(raw) : "";
    c.classList.toggle("synced", !!note);
    if (note) {                                     // (beta 55: a note value: its name; the slider at its end, dimmed)
      const out = c.parentElement.querySelector(".val");
      out.textContent = note;
      c.style.setProperty("--p", "100%");
      c.setAttribute("aria-valuetext", `${note}, against the tempo`);
      return;
    }
    const v = +c.value, t = param.texts && param.texts[v];
    const out = c.parentElement.querySelector(".val");
    out.textContent = t || String(v);
    c.style.setProperty("--p", `${v}%`);
    c.setAttribute("aria-valuetext", t || String(v));
  } else if (c.classList.contains("seg")) {
    const cur = optionOf(choices(param), p.p[b][k]);
    for (const r of c.children) { const is = +r.dataset.v === cur.value; r.setAttribute("aria-checked", is ? "true" : "false"); r.tabIndex = is ? 0 : -1; }
  }
}
// under the settings of a NAM amp or a user IR: where its file comes from, and the way to the Models section
// (ettorebox beta 55) under a WAH's settings with AUTO OFF set: how it plays (firmware/px_midi.h px_aw_ms)
function autoOffNote(b, p) {
  const T = typeOf(p, b), v = p.p[b] ? p.p[b][4] : 0, P = T.params[4];
  if (b !== B_SFX || T.name !== "WAH" || !(v > 0) || !P) return "";
  const t = ((P.texts && P.texts[v]) || `${(v / 10).toFixed(1)} S`).toLowerCase();
  return `AUTO OFF: switched on, this wah is heard only while the pedal moves. With the pedal still for ${t}, it rests until the next move.`;
}
function renderNote() {
  const box = $("blocknote"), b = app.focus, p = app.st.preset;
  box.textContent = "";
  const kind = ["nam", "ir"].find((k) => app.refs[k] && app.refs[k].b === b && app.refs[k].t === p.type[b]);
  const aw = autoOffNote(b, p);
  box.hidden = !kind && !aw;
  if (aw) box.append(h("p", { class: "dim", text: aw }));
  if (!kind) return;
  const ref = app.refs[kind], K = KINDS[kind], slot = knobIndex(p.p[b][0], ref.n) - ref.base;
  const list = kind === "nam" ? app.nam.models.filter((m) => m.user) : app.irs;
  const e = slot >= 0 ? app.held[kind].get(slot) : null, src = e && e.source;
  if (slot >= 0 && list[slot] && !list[slot].used) {
    box.append(h("p", { class: "warn" }, icon("alert"), ` ${K.tag(slot)} is empty: this preset plays without ${K.without}. Choose another ${K.thing} above, or load one into ${K.tag(slot)}.`));
  } else if (src && src.from === "tone3000") {
    box.append(h("p", { class: "src" }, h("span", { class: "t3k-mark", text: "T3K" }), " ",
      t3kLink(src.url) ? h("a", { href: t3kLink(src.url), target: "_blank", rel: "noopener", text: src.title }) : src.title, src.creator ? ` by ${src.creator}` : "", src.gear ? ` · ${src.gear.toUpperCase()} · NAM` : ""));
  } else if (src && src.from === "file") {
    box.append(h("p", { class: "src dim", text: `From the file ${src.file}.` }));
  }
  box.append(h("button", { type: "button", class: "btn small", onclick: () => emit("view-go", "models"),
    text: kind === "nam" ? "Get or manage captures" : "Load or manage IRs" }));
}

export function initSound() {
  buildLevel();
  buildBoost();
  on("state", (o) => {
    if (!app.st) return;
    renderHeader();
    if (ten() && (pthSlot !== app.st.slot || (o && o.push))) loadPath();   // (protocol 10: another preset, or the pedal's own MOVE)
    if (!o.own) { renderTiles(); renderPage(o.push); }
  });
  on("conn", () => { pth = null; pthSlot = -1; if (app.conn !== "ready") renderPath(); });
  on("compare", () => { renderHeader(); renderTiles(); renderPage(); renderPath(); });
  on("assets", () => { if (app.st && app.conn === "ready") { $("params").dataset.sig = ""; renderPage(); } });
  on("ping", renderShares);
  $("onoff").onclick = () => toggle(app.focus);
  $("type").onchange = () => setType(app.focus, +$("type").value);
  $("tprev").onclick = () => stepType(app.focus, -1);
  $("tnext").onclick = () => stepType(app.focus, 1);
  $("mvl").onclick = () => moveBlock(app.focus, -1);
  $("mvr").onclick = () => moveBlock(app.focus, 1);
  $("name").onchange = () => act(async () => { app.st.preset.name = await app.ed.name($("name").value); $("name").value = app.st.preset.name; await sync(); });
  $("name").onkeydown = (e) => { if (e.key === "Enter") $("name").blur(); else if (e.key === "Escape") { $("name").value = app.st.preset.name; $("name").blur(); } };
  $("save").onclick = () => save();
  $("saveas").onclick = () => saveAs();
  $("revert").onclick = () => revert();
  $("compare").onclick = () => setCompare(!comparing());
  $("pmore").onclick = (e) => {
    const s = app.st.slot, narrow = matchMedia("(max-width: 899px)").matches, cmp = comparing(), phone = matchMedia("(max-width: 599px)").matches;
    menu(e.currentTarget, [
      phone && { label: "Save as…", run: () => saveAs() },
      narrow && { label: cmp ? "Back to my changes" : "Compare with the saved preset", run: () => setCompare(!cmp), disabled: !app.st.dirty && !cmp, why: "Nothing was changed." },
      narrow && { label: "Revert", run: () => revert(), disabled: !app.st.dirty && !cmp, why: "Nothing was changed." },
      narrow && "-",
      { label: "Copy to…", run: () => duplicate(s) },
      { label: "Move to…", run: () => moveTo(s) },
      { label: "Export", run: () => exportOne(s) },
      "-",
      { label: ten() ? "Clear" : "Back to factory", run: () => restoreFactory(s), danger: true, disabled: !app.slots[s].saved, why: ten() ? "This place is already free." : "This is already the factory preset." },
    ]);
  };
  // a block lifted with a finger: the page stays still under it
  $("tiles").addEventListener("touchmove", (e) => { if (dragging) e.preventDefault(); }, { passive: false });
  // arrows on a segmented choice
  $("params").addEventListener("keydown", (e) => {
    const seg = e.target.closest(".seg");
    if (!seg || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const r = [...seg.children], i = r.indexOf(e.target), n = r[(i + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1) + r.length) % r.length];
    n.click(); n.focus();
  });
}
