// SPDX-License-Identifier: GPL-3.0-only
// The editor's diary (ettorebox, 2026-12-02). In MIDIWeb on an iPhone the page went black right after the pedal was read.
// The pedal's log showed the page had stopped: its last request answered, nothing sent after. A page that stops cannot
// say where it stopped, so its steps go to the page's storage as they happen, and the next opening shows the last of them.
// - note(): a step, written at once (the last 60 are kept).
// - While a connection is made and first drawn (begin() to settle()), trace() adds every frame in and out and every
//   section's handler, by its file and line (edcore.js emit).
// - Once a second, while the page shows, the time it was last alive.
// - A page hidden or closed ends its record: one that iOS let go in the background says nothing the next time.
// The record of a page that stopped is kept apart (KEY_STOP) until it is dismissed, or until a newer stop replaces it.
const KEY = "ettorebox-diary", KEY_STOP = "ettorebox-diary-stop", MAX = 60, DAY = 864e5;
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (_) { return null; } };
const write = (k, v) => { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (_) { } };

// the last session's record: one that neither ended nor went quiet more than a day ago stopped on the way
{
  const r = read(KEY);
  if (r && !r.end && Array.isArray(r.steps) && r.steps.length && Date.now() - r.beat < DAY) write(KEY_STOP, r);
}
let rec = { t0: Date.now(), steps: [], beat: Date.now(), end: "" }, tracing = false;
const save = () => write(KEY, rec);

export function note(text) {
  rec.steps.push([Date.now() - rec.t0, String(text).slice(0, 140)]);
  if (rec.steps.length > MAX) rec.steps.shift();
  rec.beat = Date.now();
  if (document.visibilityState === "visible") rec.end = "";      // (a step while hidden leaves the record ended)
  save();
}
export const trace = (text) => { if (tracing) note(text); };
export const traced = () => tracing;
// a connection starts: a new record, traced until settle(). Its id: a later settle() of an attempt that another one followed
// leaves the newer record alone
let runs = 0;
export function begin(text) {
  rec = { t0: Date.now(), steps: [], beat: Date.now(), end: "" };
  tracing = true;
  note(text);
  return ++runs;
}
export function settle(text, run = runs) { if (run !== runs) return; note(text); tracing = false; }
// the record of the page that stopped last time: { t0, steps: [[ms, text]], beat }, or null
export const stopped = () => read(KEY_STOP);
export const dismiss = () => write(KEY_STOP, null);
// its last steps as text, for the screen and the clipboard
export function stopText(r, n = 14) {
  const s = (ms) => `+${(ms / 1000).toFixed(2)} s`;
  return [...r.steps.slice(-n).map(([t, x]) => `${s(t)}  ${x}`), `${s(r.beat - r.t0)}  (the page was last alive)`].join("\n");
}

setInterval(() => { if (document.visibilityState === "visible" && !rec.end) { rec.beat = Date.now(); save(); } }, 1000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { rec.end = "hidden"; save(); } else note("the page shown again");
});
addEventListener("pagehide", () => { rec.end = "closed"; save(); });
addEventListener("error", (e) => note(`error: ${e.message} (${String(e.filename || "").split("/").pop()}:${e.lineno})`));
addEventListener("unhandledrejection", (e) => note(`error: ${(e.reason && e.reason.message) || e.reason}`));
