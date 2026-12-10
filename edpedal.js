// SPDX-License-Identifier: GPL-3.0-only
// ettorebox beta 59: the block's model drawn as the gear it stands for, above its settings (the user asked for it: a PHASE 90
// orange with its black knob, a compressor red, a wah a wah, an organ an organ, a Mesa a Mesa). Colours and shapes only: no
// maker's name or logo (the site is public); the label is the model's name as the pedal shows it. The knobs' pointers follow
// the settings, the light is lit while the block is on. pedalArt(label, type, on, vals, sub) -> SVG markup, 240 x 150:
// label the block's ("MOD"), type the model's name, vals the settings (0..100), sub the first setting's text where it names
// the gear (the AMP's NAM model, ACOUSTIC's body). A model with no drawing of its own: a pedal in the block's colour.

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const clamp = (v) => Math.max(0, Math.min(100, Number.isFinite(+v) ? +v : 50));
const ang = (v) => (-135 + 2.7 * clamp(v)) * Math.PI / 180;

// ---- the light (2026-12-02: the gear in three dimensions, as it sits in the chain's grid too): lit from above, a little from
// the left. Each drawing carries these, under ids of its own (pedalArt numbers them: a page shows many drawings at once)
const DEFS = `<defs>` +
  `<linearGradient id="sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.32"/><stop offset="0.08" stop-color="#fff" stop-opacity="0.12"/>` +
  `<stop offset="0.45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.34"/></linearGradient>` +
  `<linearGradient id="ed" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.24"/><stop offset="0.07" stop-color="#000" stop-opacity="0"/>` +
  `<stop offset="0.93" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.3"/></linearGradient>` +
  `<radialGradient id="kn" cx="0.38" cy="0.3" r="0.78"><stop offset="0" stop-color="#fff" stop-opacity="0.6"/><stop offset="0.32" stop-color="#fff" stop-opacity="0.1"/>` +
  `<stop offset="1" stop-color="#000" stop-opacity="0.5"/></radialGradient>` +
  `<radialGradient id="ft" cx="0.4" cy="0.34" r="0.72"><stop offset="0" stop-color="#fbfcfd"/><stop offset="0.55" stop-color="#b9bec4"/><stop offset="1" stop-color="#5a6067"/></radialGradient>` +
  `<radialGradient id="gs"><stop offset="0" stop-color="#000" stop-opacity="0.6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>` +
  `</defs>`;
// a face's light: brighter at its top edge, darker toward its foot and at its sides
const sheen = (x, y, w, hh, rx) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="${rx}" fill="url(#sh)"/><rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="${rx}" fill="url(#ed)"/>`;
// a box: its front edge under it (its depth, seen a little from above), its face, the light on the face
function box(x, y, w, hh, rx, fill, stroke = "#0008", sw = 1.2, d = 4, inner = "") {   // (inner: painted on the face, under the light)
  return `<rect x="${x}" y="${y + d}" width="${w}" height="${hh}" rx="${rx}" fill="${fill}"/><rect x="${x}" y="${y + d}" width="${w}" height="${hh}" rx="${rx}" fill="#000" opacity="0.5"/>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>` + inner + sheen(x, y, w, hh, rx);
}

// ---- parts
function knob(x, y, r, v, fill = "#111", ptr = "#fff", skirt = null) {
  const a = ang(v), px = x + Math.sin(a) * r * 0.78, py = y - Math.cos(a) * r * 0.78;
  return `${skirt ? `<circle cx="${x}" cy="${y + 1.6}" r="${r + 2.5}" fill="#000" opacity="0.45"/><circle cx="${x}" cy="${y}" r="${r + 2.5}" fill="${skirt}" stroke="#0006"/>` +
      `<circle cx="${x}" cy="${y}" r="${r + 2.5}" fill="url(#kn)" opacity="0.6"/>` : ""}` +
    `<circle cx="${x}" cy="${(y + r * 0.24).toFixed(1)}" r="${r}" fill="#000" opacity="0.55"/>` +       // (its side, under the cap)
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="#0008" stroke-width="0.8"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#kn)"/>` +
    `<line x1="${x}" y1="${y}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${ptr}" stroke-width="${Math.max(1.4, r / 4.5)}" stroke-linecap="round"/>`;
}
const led = (x, y, on, c = "#ff3b30") => on
  ? `<circle cx="${x}" cy="${y}" r="7" fill="${c}" opacity="0.28"/><circle cx="${x}" cy="${y}" r="3.2" fill="${c}"/><circle cx="${x - 1}" cy="${y - 1}" r="1.1" fill="#fff" opacity="0.85"/>`
  : `<circle cx="${x}" cy="${y}" r="3" fill="#3a1010" stroke="#0008" stroke-width="0.6"/><circle cx="${x - 0.8}" cy="${y - 0.8}" r="0.9" fill="#fff" opacity="0.25"/>`;
const foot = (x, y) => `<circle cx="${x}" cy="${y + 2.2}" r="10" fill="#000" opacity="0.5"/><circle cx="${x}" cy="${y}" r="10" fill="url(#ft)" stroke="#555" stroke-width="1"/>` +
  `<circle cx="${x}" cy="${y}" r="6.5" fill="url(#ft)" stroke="#888" stroke-width="0.8"/>`;
