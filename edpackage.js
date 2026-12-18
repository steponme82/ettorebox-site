// SPDX-License-Identifier: GPL-3.0-only
// ettorebox web editor: the sound package (ettorebox beta 65), the presets panel's "Sounds…" menu. All a pedal keeps that makes
// its sounds (presets with their scenes and path B, the boosts, the NAM captures, the settings if asked: docs/pxpack.js) saved
// to a file, loaded from one, or, in the iPad app, copied straight between the BlackBox and the pedal in the app: the app's Web
// MIDI (ipad/web/webmidi.js) offers, apart, the pedal the editor is not on (EttoreboxWebMidi.other).

import { app, $, h, say, task, confirmDialog, menu, download, plural, slotName, sleep } from "./edcore.js";
import { Editor } from "./pxedit.js";
import { pedalKey } from "./pxlib.js";
import { readPackage, writePackage, checkPackage, describe, exactFor } from "./pxpack.js";
import { refreshSlots, refreshState, loadBank, comparing, setCompare, save } from "./edpresets.js";
import { refreshAssets, library } from "./edmodels.js";
import { loadGlobals, refreshTables } from "./edmidi.js";

const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

// ---- the other pedal, in the iPad app: { name: "BlackBox" | "iPad", requestMIDIAccess } or null ----
const otherSide = () => { const o = globalThis.EttoreboxWebMidi && globalThis.EttoreboxWebMidi.other; return o && o.name ? o : null; };
async function openOther(o) {
  const ed = new Editor(await o.requestMIDIAccess({ sysex: true }), { timeout: 2500 });
  let info = null;
  for (let i = 0; i < 3 && !info; i++) { info = await ed.connect(); if (!info) await sleep(600); }
  if (!info) {
    throw new Error(o.name === "BlackBox" ? "the BlackBox does not answer: switch it on and connect it (Bluetooth MIDI or a USB-C cable), then try again"
      : "the pedal in this app does not answer: close the app and open it again");
  }
  return ed;
}

// ---- before a pedal's presets are loaded one after another: its unsaved changes ----
async function settleHere(what) {
  if (comparing()) await setCompare(false);
  if (!app.st || !app.st.dirty) return true;
  const r = await confirmDialog({ title: `Save the changes to ${app.st.preset.name}?`,
    body: `${slotName(app.st.slot)} has changes that are not saved. ${what} loads every preset, which drops them.`,
    confirm: "Save first", other: { label: "Drop the changes", value: "drop" } });
  if (r === false) return false;
  if (r === true && !(await save())) return false;
  return true;
}
async function settleOther(ed, name, what) {
  const st = await ed.state();
  if (!st.dirty) return true;
  const r = await confirmDialog({ title: `Save the changes on the ${name}?`,
    body: `On the ${name}, ${slotName(st.slot)} ${st.preset.name} has changes that are not saved. ${what} loads every preset there, which drops them.`,
    confirm: "Save them there first", other: { label: "Drop the changes", value: "drop" } });
  if (r === false) return false;
  if (r === true && (await ed.save(st.slot))) { say(`The ${name} could not write its memory.`, "err"); return false; }
  return true;
}

// ---- after: the editor reads its pedal again ----
async function reread(all) {
  await refreshState();
  if (!all) return;
  await refreshSlots();
  loadBank();
  await refreshAssets("nam");
  await loadGlobals();
  await refreshTables();
}

// what replacing does, said before it is done. counts: { presets, captures, settings (the package has them), missing [names] }
// -> null (cancelled) or { settings: the box ticked }
async function confirmReplace(counts, where, title, go, note = "") {
  const box = h("input", { type: "checkbox", id: "pkg-set" });
  const body = h("div", {},
    h("p", { text: `This replaces every preset and capture ${where} with ${plural(counts.presets, "preset")} (with their scenes) and ${plural(counts.captures, "capture")}.` }),
    h("p", { class: "dim", text: "A place free there becomes free here, an empty capture place is emptied here. The presets that play a capture find it in the same place." }),
    counts.missing.length ? h("p", { class: "dim", text: `Not coming along: ${counts.missing.join(", ")}. Those places stay as they are.` }) : null,
    note ? h("p", { class: "dim", text: note }) : null,
    counts.settings ? h("label", { class: "check" }, box, " Also the settings: the Chocolate, the expression pedal, the base switches, GUITAR TONE, the EQ, TAILS (never the INPUT level, the outputs, BT POWER)") : null);
  const ok = await confirmDialog({ title, body, confirm: go, danger: true });
  return ok === true ? { settings: !!box.checked } : null;
}
const countsOf = (pkg) => ({ presets: pkg.presets.filter((e) => !e.free).length, captures: pkg.nam ? pkg.nam.slots.filter((s) => s.data).length : 0,
  settings: !!(pkg.globals || pkg.map), missing: pkg.missing.map((m) => `capture ${m} (its pedal could not send it back)`) });
const notes = (warn) => (warn.length ? ` ${warn.join(" ")}` : "");

// ---- to a file ----
async function exportFile() {
  if (!app.ed || app.conn !== "ready") return;
  if (!(await settleHere("Saving the package"))) return;
  await task("Saving all your sounds", async (progress) => {
    const pkg = await readPackage(app.ed, { lib: library(), cat: app.cat }, progress);
    await reread(false);
    download(`ettorebox-sounds-${pedalKey(app.info.identity).toLowerCase()}-${stamp()}.json`, JSON.stringify(pkg));
    const miss = pkg.missing.length ? ` Not in it: ${plural(pkg.missing.length, "capture")} the pedal could not send back (${pkg.missing.join(", ")}): update it to ettorebox beta 65.` : "";
    return { text: `Saved: ${describe(pkg)}.${miss}`, kind: miss ? "info" : "ok" };
  });
}

