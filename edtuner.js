// SPDX-License-Identifier: GPL-3.0-only
// ettorebox web editor: the tuner (editor protocol 17, ettorebox beta 66). The pedal's own tuner page, opened from here (the
// Tuner button in the bar) or on the pedal (HOME held, or both footswitches): the note it hears with its octave, how many
// cents off, which way to turn, the guitar's open string nearest to it, an in-tune mark (within 5 cents, as the pedal's
// green), and the pedal's output silent while it is open, as there. It shows what the pedal pushes, about 20 readings a
// second (docs/pxedit.js tuner, onTuner). It closes when the pedal closes it (any control there) and when it is closed here
// (the pedal's page closes too, the sound comes back). Opened from here, it closes when this page is hidden too (another app,
// the iPad app's other pages, a phone locked): no pedal left silent behind it. One opened with a foot stays open on the pedal.
// A pedal before protocol 17: no button.

import { app, $, h, on, say, icon } from "./edcore.js";
import { pitchOf, STRINGS } from "./pxedit.js";

let dlg = null, btn = null, ui = null;
let closing = false;       // closed here: the pedal's pushes still on their way are not a new opening
let quiet = false;         // the dialog closes because the pedal's page closed: nothing to send (its close event comes later)
let own = false;           // the pedal's page opened from here
let shown = "";            // what the hint says (it changes only with the state: read out once)

function build() {
  dlg.textContent = "";
  const ticks = [-40, -30, -20, -10, 0, 10, 20, 30, 40].map((c) => h("i", { class: `tn-tick${c ? "" : " mid"}`, style: `--x: ${c}` }));
  ui = {
    note: h("b", { class: "tn-n", text: "–" }),
    oct: h("span", { class: "tn-o" }),
    cents: h("p", { class: "tn-c" }),
    needle: h("i", { class: "tn-needle" }),
    hint: h("p", { class: "tn-hint", "aria-live": "polite" }),
    hz: h("p", { class: "tn-hz" }),
    mute: h("p", { class: "tn-mute", text: "The pedal's output is silent while its tuner is open, as on the pedal." }),
    strings: STRINGS.map((s) => h("li", { class: "tn-s", "data-midi": String(s.midi), title: `String ${s.n}, ${s.name}` },
      h("b", { text: s.name }), h("small", { text: String(s.n) }))),
  };
  ui.meter = h("div", { class: "tn-meter", role: "meter", "aria-label": "Cents off", "aria-valuemin": "-50", "aria-valuemax": "50", "aria-valuenow": "0" },
    h("i", { class: "tn-zone" }), ticks, ui.needle);
  dlg.append(
    h("div", { class: "tn-head" }, h("h2", { id: "tuner-h", text: "Tuner" }), h("span", { class: "tn-ref", text: "A = 440 Hz" }),
      h("button", { type: "button", class: "btn icon small", "aria-label": "Close the tuner", onclick: () => dlg.close() }, icon("x"))),
    h("div", { class: "tn-body" },
      h("div", { class: "tn-big", "aria-hidden": "true" }, ui.note, ui.oct),
      ui.cents, ui.meter,
      h("div", { class: "tn-scale", "aria-hidden": "true" }, h("span", { text: "−50" }), h("span", { text: "0" }), h("span", { text: "+50" })),
      ui.hint,
      h("ol", { class: "tn-strings", "aria-label": "The open strings, standard tuning" }, ui.strings),
      ui.hz, ui.mute),
    h("div", { class: "dlg-foot" }, h("button", { type: "button", class: "btn primary", text: "Done", onclick: () => dlg.close() })));
}

// one reading: the pedal's frame (open, muted, hz)
function paint(t) {
  if (!ui) build();
  const p = t.open ? pitchOf(t.hz) : null;
  const state = !p ? "none" : p.inTune ? "in" : p.cents < 0 ? "flat" : "sharp";
  dlg.dataset.state = state;
  ui.note.textContent = p ? p.note : "–";
  ui.oct.textContent = p ? String(p.octave) : "";
  ui.cents.textContent = p ? (p.cents ? `${p.cents > 0 ? "+" : "−"}${Math.abs(p.cents)} cents` : "0 cents") : "Play one string";
  const x = p ? Math.max(-50, Math.min(50, p.cents)) : 0;
  ui.needle.style.setProperty("--x", String(x));
  ui.meter.setAttribute("aria-valuenow", String(x));
  const hint = !p ? "" : p.inTune ? (p.onString ? `In tune: string ${p.string.n}, ${p.string.name}` : `In tune: ${p.note}${p.octave}`)
    : p.cents < 0 ? "Too low: tune up" : "Too high: tune down";
  if (hint !== shown) { shown = hint; ui.hint.textContent = hint; }
  ui.hz.textContent = p ? `${p.hz.toFixed(1)} Hz` : "";
  for (const li of ui.strings) {
    const near = !!p && +li.dataset.midi === p.string.midi;
    li.classList.toggle("near", near);
    li.classList.toggle("ok", near && p.onString && p.inTune);
  }
  ui.mute.hidden = !t.muted;
}

function show() {
  if (!ui) build();
  if (!dlg.open) { shown = ""; dlg.showModal(); }
}
function hide() { if (dlg.open) { quiet = true; dlg.close(); } }

// the pedal's frames, pushed and replied
function onTuner(t) {
  if (!t.open) { closing = false; own = false; }     // (the pedal's page is closed: the next opening is a new one)
  if (t.open && !closing) { show(); paint(t); }
  else if (!t.open) hide();
}

export async function openTuner() {
  if (!app.ed || !app.ed.hasTuner || app.conn !== "ready") return;
  closing = false;
  try {
    const t = await app.ed.tuner(true);
    if (t.open) own = true;
    else if (t.rc === 1) say("The pedal is on another of its pages (SETTINGS, SAVE, MOVE…). Leave it there first, then open the tuner.", "err");
  } catch (e) { say(`The tuner did not open: ${e.message}`, "err"); }
}

// closed here (Done, the cross, Esc, the page hidden): the pedal's page closes too, its sound comes back
async function closed() {
  if (quiet) { quiet = false; return; }
  own = false;
  if (!app.ed || !app.ed.hasTuner || app.conn !== "ready") return;
  closing = true;
  try { await app.ed.tuner(false); } catch (_) { } finally { closing = false; }
}

function sync() {
  const up = app.conn === "ready" && !!app.ed && app.ed.hasTuner;
  btn.hidden = !up;
  if (!up) { own = false; hide(); return; }
  app.ed.onTuner = onTuner;
  app.ed.tuner().catch(() => { });                   // (open on the pedal already: shown at once)
}

export function initTuner() {
  dlg = $("tuner"); btn = $("tunerbtn");
  if (!dlg || !btn) return;
  btn.onclick = openTuner;
  dlg.addEventListener("close", closed);
  on("conn", sync);
  // a page hidden (another app, a phone locked) leaves no pedal silent behind it; the iPad app keeps this page in its window
  // behind its other pages, where visibilitychange never fires, and says it itself (ipad/ettorebox/EditorView.swift)
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && dlg.open && own) dlg.close(); });
  window.addEventListener("etb-shown", (e) => { if (e.detail === false && dlg.open && own) dlg.close(); });
}