const shadow = (cx, cy, rx) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="7" fill="url(#gs)"/>`;
function label(x, y, text, fill, size = 12, max = 100) {
  const t = String(text ?? ""), n = Math.max(1, t.length), s = Math.min(size, (max / n) * 1.7);
  return `<text x="${x}" y="${y}" text-anchor="middle" font-size="${s.toFixed(1)}" font-weight="800" letter-spacing="0.04em" fill="${fill}" font-family="inherit">${esc(t)}</text>`;
}
function keyboard(x, y, w, h, n = 14) {                // white keys and their black ones (2 and 3)
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#f4f1ea" stroke="#222" stroke-width="0.8"/>`;
  const kw = w / n;
  for (let i = 1; i < n; i++) s += `<line x1="${(x + i * kw).toFixed(1)}" y1="${y}" x2="${(x + i * kw).toFixed(1)}" y2="${y + h}" stroke="#555" stroke-width="0.6"/>`;
  for (let i = 0; i < n - 1; i++) if ([0, 1, 3, 4, 5].includes(i % 7)) s += `<rect x="${(x + (i + 0.65) * kw).toFixed(1)}" y="${y}" width="${(kw * 0.7).toFixed(1)}" height="${(h * 0.6).toFixed(1)}" fill="#141414"/>`;
  return s;
}

// ---- a stompbox: body, its band, its knobs (n), light, name, footswitch
function stomp(o, name, on, vals) {
  const { c = "#777", k = "#111", p = "#fff", t = "#fff", band = null, n = 3, skirt = null, edge = "#0007", w = 112 } = o;
  const x0 = 120 - w / 2;
  let s = shadow(120, 146, w / 2 + 6) + box(x0, 6, w, 132, 9, c, edge, 1.2, 4, band ? `<rect x="${x0}" y="78" width="${w}" height="30" fill="${band}"/>` : "");
  const m = Math.max(0, Math.min(6, n)), row = (cnt, y, r, off) => {
    let q = "";
    for (let i = 0; i < cnt; i++) q += knob(120 + (i - (cnt - 1) / 2) * (cnt > 2 ? 30 : 36), y, r, vals[off + i], k, p, skirt);
    return q;
  };
  if (m === 1) s += knob(120, 34, 15, vals[0], k, p, skirt);
  else if (m <= 3) s += row(m, 33, 11, 0);
  else if (m === 4) s += row(2, 26, 9, 0) + row(2, 54, 9, 2);
  else s += row(3, 25, 9, 0) + row(m - 3, 53, 9, 3);
  s += led(120, m >= 4 ? 73 : 64, on) + label(120, 98, name, t, 12, w - 14) + foot(120, 124);
  return s;
}

// ---- a treadle seen from above, lying (its toe to the right): WAH, WHAMMY
function treadle(o, name, on, vals) {
  const { c = "#1d1d1d", top = "#2b2b2b", t = "#ccc", panel = null } = o;
  const tilt = clamp(vals[0]) * 0.06;                  // (the toe down a little with the pedal setting)
  let s = shadow(120, 128, 104) + box(10, 34, 220, 82, 12, c, "#0009");
  if (panel) s += `<rect x="16" y="44" width="40" height="66" rx="6" fill="${panel}"/>` + knob(36, 64, 8, vals[1], "#111", "#fff") + knob(36, 92, 8, vals[2], "#111", "#fff");
  const x0 = panel ? 62 : 22;
  s += box(x0, 40 - tilt, 200 - x0 + 2, 71 + 2 * tilt, 9, top, "#000a", 1, 3);
  for (let x = x0 + 14; x < 196; x += 9) s += `<rect x="${x}" y="${48 - tilt}" width="4" height="${58 + 2 * tilt}" rx="2" fill="#000" opacity="0.45"/>`;
  s += `<rect x="200" y="${42 - tilt}" width="20" height="${70 + 2 * tilt}" rx="5" fill="#c7ccd1" opacity="0.9"/>`;
  return s + led(222, 28, on) + label(120, 140, name, t, 11, 150);
}