// ---- from a file (this menu, or the panel's Import button with a package) ----
export async function importPackage(o, fileName) {
  let pkg;
  try { pkg = checkPackage(o); } catch (e) { say(`${fileName}: ${e.message}.`, "err"); return; }
  if (!app.ed || app.conn !== "ready") { say("Connect the pedal first.", "err"); return; }
  const exact = exactFor(pkg, app.info);
  const ask = await confirmReplace(countsOf(pkg), "on this pedal", `Load all the sounds in ${fileName}?`, "Replace everything",
    exact ? "" : "The package comes from another firmware: the presets come by their blocks' names, without their scenes.");
  if (!ask) return;
  if (!(await settleHere("Loading the package"))) return;
  await task("Loading all the sounds", async (progress) => {
    const r = await writePackage(app.ed, pkg, { lib: library(), cat: app.cat, settings: ask.settings }, progress);
    await reread(true);
    return r.warn.length ? { text: `Loaded, with notes.${notes(r.warn)}`, kind: "info" } : `Loaded: ${describe(pkg)}.`;
  });
}
async function importFileInput(input) {
  const f = input.files && input.files[0];
  input.value = "";
  if (!f) return;
  let o;
  try { o = JSON.parse(await f.text()); } catch (_) { say(`${f.name} is not an ettorebox sound package.`, "err"); return; }
  await importPackage(o, f.name);
}

// ---- between the two pedals of the iPad app: dir "from" the other one into this one, "to" this one into the other ----
async function copyWith(o, dir) {
  if (!app.ed || app.conn !== "ready") return;
  let other = null;
  try { other = await openOther(o); } catch (e) { say(`Not copied: ${e.message}.`, "err"); return; }
  try {
    const name = o.name, src = dir === "from" ? other : app.ed, dst = dir === "from" ? app.ed : other;
    const there = dir === "from" ? "here" : `on the ${name}`, srcName = dir === "from" ? `the ${name}` : "this pedal";
    // what is replaced, told from the source's lists before anything is read
    const sl = await src.list(), nl = src.hasNam ? await src.namList() : null, used = nl ? nl.models.filter((m) => m.user && m.used) : [];
    const counts = { presets: sl.filter((s) => s.saved).length, captures: used.length, settings: src.hasScenes10 || src.hasPedalLearn,
      missing: used.length && !src.hasNamRead ? [`the captures ${srcName} holds, unless this app's library has them (its firmware is older than ettorebox beta 65)`] : [] };
    const exact = !!src.info.cat && src.info.cat === dst.info.cat;
    const ask = await confirmReplace(counts, there, dir === "from" ? `Copy all the sounds from the ${name} here?` : `Copy all the sounds here to the ${name}?`,
      "Copy everything", exact ? "" : "The two pedals run different firmware: the presets go by their blocks' names, without their scenes. Put the same ettorebox on both to copy them whole.");
    if (!ask) return;
    if (!(await settleHere("Copying"))) return;
    if (!(await settleOther(other, name, "Copying"))) return;
    if (!exact && !(await task(`Reading the ${name}'s catalogue`, async (progress) => { await other.catalog((f) => progress(f)); return ""; }))) return;
    const catOf = (ed) => (ed === app.ed ? app.cat : ed.cat);
    await task(dir === "from" ? `Copying from the ${name}` : `Copying to the ${name}`, async (progress) => {
      const pkg = await readPackage(src, { lib: library(), cat: catOf(src) }, (f, t) => progress(f * 0.45, t && `Reading ${srcName}: ${t}`));
      const r = await writePackage(dst, pkg, { lib: library(), cat: catOf(dst), settings: ask.settings },
        (f, t) => progress(0.45 + f * 0.55, t && `Writing ${dir === "from" ? "here" : `the ${name}`}: ${t}`));
      await reread(dst === app.ed);
      const warn = [...pkg.missing.map((m) => `Capture ${m} did not come along (its pedal could not send it back).`), ...r.warn];
      return warn.length ? { text: `Copied ${there}, with notes.${notes(warn)}`, kind: "info" } : { text: `Copied ${there}: ${describe(pkg)}.`, kind: "ok" };
    });
  } catch (e) {
    say(`Not copied: ${e.message}.`, "err");
  } finally { other.close(); }
}

// ---- the presets panel's button ----
export function initPackage() {
  const b = $("pkg"), input = $("pkgfile");
  if (!b || !input) return;
  input.onchange = () => importFileInput(input);
  b.onclick = () => {
    const ready = !!app.ed && app.conn === "ready", why = "Connect the pedal first", o = otherSide();
    menu(b, [
      { label: "Save all my sounds to a file", run: exportFile, disabled: !ready, why },
      { file: "pkgfile", label: "Load all the sounds from a file…", disabled: !ready, why },
      o && "-",
      o && { label: `Copy everything from the ${o.name} here`, run: () => copyWith(o, "from"), disabled: !ready, why },
      o && { label: `Copy everything here to the ${o.name}`, run: () => copyWith(o, "to"), disabled: !ready, why },
    ]);
  };
}