// ---- an amp: a combo, or a head on its cabinet; looks by the model's name
const AMP_LOOKS = [
  [/TWIN|DELUXE|PRINCETON|SUPER REVERB|BASSMAN|BLACKFACE|CLEAN/, { kind: "combo", tolex: "#151515", panel: "#111", pt: "#ddd", grille: "#c9c9c9", gl: "#9a9a9a", knob: "#f2f2f2", kp: "#111", piping: null }],
  [/AC ?15|AC ?30|VOX/, { kind: "combo", tolex: "#1a1a1a", panel: "#8b3b2a", pt: "#f3e6c8", grille: "#5a3a26", gl: "#c9a24c", diamond: true, knob: "#f0e4c4", kp: "#222", top: true }],
  [/MARK|MESA|RECTO|BOOGIE/, { kind: "head", tolex: "#121212", panel: "#a9afb5", pt: "#111", grille: "#1b1b1b", gl: "#5c5c5c", plate: true, knob: "#111", kp: "#fff" }],
  [/5150|6505|PEAVEY/, { kind: "head", tolex: "#101010", panel: "#191919", pt: "#c9ccd0", grille: "#202020", gl: "#3b3b3b", knob: "#c9ccd0", kp: "#111", redled: true }],
  [/JCM|JVM|PLEXI|SUPER 59|MARSHALL|800|SLO/, { kind: "head", tolex: "#141414", panel: "#c9a43b", pt: "#111", grille: "#b8b09c", gl: "#8a826e", weave: true, knob: "#141414", kp: "#e8d27a", piping: "#eee" }],
  [/SHIRL|FRIED|PRO MOD|SUHR|BOGNER|DUMBLE/, { kind: "head", tolex: "#1c1712", panel: "#2a2a2a", pt: "#d8c79a", grille: "#3b2f24", gl: "#6b5844", knob: "#d8c79a", kp: "#111", piping: "#bfa76a" }],
];
function amp(model, name, on, vals, color) {
  const up = String(model || name).toUpperCase();
  const L = (AMP_LOOKS.find(([re]) => re.test(up)) || [0, { kind: "head", tolex: "#1a1a1a", panel: color, pt: "#111", grille: "#262626", gl: "#444", knob: "#111", kp: "#fff" }])[1];
  let s = shadow(120, 146, 102);
  const panelKnobs = (x, y, w, n, r) => { let q = ""; for (let i = 0; i < n; i++) q += knob(x + (i + 0.5) * (w / n), y, r, vals[i + 1] ?? 50, L.knob, L.kp); return q; };
  const grille = (x, y, w, h) => {
    let q = `<defs><clipPath id="gcl"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/></clipPath></defs><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${L.grille}"/><g clip-path="url(#gcl)">`;
    if (L.diamond) for (let i = -6; i < 14; i++) q += `<line x1="${x + i * 14}" y1="${y}" x2="${x + i * 14 + h}" y2="${y + h}" stroke="${L.gl}" stroke-width="0.8" opacity="0.6"/><line x1="${x + i * 14 + h}" y1="${y}" x2="${x + i * 14}" y2="${y + h}" stroke="${L.gl}" stroke-width="0.8" opacity="0.6"/>`;
    else if (L.weave) for (let i = 0; i < h; i += 4) q += `<line x1="${x}" y1="${y + i}" x2="${x + w}" y2="${y + i}" stroke="${L.gl}" stroke-width="1.2" opacity="0.55"/>`;
    else if (L.plate) q += `<rect x="${x}" y="${y + h - 16}" width="${w}" height="16" fill="#8d949a"/>` + Array.from({ length: 24 }, (_, i) => `<path d="M${x + 4 + i * 7.6} ${y + h - 12} l3 3 l-3 3 l-3 -3z" fill="#b9c0c6"/>`).join("");
    else for (let i = 4; i < w; i += 5) q += `<line x1="${x + i}" y1="${y}" x2="${x + i}" y2="${y + h}" stroke="${L.gl}" stroke-width="0.7" opacity="0.5"/>`;
    return q + "</g>" + sheen(x, y, w, h, 3);
  };
  if (L.kind === "combo") {
    s += box(20, 10, 200, 128, 8, L.tolex, "#000");
    s += `<rect x="28" y="16" width="184" height="30" rx="3" fill="${L.panel}"/>` + panelKnobs(40, 31, 130, 4, 7);
    s += led(194, 31, on, "#ff2d2d") + grille(28, 52, 184, 82) + `<rect x="74" y="116" width="92" height="17" rx="3" fill="#000a"/>` + label(120, 128.5, model || name, "#eee", 10.5, 86);
  } else {
    s += box(20, 8, 200, 41, 6, L.tolex, "#000", 1.2, 3);
    s += `<rect x="28" y="16" width="184" height="28" rx="3" fill="${L.panel}"/>` + panelKnobs(36, 30, 136, 5, 6.5);
    s += led(198, 30, on, L.redled ? "#ff2020" : "#ff3b30");
    s += box(24, 56, 192, 82, 6, L.tolex, "#000") + grille(32, 62, 176, 72);
    if (L.piping) s += `<rect x="31" y="61" width="178" height="76" rx="3" fill="none" stroke="${L.piping}" stroke-width="1.4"/>`;
    s += `<rect x="78" y="94" width="84" height="18" rx="3" fill="#0009"/>` + label(120, 107, model || name, "#eee", 10.5, 78);
  }
  return s;
}

// ---- keys: an organ (its drawbars are the settings), synths, a string machine, an electric piano
function keys(o, name, on, vals) {
  const { body = "#6b3f1f", panel = "#151515", t = "#eee", bars = 0, knobs = 4, kc = "#ddd", kp = "#111", cheeks = null } = o;
  let s = shadow(120, 146, 106) + box(14, 30, 212, 108, 7, body, "#000a");
  if (cheeks) s += `<rect x="14" y="30" width="14" height="112" rx="5" fill="${cheeks}"/><rect x="212" y="30" width="14" height="112" rx="5" fill="${cheeks}"/>`;
  s += `<rect x="30" y="38" width="180" height="46" rx="4" fill="${panel}"/>`;
  if (bars) {
    const C = ["#6b3b1b", "#6b3b1b", "#eee", "#eee", "#111", "#eee", "#111", "#111", "#eee"];
    for (let i = 0; i < bars; i++) {
      const v = clamp(vals[Math.min(i, 4)] ?? 50), hh = 10 + v * 0.26;
      s += `<rect x="${40 + i * 18}" y="42" width="10" height="${hh.toFixed(1)}" rx="2" fill="${C[i % 9]}" stroke="#000a" stroke-width="0.6"/>`;
    }
  } else for (let i = 0; i < knobs; i++) s += knob(48 + i * (130 / Math.max(1, knobs - 1)), 58, 8, vals[i], kc, kp);
  s += led(200, 50, on, "#ff3b30") + keyboard(30, 92, 180, 44, 18) + label(120, 24, name, t, 12, 200);
  return s;
}
function pipes(name, on, vals) {                       // a church organ's front: its pipes
  let s = shadow(120, 146, 100) + box(22, 112, 196, 26, 4, "#5b3a1e", "#000a", 1);
  for (let i = 0; i < 15; i++) {
    const d = Math.abs(i - 7), hh = 92 - d * 9 + clamp(vals[0]) * 0.08, x = 32 + i * 12.4;
    s += `<rect x="${x}" y="${112 - hh}" width="9" height="${hh}" rx="2" fill="url(#pp)" stroke="#555" stroke-width="0.5"/>`;
    s += `<path d="M${x} ${112 - hh * 0.25} l4.5 4 l4.5 -4" fill="none" stroke="#333" stroke-width="0.8"/>`;
  }
  return `<defs><linearGradient id="pp" x1="0" x2="1"><stop offset="0" stop-color="#8b9096"/><stop offset="0.45" stop-color="#eef0f2"/><stop offset="1" stop-color="#7d838a"/></linearGradient></defs>` +
    s + led(206, 126, on) + label(120, 132, name, "#f3e6c8", 11, 150);
}

// ---- a guitar, lying (its head to the right): its body by the model (ACOUSTIC's GUITAR), a 12-string's pegs, a sitar's gourd
const BODIES = [
  [/DREAD/, { lb: 40, ub: 31, waist: 0.8, top: "#e9c787" }], [/GIBS|J-?45/, { lb: 41, ub: 33, waist: 0.82, top: "#e9c787", sun: true }],
  [/TAYL|AUDIT/, { lb: 39, ub: 29, waist: 0.66, top: "#efd29c" }], [/^OM|OM$/, { lb: 37, ub: 28, waist: 0.66, top: "#ecd09a" }],
  [/JUMBO/, { lb: 45, ub: 32, waist: 0.62, top: "#e3bd78", sun: true }], [/PARL/, { lb: 32, ub: 25, waist: 0.68, top: "#d9a96a" }],
  [/NYL|CLASS/, { lb: 36, ub: 28, waist: 0.66, top: "#f0d49a", classic: true }], [/FLAM/, { lb: 35, ub: 27, waist: 0.66, top: "#f6e6b8", classic: true }],
  [/RESO/, { lb: 39, ub: 30, waist: 0.7, top: "#c9cdd2", reso: true }],
];
function bodyPath(Lc, lb, ub, wr) {                    // (the top half, then the bottom; y 75 the guitar's middle)
  const xL = Lc - 0.95 * lb, xw = Lc + 0.9 * lb, Uc = xw + 0.75 * ub, xU = Uc + 0.9 * ub, w = ub * wr, f = (v) => v.toFixed(1);
  const half = (sg) => `C ${f(xL)} ${f(75 - sg * lb * 0.6)} ${f(Lc - lb * 0.5)} ${f(75 - sg * lb)} ${f(Lc)} ${f(75 - sg * lb)} ` +
    `C ${f(Lc + lb * 0.5)} ${f(75 - sg * lb)} ${f(xw - lb * 0.25)} ${f(75 - sg * w)} ${f(xw)} ${f(75 - sg * w)} ` +
    `C ${f(xw + ub * 0.25)} ${f(75 - sg * w)} ${f(Uc - ub * 0.6)} ${f(75 - sg * ub)} ${f(Uc)} ${f(75 - sg * ub)} ` +
    `C ${f(Uc + ub * 0.55)} ${f(75 - sg * ub)} ${f(xU)} ${f(75 - sg * ub * 0.5)} ${f(xU)} 75`;
  const top = half(1), bot = half(-1).replace(/^C/, "");
  return { d: `M ${f(xL)} 75 ${top} M ${f(xL)} 75 C${bot} Z`, xw, Uc, xU };
}
function guitar(o, name, on, vals, sub) {
  const pick = String(sub || name).toUpperCase();
  const B = { lb: 40, ub: 31, waist: 0.8, top: "#e9c787", ...(o.body || (BODIES.find(([re]) => re.test(pick)) || [0, {}])[1]) };
  let s = shadow(118, 140, 106) + `<defs><radialGradient id="sb" cx="0.35" cy="0.5" r="0.7"><stop offset="0.3" stop-color="#e8b25a"/><stop offset="0.75" stop-color="#7a3b12"/><stop offset="1" stop-color="#2a1206"/></radialGradient>` +
    `<radialGradient id="rs"><stop offset="0" stop-color="#f4f6f8"/><stop offset="1" stop-color="#8e959c"/></radialGradient></defs>`;
  const head = 206, fill = B.sun ? "url(#sb)" : B.reso ? "url(#rs)" : B.top;
  if (o.sitar) {
    s += `<rect x="70" y="69" width="${head - 70}" height="12" rx="2" fill="#7a4a22"/>`;
    for (let i = 1; i < 16; i++) s += `<path d="M${70 + i * 8.5} 69 q 2 6 0 12" fill="none" stroke="#e0c890" stroke-width="1.2"/>`;
    s += `<path d="M${head} 66 l18 -4 l0 26 l-18 -4 z" fill="#5b3416"/><circle cx="${head - 26}" cy="60" r="9" fill="#a8642c" stroke="#5b3416"/>`;
    s += `<circle cx="50" cy="75" r="44" fill="#a8642c" stroke="#5b3416" stroke-width="2"/><circle cx="50" cy="75" r="30" fill="#c27c3c" opacity="0.6"/><rect x="34" y="66" width="5" height="18" rx="2" fill="#3a2010"/>`;
    return s + led(226, 132, on) + label(120, 140, name, o.t || "#ddd", 11, 150);
  }
  const Lc = 14 + 0.95 * B.lb, bp = bodyPath(Lc, B.lb, B.ub, B.waist), x1 = bp.xU - 6;
  s += `<rect x="${x1.toFixed(1)}" y="69" width="${(head - x1).toFixed(1)}" height="12" rx="2" fill="#5a3a22"/><rect x="${x1.toFixed(1)}" y="71" width="${(head - x1).toFixed(1)}" height="8" fill="#2a1a10"/>`;
  for (let x = x1 + 10; x < head - 4; x += (head - x1) / 9) s += `<line x1="${x.toFixed(1)}" y1="71" x2="${x.toFixed(1)}" y2="79" stroke="#bbb" stroke-width="0.8"/>`;
  const pegs = o.twelve ? 6 : 3;
  s += `<path d="M${head} 67 l24 -6 l0 28 l-24 -6 z" fill="${B.classic ? "#3a2416" : "#2b1b10"}"/>`;
  if (B.classic) s += `<rect x="${head + 5}" y="68.5" width="15" height="4" rx="2" fill="#0b0b0b"/><rect x="${head + 5}" y="77.5" width="15" height="4" rx="2" fill="#0b0b0b"/>`;
  for (let i = 0; i < pegs; i++) { const x = head + 5 + i * (o.twelve ? 3.4 : 7); s += `<circle cx="${x}" cy="58" r="2.3" fill="#d7d2c4"/><circle cx="${x}" cy="92" r="2.3" fill="#d7d2c4"/>`; }
  s += `<path d="${bp.d}" fill="${fill}" stroke="#3a2210" stroke-width="2" stroke-linejoin="round"/><path d="${bp.d}" fill="url(#sh)"/>`;
  const hx = bp.Uc - B.ub * 0.15;                      // (the soundhole, or the cone)
  if (B.reso) s += `<circle cx="${Lc.toFixed(1)}" cy="75" r="${(B.lb * 0.62).toFixed(1)}" fill="#aeb4ba" stroke="#666"/>` +
    Array.from({ length: 10 }, (_, i) => `<circle cx="${(Lc + Math.cos(i * 0.628) * B.lb * 0.45).toFixed(1)}" cy="${(75 + Math.sin(i * 0.628) * B.lb * 0.45).toFixed(1)}" r="1.8" fill="#555"/>`).join("") +
    `<circle cx="${hx.toFixed(1)}" cy="75" r="${(B.ub * 0.35).toFixed(1)}" fill="#7b8187"/>`;
  else if (o.dark) s += `<rect x="${(Lc - 6).toFixed(1)}" y="60" width="8" height="30" rx="2" fill="#d9d9d9"/><rect x="${(bp.xw + 4).toFixed(1)}" y="60" width="8" height="30" rx="2" fill="#d9d9d9"/>`;
  else s += `<circle cx="${hx.toFixed(1)}" cy="75" r="${(B.ub * 0.42).toFixed(1)}" fill="#1a0e06"/><circle cx="${hx.toFixed(1)}" cy="75" r="${(B.ub * 0.42 + 3).toFixed(1)}" fill="none" stroke="#6b4423" stroke-width="1.5"/>`;
  if (!B.reso && !o.dark) s += `<rect x="${(Lc - 8).toFixed(1)}" y="${B.classic ? 64 : 62}" width="7" height="${B.classic ? 22 : 26}" rx="2" fill="#2a1406"/>`;
  return s + led(226, 132, on) + label(120, 140, name, o.t || "#ddd", 11, 150);
}

// ---- racks: the late-80s stack, an optical leveller, a studio compressor
function rack(o, name, on, vals) {
  const units = o.units || 2;
  let s = shadow(120, 146, 110);
  for (let u = 0; u < units; u++) {
    const y = 22 + u * (o.tall ? 0 : 52), hh = o.tall ? 104 : 46;
    s += box(8, y, 224, hh - 2, 3, o.face || "#1b1b1d", "#000", 1.2, 2);
    s += `<rect x="8" y="${y}" width="14" height="${hh}" fill="#9aa0a6"/><rect x="218" y="${y}" width="14" height="${hh}" fill="#9aa0a6"/>`;
    s += `<rect x="12" y="${y + 6}" width="6" height="3" rx="1.5" fill="#333"/><rect x="222" y="${y + 6}" width="6" height="3" rx="1.5" fill="#333"/>`;
    if (o.vu && u === 0) {
      s += `<rect x="34" y="${y + 14}" width="70" height="44" rx="3" fill="#f3e7bd" stroke="#555"/>` +
        `<path d="M42 ${y + 52} A 30 30 0 0 1 96 ${y + 52}" fill="none" stroke="#333" stroke-width="1"/>` +
        `<line x1="69" y1="${y + 54}" x2="${69 + Math.sin(ang(vals[0]) * 0.55) * 30}" y2="${y + 54 - Math.cos(ang(vals[0]) * 0.55) * 30}" stroke="#c0392b" stroke-width="1.4"/>`;
      s += knob(140, y + 40, 17, vals[0], "#2b2b2b", "#fff", "#c7ccd1") + knob(190, y + 40, 17, vals[1], "#2b2b2b", "#fff", "#c7ccd1");
    } else {
      const n = u === 0 ? 3 : 2;
      for (let i = 0; i < n; i++) s += knob(44 + i * 34, y + 23, 9, vals[(u === 0 ? 0 : 3) + i], "#d0d3d6", "#111");
      for (let i = 0; i < 8; i++) s += `<rect x="${150 + i * 7}" y="${y + 16}" width="5" height="12" fill="${i < 6 ? "#2ecc71" : "#e74c3c"}" opacity="${on && i < 3 + (u + 2) % 5 ? 0.95 : 0.25}"/>`;
      s += `<rect x="150" y="${y + 31}" width="55" height="9" rx="2" fill="#0d2433"/><text x="177" y="${y + 38.5}" text-anchor="middle" font-size="7" fill="#57c8ff" font-family="inherit">${(o.lcd || ["CHORUS", "COMP"])[u] || ""}</text>`;
    }
    s += led(208, y + 10, on, "#ff3b30");
  }
  return s + label(120, 14, name, "#ddd", 11, 200);
}

// ---- tape echoes, a spring tank, a rotary cabinet, a USB interface, an old radio, an EQ's sliders, the feedback
function tape(o, name, on, vals) {
  let s = shadow(120, 146, 104) + box(16, 12, 208, 124, 8, o.c, "#000a");
  s += `<rect x="26" y="20" width="188" height="56" rx="4" fill="${o.panel}"/>`;
  s += `<rect x="34" y="28" width="44" height="34" rx="3" fill="#f3e7bd" stroke="#444"/><path d="M40 56 A 20 20 0 0 1 72 56" fill="none" stroke="#333"/>` +
    `<line x1="56" y1="58" x2="${(56 + Math.sin(ang(vals[1]) * 0.5) * 22).toFixed(1)}" y2="${(58 - Math.cos(ang(vals[1]) * 0.5) * 22).toFixed(1)}" stroke="#c0392b" stroke-width="1.3"/>`;
  for (let i = 0; i < 4; i++) s += knob(98 + i * 28, 46, 9, vals[i], o.k || "#111", "#fff");
  s += `<rect x="40" y="88" width="160" height="40" rx="6" fill="#0d0d0d" stroke="#555"/><circle cx="76" cy="108" r="14" fill="#333" stroke="#777"/><circle cx="164" cy="108" r="14" fill="#333" stroke="#777"/>` +
    `<path d="M76 94 L164 94" stroke="#6b4a2a" stroke-width="2"/><circle cx="76" cy="108" r="4" fill="#999"/><circle cx="164" cy="108" r="4" fill="#999"/>`;
  return s + led(206, 30, on) + label(120, 86, name, o.t || "#eee", 10, 150);
}
function tank(name, on, vals) {
  let s = shadow(120, 146, 108) + box(12, 34, 216, 80, 6, "#8e959c", "#3d4247", 1.4);
  s += `<rect x="24" y="48" width="192" height="56" rx="4" fill="#2c3136"/>`;
  for (const y of [62, 80]) { let d = `M36 ${y}`; for (let i = 0; i < 34; i++) d += ` l2.5 ${i % 2 ? 6 : -6}`; s += `<path d="${d} L204 ${y}" fill="none" stroke="#c7ccd1" stroke-width="1.6"/>`; }
  s += `<circle cx="30" cy="40" r="4" fill="#c0392b"/><circle cx="210" cy="40" r="4" fill="#111"/>`;
  return s + led(222, 128, on) + label(120, 136, name, "#ddd", 11, 150);
}
function leslie(name, on, vals) {
  const turn = clamp(vals[0]) / 100;
  let s = shadow(120, 147, 70) + box(62, 6, 116, 134, 6, "#6e4423", "#2b1708", 1.4);
  for (let i = 0; i < 5; i++) s += `<rect x="70" y="${14 + i * 9}" width="100" height="5" rx="2" fill="#2b1708" opacity="${0.55 + 0.3 * Math.abs(Math.sin(i + turn * 6))}"/>`;
  s += `<rect x="70" y="64" width="100" height="6" fill="#4a2c14"/>`;
  for (let i = 0; i < 6; i++) s += `<rect x="70" y="${78 + i * 9}" width="100" height="5" rx="2" fill="#2b1708" opacity="0.65"/>`;
  return s + led(172, 70, on) + label(120, 140, name, "#f3e6c8", 10, 110);
}
function iface(name, on, vals) {
  let s = shadow(120, 140, 96) + box(26, 40, 188, 82, 10, "#26292d", "#000");
  s += knob(70, 74, 13, vals[0], "#0f1012", "#fff", "#5c6168") + knob(120, 74, 13, vals[1] ?? 50, "#0f1012", "#fff", "#5c6168");
  s += `<rect x="160" y="60" width="34" height="24" rx="3" fill="#0f1012" stroke="#888"/><rect x="168" y="66" width="18" height="12" rx="2" fill="#5c6168"/>`;
  return s + led(178, 106, on, "#2ecc71") + label(120, 32, name, "#ddd", 11, 160);
}
function radio(name, on, vals) {
  let s = shadow(120, 144, 92) + box(34, 18, 172, 116, 26, "#c8a777", "#5a4326", 1.6);
  s += `<rect x="50" y="34" width="84" height="88" rx="14" fill="#6b5236"/>`;
  for (let i = 0; i < 8; i++) s += `<line x1="56" y1="${44 + i * 10}" x2="128" y2="${44 + i * 10}" stroke="#c8a777" stroke-width="2" opacity="0.6"/>`;
  s += `<rect x="146" y="38" width="46" height="22" rx="4" fill="#f3e7bd" stroke="#5a4326"/><line x1="${150 + clamp(vals[0]) * 0.38}" y1="40" x2="${150 + clamp(vals[0]) * 0.38}" y2="58" stroke="#c0392b" stroke-width="1.5"/>`;
  s += knob(158, 92, 10, vals[1], "#3b2a18", "#f3e7bd") + knob(184, 92, 10, vals[2], "#3b2a18", "#f3e7bd");
  return s + led(170, 120, on, "#ffb347") + label(120, 14, name, "#ddd", 10, 160);
}
function sliders(o, name, on, vals, n) {
  const { c = "#f0f0f0", t = "#111", cap = "#111" } = o, w = 150, x0 = 45;
  let s = shadow(120, 146, w / 2 + 6) + box(x0, 6, w, 132, 9, c, "#0007");
  for (let i = 0; i < n; i++) {
    const x = x0 + 22 + i * ((w - 44) / Math.max(1, n - 1)), y = 64 - (clamp(vals[i]) - 50) * 0.42;
    s += `<rect x="${x - 1.5}" y="20" width="3" height="88" rx="1.5" fill="#0005"/><rect x="${x - 7}" y="${y - 4}" width="14" height="8" rx="2" fill="${cap}"/><line x1="${x - 5}" y1="${y}" x2="${x + 5}" y2="${y}" stroke="#fff" stroke-width="1"/>`;
  }
  return s + led(120, 116, on) + label(120, 132, name, t, 11, w - 16);
}
function feedback(name, on, vals) {
  let s = amp("TWIN", name, on, [50, 50, 50, 50, 50], "#333").replace(/<text[^]*?<\/text>/, "");
  const a = 0.3 + clamp(vals[3]) / 150;
  for (let i = 1; i <= 3; i++) { const r = 12 + i * 13; s += `<path d="M${120 + r * 0.8} ${93 - r * 0.6} A ${r} ${r} 0 0 1 ${120 + r * 0.8} ${93 + r * 0.6}" fill="none" stroke="#ffb347" stroke-width="${3 - i * 0.6}" opacity="${on ? a : 0.18}"/>`; }
  return s + `<circle cx="120" cy="93" r="10" fill="#2a2a2a" stroke="#777"/>` + label(120, 128, name, "#eee", 11, 150);
}
function cab(name, on) {                               // (the release's cabinets: their speakers)
  const m = /(\d)\s*X\s*(\d+)/.exec(String(name).toUpperCase()), n = m ? +m[1] : 2;
  let s = shadow(120, 146, 100) + box(22, 10, 196, 128, 6, "#151515", "#000", 1.2, 4, `<rect x="30" y="18" width="180" height="112" rx="3" fill="#2a2724"/>`);
  const pos = n === 1 ? [[120, 76]] : n === 2 ? [[80, 76], [160, 76]] : [[80, 48], [160, 48], [80, 104], [160, 104]];
  for (const [x, y] of pos) s += `<circle cx="${x}" cy="${y}" r="${n >= 4 ? 24 : 32}" fill="#1b1b1b" stroke="#444"/><circle cx="${x}" cy="${y}" r="${n >= 4 ? 8 : 11}" fill="#333"/>`;
  return s + `<rect x="78" y="128" width="84" height="12" rx="3" fill="#0009"/>` + label(120, 137.5, name, "#eee", 9, 78) + led(206, 26, on);
}

// ---- the models: block label, then a test on the model's name -> its drawing
const P = (o) => (name, on, vals) => stomp(o, name, on, vals);
const MODELS = {
  GT: [[/./, P({ c: "#f1f1ef", k: "#141414", t: "#1c1c1c", n: 2 })]],
  CMP: [[/SQUASH|DYNA/, P({ c: "#c8102e", k: "#141414", t: "#fff", n: 3 })], [/STUDIO/, (n, on, v) => rack({ units: 1, face: "#1b1d22", lcd: ["COMP"] }, n, on, v)],
    [/OPTO|LA-2/, (n, on, v) => rack({ units: 1, tall: true, vu: true, face: "#c9cdd1" }, n, on, v)], [/SWELL/, P({ c: "#9fc2d8", k: "#141414", t: "#14324a" })]],
  PIT: [[/^OCTAVER/, P({ c: "#22409a", k: "#141414", t: "#fff", n: 3 })], [/POLY/, P({ c: "#dfe3e8", k: "#141414", t: "#1d3b8b", n: 3 })],
    [/WHAMMY/, (n, on, v) => treadle({ c: "#b3121f", top: "#1b1b1b", t: "#fff", panel: "#7d0d16" }, n, on, v)],
    [/HARMONIZER/, P({ c: "#3a6fc4", k: "#141414", t: "#fff", n: 2 })], [/DETUNE/, P({ c: "#5fb3a1", k: "#141414", t: "#0e2b25", n: 2 })],
    [/LOW OCT/, P({ c: "#3d4f8f", k: "#141414", t: "#fff", n: 5 })], [/12-STRING/, (n, on, v) => guitar({ twelve: true }, n, on, v, "DREAD")],
    [/SMART/, P({ c: "#2c3e50", k: "#141414", t: "#7dffb0", n: 4, band: "#0f2a1a" })]],
  SFX: [[/^WAH/, (n, on, v) => treadle({ c: "#151515", top: "#262626", t: "#ccc" }, n, on, v)],
    [/ENVELOPE/, P({ c: "#b7c0c7", k: "#141414", t: "#1d4e89", n: 4 })], [/AUTO WAH/, P({ c: "#7b3fa0", k: "#141414", t: "#fff", n: 4 })],
    [/RING/, P({ c: "#6b4a2b", k: "#141414", t: "#f3e6c8", n: 3, band: "#1a1a1a" })], [/BIT/, P({ c: "#151515", k: "#39ff14", p: "#111", t: "#39ff14", n: 3 })],
    [/SLICER/, P({ c: "#3a3d42", k: "#141414", t: "#ff5ec4", n: 3 })], [/LO-FI RADIO/, radio], [/SQUARE/, P({ c: "#f39c12", k: "#141414", t: "#1a1a1a", n: 4 })]],
  DRV: [[/TS9|TS-?808|SCREAM/, P({ c: "#2f9e57", k: "#141414", t: "#e9fbe9", n: 3, band: "#7fd39a" })], [/KLON/, P({ c: "#c9a227", k: "#141414", t: "#2a2008", n: 3 })],
    [/M77/, P({ c: "#5a1214", k: "#141414", t: "#f0d0b0", n: 3 })], [/HM-2|SWEDE/, P({ c: "#151515", k: "#141414", p: "#ff8c1a", t: "#ff8c1a", n: 4 })],
    [/TREBLE/, P({ c: "#c4c8cc", k: "#141414", t: "#1a1a1a", n: 3, band: "#8d949a" })]],
  USB: [[/./, iface]],
  EQ: [[/GRAPHIC/, (n, on, v) => sliders({ c: "#f0f0f0", t: "#111", cap: "#111" }, n, on, v, 5)], [/5 BAND/, (n, on, v) => sliders({ c: "#2b2f35", t: "#eee", cap: "#e74c3c" }, n, on, v, 5)],
    [/PARAM/, P({ c: "#1f3f66", k: "#e9edf2", p: "#111", t: "#fff", n: 5 })]],
  MOD: [[/CE CHORUS|CHORUS/, P({ c: "#79b8e0", k: "#141414", t: "#0e2a40", n: 3 })], [/DIMENSION/, P({ c: "#b9c7da", k: "#141414", t: "#1f2d40", n: 2 })],
    [/FLANGER/, P({ c: "#4b2c6b", k: "#141414", t: "#e7d9ff", n: 5 })], [/PHASE 90/, P({ c: "#f08a1c", k: "#141414", t: "#1a1a1a", n: 1 })],
    [/SMALL STONE/, P({ c: "#d4d7da", k: "#141414", t: "#b21e1e", n: 3 })], [/UNI-VIBE/, P({ c: "#4a3324", k: "#e8dcc5", p: "#111", t: "#f3e6c8", n: 3, w: 150 })],
    [/OPTO TREM/, P({ c: "#1a1a1a", k: "#f0e8d8", p: "#111", t: "#f0e8d8", n: 2 })], [/BIAS TREM/, P({ c: "#2e7d7a", k: "#141414", t: "#fff", n: 3 })],
    [/HARMONIC/, P({ c: "#8a5a35", k: "#f0e8d8", p: "#111", t: "#f6ecd8", n: 3 })], [/ROTARY/, leslie], [/VIBRATO/, P({ c: "#57c3b0", k: "#141414", t: "#0d2b26", n: 2 })],
    [/80S RACK|RACK/, (n, on, v) => rack({ units: 2 }, n, on, v)]],
  DLY: [[/DIGITAL/, P({ c: "#f2f2f2", k: "#141414", t: "#1a1a1a", n: 4 })], [/ANALOG/, P({ c: "#21573a", k: "#141414", t: "#e8f6ec", n: 4 })],
    [/MEMORY/, P({ c: "#c4c8cc", k: "#141414", t: "#c45a12", n: 5, w: 130 })], [/EP-3|ECHOPLEX/, (n, on, v) => tape({ c: "#7d8a7f", panel: "#2b2f2b", t: "#f3e6c8" }, n, on, v)],
    [/SPACE/, (n, on, v) => tape({ c: "#151515", panel: "#3f5f46", t: "#e6f3e8" }, n, on, v)], [/REVERSE/, P({ c: "#5b2a86", k: "#141414", t: "#fff", n: 3 })],
    [/LO-FI/, P({ c: "#8c6b46", k: "#141414", t: "#f3e6c8", n: 4 })], [/DUAL/, P({ c: "#355c7d", k: "#141414", t: "#fff", n: 4, band: "#6c8eb0" })]],
  REV: [[/SPRING/, tank], [/ROOM/, P({ c: "#5dade2", k: "#141414", t: "#0e2a40", n: 3 })], [/HALL/, P({ c: "#2e86c1", k: "#141414", t: "#fff", n: 3 })],
    [/CATHEDRAL/, P({ c: "#1b3f63", k: "#e8dcc5", p: "#111", t: "#f3e6c8", n: 3 })], [/PLATE/, P({ c: "#a7b0b8", k: "#141414", t: "#1a1a1a", n: 3, band: "#d7dde2" })],
    [/SHIMMER/, P({ c: "#b39ddb", k: "#141414", t: "#2a1a4a", n: 4 })], [/GATED/, P({ c: "#141414", k: "#ff4fa3", p: "#111", t: "#ff4fa3", n: 3 })],
    [/AMBIENT/, P({ c: "#1f5c5a", k: "#141414", t: "#d8fff6", n: 3 })]],
  SYN: [[/CHURCH/, pipes], [/^ORGAN/, (n, on, v) => keys({ body: "#7a4a24", panel: "#1a1210", bars: 9 }, n, on, v)],
    [/STRINGS/, (n, on, v) => keys({ body: "#1a1a1a", panel: "#e67e22", kc: "#111", kp: "#fff", knobs: 5 }, n, on, v)],
    [/CHOIR/, (n, on, v) => keys({ body: "#3a2f4a", panel: "#cdbfe8", kc: "#1a1a1a", kp: "#fff", knobs: 5 }, n, on, v)],
    [/MONO|PWM/, (n, on, v) => keys({ body: "#1a1a1a", panel: "#1f1f1f", cheeks: "#7a4a24", kc: "#d9d9d9", knobs: 5 }, n, on, v)],
    [/BASS SYNTH/, (n, on, v) => keys({ body: "#2b0f12", panel: "#151515", kc: "#c0392b", kp: "#fff", knobs: 5 }, n, on, v)],
    [/PAD/, (n, on, v) => keys({ body: "#1d2733", panel: "#0f2f44", kc: "#7fd3ff", kp: "#111", knobs: 5 }, n, on, v)],
    [/RHODES/, (n, on, v) => keys({ body: "#121212", panel: "#2a2a2a", kc: "#c8c8c8", kp: "#111", knobs: 5 }, n, on, v)],
    [/FLUTE/, (n, on, v) => keys({ body: "#8b5a2b", panel: "#2a1a10", kc: "#e8dcc5", kp: "#111", knobs: 5 }, n, on, v)],
    [/SITAR/, (n, on, v) => guitar({ sitar: true, t: "#f3e6c8" }, n, on, v)], [/BARITONE/, (n, on, v) => guitar({ dark: true, body: { lb: 38, ub: 29, waist: 0.62, top: "#1e1e1e" } }, n, on, v)],
    [/12-STRING/, (n, on, v) => guitar({ twelve: true }, n, on, v, "DREAD")], [/FEEDBACK/, feedback],
    [/ACOUSTIC/, (n, on, v, sub) => guitar({}, n, on, v, sub)]],
};
export function pedalArt(label, type, on, vals = [], sub = "", color = "#777") {
  const name = String(type ?? ""), up = name.toUpperCase(), v = Array.from({ length: 6 }, (_, i) => clamp(vals[i]));
  let body;
  if (label === "AMP") body = amp(up === "NAM" ? sub : name, name, on, v, color);
  else if (label === "CAB") body = cab(name, on);
  else {
    const hit = (MODELS[label] || []).find(([re]) => re.test(up));
    body = hit && hit[1] ? hit[1](name, on, v, sub) : stomp({ c: color, k: "#141414", t: "#111", n: Math.min(5, vals.length || 3) }, name, on, v);
  }
  // its gradients and clips under ids of its own: the same drawing twice shares them, two different ones never do
  let k = 5381;
  for (let i = 0; i < body.length; i++) k = (k * 33 + body.charCodeAt(i)) >>> 0;
  const u = k.toString(36), art = (DEFS + body).replace(/id="([a-z]+)"/g, `id="$1-${u}"`).replace(/url\(#([a-z]+)\)/g, `url(#$1-${u})`);
  return `<svg viewBox="0 0 240 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(name)}${on ? ", on" : ", off"}">${art}</svg>`;
}
