// Lesson companion widgets: basic positioning and the GPS signal (slides 8–15).
import {C, COLORS, clear, text, circle, line, rect, polyline, chart, format, clamp, seeded} from "./kit.js";
import {caCode} from "../experiments.js";

// Slide 9 model: every pseudorange carries the same receiver clock error × c.
export function clockErrorRanges(satellites, receiver, clockErrorUs) {
  const bias = C * clockErrorUs * 1e-6;
  return satellites.map(([x, y]) => Math.hypot(x - receiver[0], y - receiver[1]) + bias);
}

// Area-like spread of the pairwise circle intersections nearest the receiver (metres).
export function intersectionSpread(satellites, ranges, receiver) {
  const points = [];
  for (let i = 0; i < satellites.length; i++) {
    for (let j = i + 1; j < satellites.length; j++) {
      const [x1, y1] = satellites[i], [x2, y2] = satellites[j];
      const d = Math.hypot(x2 - x1, y2 - y1), r1 = ranges[i], r2 = ranges[j];
      if (d > r1 + r2 || d < Math.abs(r1 - r2)) continue;
      const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
      const mx = x1 + a * (x2 - x1) / d, my = y1 + a * (y2 - y1) / d;
      const candidates = [[mx + h * (y2 - y1) / d, my - h * (x2 - x1) / d], [mx - h * (y2 - y1) / d, my + h * (x2 - x1) / d]];
      candidates.sort((p, q) => Math.hypot(p[0] - receiver[0], p[1] - receiver[1]) - Math.hypot(q[0] - receiver[0], q[1] - receiver[1]));
      points.push(candidates[0]);
    }
  }
  if (points.length < 2) return {points, spread: Infinity};
  let spread = 0;
  for (const p of points) for (const q of points) spread = Math.max(spread, Math.hypot(p[0] - q[0], p[1] - q[1]));
  return {points, spread};
}

const SLIDE9_SATS = [[-2600, -1700], [2500, -2100], [300, 2600]];
const SLIDE9_RX = [0, 0];

const slide9 = {
  slide: 9,
  title: "Clock error (Delta T)",
  objective: "See why a tiny receiver clock error turns into hundreds of metres, and why a fourth satellite is needed to solve for it.",
  prompts: [
    "Set the clock error to 1 µs. How far does each circle grow?",
    "Make the receiver clock slow (negative error). What happens to the circles now?",
    "Press “Let the receiver solve for Δt”. Why does the receiver need an extra satellite to do this?",
  ],
  notes: "Two-dimensional illustration with three transmitters a few kilometres away so the effect is visible. Real satellites are about 20,000 km away, but the extra range from a clock error is the same: c × Δt.",
  canvas: {width: 720, height: 460},
  controls: [
    {id: "clockUs", type: "range", label: "Receiver clock error Δt", min: -2, max: 2, step: 0.05, value: 1, format: (v) => `${format(v, 2)} µs (${format(C * v * 1e-6, 0)} m)`},
    {id: "showTruth", type: "checkbox", label: "Show true ranges", value: true},
    {id: "solve", type: "button", label: "Let the receiver solve for Δt", action: (state) => { state.solving = true; }},
    {id: "reset", type: "button", label: "Reset", action: (state, api) => { state.solving = false; api.set("clockUs", 1); }},
  ],
  animate: true,
  draw(ctx, state, api) {
    if (state.solving) {
      const next = state.clockUs * Math.exp(-api.dt * 3);
      api.set("clockUs", Math.abs(next) < 0.005 ? 0 : next);
      if (state.clockUs === 0) state.solving = false;
    }
    const {width, height} = api, scale = 0.07, cx = width / 2, cy = height / 2 + 10;
    const toScreen = ([x, y]) => [cx + x * scale, cy - y * scale];
    clear(ctx, width, height);
    const ranges = clockErrorRanges(SLIDE9_SATS, SLIDE9_RX, state.clockUs);
    const truth = clockErrorRanges(SLIDE9_SATS, SLIDE9_RX, 0);
    SLIDE9_SATS.forEach((sat, i) => {
      const [sx, sy] = toScreen(sat);
      if (state.showTruth) circle(ctx, sx, sy, truth[i] * scale, {stroke: COLORS.green, dash: [4, 5]});
      circle(ctx, sx, sy, ranges[i] * scale, {stroke: COLORS.blue, width: 2});
      circle(ctx, sx, sy, 7, {fill: COLORS.gold});
      text(ctx, `SV ${i + 1}`, sx + 10, sy - 8, {size: 12, color: COLORS.gold});
    });
    const {points, spread} = intersectionSpread(SLIDE9_SATS, ranges, SLIDE9_RX);
    for (const p of points) circle(ctx, ...toScreen(p), 4, {fill: COLORS.orange});
    const [rx, ry] = toScreen(SLIDE9_RX);
    line(ctx, rx - 8, ry, rx + 8, ry, {color: COLORS.white, width: 2}); line(ctx, rx, ry - 8, rx, ry + 8, {color: COLORS.white, width: 2});
    text(ctx, "True position", rx + 10, ry + 18, {size: 12, color: COLORS.white});
    const bias = C * state.clockUs * 1e-6;
    text(ctx, `Δt = ${format(state.clockUs, 2)} µs  →  every range is ${bias >= 0 ? "+" : "−"}${format(Math.abs(bias), 0)} m`, 16, 26, {size: 15, weight: "600"});
    text(ctx, "Blue: measured pseudoranges   Green dashed: true ranges   Orange: where pairs of circles cross", 16, height - 14, {size: 12, color: COLORS.muted});
    if (Math.abs(state.clockUs) < 0.01) return {text: "Clock error removed: all three circles meet at one point. The receiver uses a fourth satellite to solve for Δt alongside x, y and z.", tone: "ok"};
    const shape = state.clockUs > 0 ? "too big — they overlap instead of meeting" : "too small — they fail to meet";
    return `The circles are ${shape}. Crossing points are spread over ${Number.isFinite(spread) ? format(spread, 0) + " m" : "an undefined area"}.`;
  },
};

const TRI_TRUTH = [360, 302];
const TRI_START = [[170, 105], [535, 112], [145, 280], [575, 285]];
export function trilaterationRanges(satellites, receiver = TRI_TRUTH) {
  return satellites.map(([x, y]) => Math.hypot(x - receiver[0], y - receiver[1]));
}
export function circleIntersections(a, ra, b, rb) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
  if (!d || d > ra + rb || d < Math.abs(ra - rb)) return [];
  const along = (ra * ra - rb * rb + d * d) / (2 * d);
  const height = Math.sqrt(Math.max(0, ra * ra - along * along));
  const mx = a[0] + along * dx / d, my = a[1] + along * dy / d;
  return [[mx + height * dy / d, my - height * dx / d], [mx - height * dy / d, my + height * dx / d]];
}
export function trilaterationCandidates(satellites, count, receiver = TRI_TRUTH) {
  const used = satellites.slice(0, clamp(count, 1, satellites.length));
  if (used.length < 2) return [];
  const ranges = trilaterationRanges(used, receiver), candidates = [];
  for (let i = 0; i < used.length; i++) for (let j = i + 1; j < used.length; j++) {
    for (const point of circleIntersections(used[i], ranges[i], used[j], ranges[j])) {
      if (!candidates.some((p) => Math.hypot(p[0] - point[0], p[1] - point[1]) < 0.5)) candidates.push(point);
    }
  }
  return candidates;
}
const slide8 = {
  slide: 8, title: "Trilateration", objective: "Build a position fix one range at a time, then connect the fourth measurement to solving the receiver clock.",
  prompts: ["Add a second satellite. Where do the two range circles cross?", "Add a third: which candidate is physically plausible?", "Drag a satellite. Why does the geometry change the quality of the fix?"],
  notes: "A deliberately schematic 2D Earth-and-range drawing; circles stand in for sphere surfaces, and satellite distances are not to scale. A real GPS solution estimates x, y, z and receiver clock bias together from at least four ranges.",
  canvas: {width: 720, height: 420}, canvasLabel: "Interactive range-circle trilateration diagram",
  controls: [{id: "count", type: "range", label: "Satellites used", min: 1, max: 4, step: 1, value: 1, format: (v) => `${v} satellite${v === 1 ? "" : "s"}`}],
  init(state) { state.satellites = TRI_START.map((p) => p.slice()); state.dragging = -1; },
  onPointer({type, x, y}, state) {
    if (type === "down") {
      state.dragging = state.satellites.findIndex(([sx, sy]) => Math.hypot(sx - x, sy - y) < 18);
      return state.dragging >= 0;
    }
    if (type === "move" && state.dragging >= 0) {
      state.satellites[state.dragging] = [clamp(x, 55, 665), clamp(y, 65, 365)]; return true;
    }
    if (type === "up") { const wasDragging = state.dragging >= 0; state.dragging = -1; return wasDragging; }
    return false;
  },
  draw(ctx, state, api) {
    const {width, height} = api, n = clamp(Math.round(state.count), 1, 4), sats = state.satellites || TRI_START;
    clear(ctx, width, height);
    circle(ctx, TRI_TRUTH[0], TRI_TRUTH[1], 48, {fill: "#17345a", stroke: COLORS.green, width: 2});
    text(ctx, "Earth", TRI_TRUTH[0], TRI_TRUTH[1] - 4, {size: 12, align: "center", color: COLORS.green});
    text(ctx, "receiver", TRI_TRUTH[0], TRI_TRUTH[1] + 13, {size: 11, align: "center", color: COLORS.white});
    const ranges = trilaterationRanges(sats.slice(0, n));
    for (let i = 0; i < n; i++) circle(ctx, sats[i][0], sats[i][1], ranges[i], {stroke: COLORS.blue, width: 1.5, dash: [5, 4]});
    for (let i = 0; i < 4; i++) {
      const [sx, sy] = sats[i];
      circle(ctx, sx, sy, 8, {fill: i < n ? COLORS.gold : COLORS.muted, stroke: COLORS.bg, width: 2});
      text(ctx, `SV ${i + 1}${i < n ? " · used" : ""}`, sx + 12, sy - 9, {size: 12, color: i < n ? COLORS.gold : COLORS.muted});
    }
    const candidates = trilaterationCandidates(sats, n);
    if (n >= 2) for (const p of candidates) circle(ctx, p[0], p[1], 5, {fill: Math.hypot(p[0] - TRI_TRUTH[0], p[1] - TRI_TRUTH[1]) < 48 ? COLORS.green : COLORS.pink});
    rect(ctx, 18, 18, 330, 48, {fill: COLORS.panel});
    text(ctx, ["One range: a circle/shell of possible positions.", "Two ranges: two candidate crossings.", "Three ranges reject the off-Earth candidate.", "Fourth range resolves clock bias with x, y and z."][n - 1], 30, 47, {size: 14, color: COLORS.white});
    text(ctx, "Drag any satellite to change the range geometry", 18, height - 16, {size: 12, color: COLORS.muted});
    return n === 4 ? "Four measurements constrain four unknowns: three position coordinates and receiver clock offset." : `${n} of 4 ranges shown. ${n === 1 ? "The locus is still a circle." : n === 2 ? `${candidates.length} intersection candidate${candidates.length === 1 ? "" : "s"} are visible.` : "The third range identifies the plausible Earth-surface solution."}`;
  },
};

export function legacySpectrum(frequencyMHz, chipRateMHz, bandwidthMHz) {
  const x = frequencyMHz / chipRateMHz;
  const sinc = Math.abs(x) < 1e-10 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
  const densityDb = 10 * Math.log10(Math.max(1e-12, sinc * sinc)) + 44 - 10 * Math.log10(chipRateMHz * 1e6);
  const snrDb = 44 - 10 * Math.log10(Math.max(1e-6, bandwidthMHz) * 1e6);
  return {densityDb, snrDb};
}
const slide11 = {
  slide: 11, title: "The legacy GPS signal", objective: "Compare the wide and narrow legacy code spectra and see why a GPS signal can sit below thermal noise.",
  prompts: ["Toggle C/A and P(Y). Which has the wider main lobe?", "Increase receiver bandwidth. What happens to integrated signal-to-noise ratio?", "Read the carrier multipliers relative to the 10.23 MHz fundamental."],
  notes: "Illustrative rectangular-chip sinc² spectra, not a measured spectrum. The signal-to-noise readout uses an assumed received C/N₀ of 44 dB-Hz and ideal thermal noise; receiver losses and filtering are omitted. The noise line is a spectral-density reference.",
  canvas: {width: 720, height: 470},
  controls: [
    {id: "showCa", type: "checkbox", label: "Show C/A", value: true}, {id: "showPy", type: "checkbox", label: "Show P(Y)", value: true},
    {id: "bandwidth", type: "range", label: "Receiver bandwidth", min: 0.5, max: 20, step: 0.5, value: 4, format: (v) => `${format(v, 1)} MHz`},
  ],
  draw(ctx, state, api) {
    const {width, height} = api; clear(ctx, width, height);
    const panels = [{name: "L1 · 1575.42 MHz", x: 54, y: 82, w: 610, h: 125, mult: "154 × 10.23 MHz", py: true}, {name: "L2 · 1227.60 MHz", x: 54, y: 279, w: 610, h: 125, mult: "120 × 10.23 MHz", py: false}];
    for (const p of panels) {
      text(ctx, `${p.name}  ·  ${p.mult}`, p.x, p.y - 20, {size: 14, color: COLORS.white, weight: "600"});
      text(ctx, p.py ? "C/A 1.023 Mcps + P(Y) 10.23 Mcps" : "P(Y) 10.23 Mcps", p.x + p.w, p.y - 20, {size: 11, color: COLORS.muted, align: "right"});
      const map = chart(ctx, {x: p.x, y: p.y, w: p.w, h: p.h, xMin: -15, xMax: 15, yMin: -65, yMax: 5, xLabel: "Frequency offset from carrier (MHz)", yLabel: "Relative PSD (dB/Hz)", xTicks: 6, yTicks: 3, xFormat: (v) => `${v}`, yFormat: (v) => `${v}`});
      line(ctx, p.x, map.py(0), p.x + p.w, map.py(0), {color: COLORS.orange, width: 1.5, dash: [7, 4]});
      if (state.showCa) {
        const pts = []; for (let i = 0; i <= 360; i++) { const f = -15 + i / 12; pts.push([map.px(f), map.py(legacySpectrum(f, 1.023, state.bandwidth).densityDb)]); }
        polyline(ctx, pts, {color: COLORS.blue, width: 2});
      }
      if (state.showPy && p.py) {
        const pts = []; for (let i = 0; i <= 360; i++) { const f = -15 + i / 12; pts.push([map.px(f), map.py(legacySpectrum(f, 10.23, state.bandwidth).densityDb)]); }
        polyline(ctx, pts, {color: COLORS.pink, width: 2});
      }
      text(ctx, "Thermal noise density", p.x + p.w - 8, p.y + 16, {size: 11, color: COLORS.orange, align: "right"});
    }
    const snr = legacySpectrum(0, 1.023, state.bandwidth).snrDb;
    text(ctx, `In ${format(state.bandwidth, 1)} MHz: signal is ${format(Math.abs(snr), 1)} dB ${snr < 0 ? "below" : "above"} integrated thermal noise`, 54, 447, {size: 14, color: snr < 0 ? COLORS.gold : COLORS.green});
    text(ctx, "Blue C/A · Pink P(Y) · orange dashed noise reference", 54, 30, {size: 12, color: COLORS.muted});
    return `Both signals are below the noise in the selected bandwidth (SNR ${format(snr, 1)} dB); correlation recovers the known code.`;
  },
};

const BPSK_CODE = caCode(1);
export function modulationSamples(prn, zoomChips, sampleCount = 320) {
  const code = caCode(prn), n = Math.max(1, Math.round(zoomChips));
  return Array.from({length: sampleCount}, (_, i) => {
    const chipPosition = i / sampleCount * n, chip = Math.floor(chipPosition) % code.length;
    const nav = chipPosition < n ? 1 : -1;
    const ca = code[chip], combined = nav * ca, carrier = Math.cos(2 * Math.PI * chipPosition * 6);
    return {x: i / (sampleCount - 1), nav, ca, combined, carrier, bpsk: combined * carrier};
  });
}
const slide12 = {
  slide: 12, title: "Coarse/Acquisition code", objective: "See how navigation bits and a satellite-specific C/A code combine to flip a carrier's phase.",
  prompts: ["Compare the C/A trace with XOR combined. Why does the combined code change?", "Zoom out to see that a 50 bps navigation bit spans many C/A chips.", "Find phase reversals in the modulated carrier."],
  notes: "The plotted carrier has six illustrative cycles per C/A chip; real L1 carrier cycles are far faster than this display. The first navigation bit is fixed to +1 for clarity, and a 1 ms C/A code repeats 20 times during each 20 ms navigation bit.",
  canvas: {width: 720, height: 440},
  controls: [
    {id: "zoom", type: "range", label: "Visible C/A chips", min: 8, max: 128, step: 8, value: 32, format: (v) => `${v} chips`},
    {id: "nav", type: "checkbox", label: "Navigation data", value: true}, {id: "ca", type: "checkbox", label: "C/A code", value: true},
    {id: "combined", type: "checkbox", label: "XOR combined", value: true}, {id: "carrier", type: "checkbox", label: "Carrier", value: false},
    {id: "bpsk", type: "checkbox", label: "BPSK output", value: true},
  ],
  draw(ctx, state, api) {
    const {width, height} = api; clear(ctx, width, height);
    const rows = [["nav", "Nav bits · 50 bps", COLORS.gold], ["ca", "C/A · 1.023 Mcps", COLORS.blue], ["combined", "Nav × C/A", COLORS.orange], ["carrier", "Carrier", COLORS.muted], ["bpsk", "BPSK · phase reversals", COLORS.green]].filter(([id]) => state[id]);
    const top = 56, rowH = Math.min(64, (height - 92) / Math.max(1, rows.length));
    const samples = modulationSamples(1, state.zoom);
    rows.forEach(([id, label, colour], ri) => {
      const y = top + ri * rowH, mid = y + rowH / 2, amp = rowH * 0.32;
      text(ctx, label, 18, mid - 1, {size: 12, color: colour});
      line(ctx, 180, mid, width - 18, mid, {color: COLORS.faint});
      const pts = samples.map((s) => {
        let value = s[id];
        if (id === "nav") value = s.nav;
        return [180 + s.x * (width - 205), mid - value * amp];
      });
      polyline(ctx, pts, {color: colour, width: id === "carrier" ? 1.3 : 1.8});
      if (id === "bpsk") {
        for (let i = 1; i < samples.length; i++) if (samples[i].combined !== samples[i - 1].combined) {
          const x = 180 + samples[i].x * (width - 205); line(ctx, x, y + 4, x, y + rowH - 4, {color: COLORS.red, width: 1, dash: [3, 3]});
        }
      }
    });
    text(ctx, `One C/A chip ≈ ${(1000 / 1.023).toFixed(2)} µs · 20 ms nav-bit period · zoom: ${state.zoom} chips`, 18, 31, {size: 13, color: COLORS.white});
    text(ctx, "Illustrative carrier rate · red dashed marks code-driven BPSK phase transitions", 18, height - 18, {size: 11, color: COLORS.muted});
    return "Multiplying the carrier by the ±1 combined code leaves its amplitude unchanged and reverses its phase wherever a code bit changes.";
  },
};

const correlationCache = new Map();
export function codeCorrelation(localPrn, receivedPrn) {
  const key = `${localPrn}:${receivedPrn}`;
  if (correlationCache.has(key)) return correlationCache.get(key);
  const local = caCode(localPrn), received = caCode(receivedPrn), size = local.length;
  const scores = Array.from({length: size}, (_, shift) => {
    let total = 0;
    for (let i = 0; i < size; i++) total += local[i] * received[(i - shift + size) % size];
    return total / size;
  });
  correlationCache.set(key, scores);
  return scores;
}
export function shiftedCorrelation(localPrn, receivedPrn, shift) {
  const scores = codeCorrelation(localPrn, receivedPrn);
  return scores[((Math.round(shift) % scores.length) + scores.length) % scores.length];
}
// The received sequence is delayed; the local replica is shifted by the tested phase.
export function delayedCodeCorrelation(localPrn, receivedPrn, shift, delay) {
  return shiftedCorrelation(localPrn, receivedPrn, delay - shift);
}

const slide13 = {
  slide: 13, title: "C/A ranging code", objective: "Match a locally generated PRN against the received code to find its millisecond repeating phase.",
  prompts: ["Choose matching PRNs and search the phase shifts for the hidden delay.", "Reveal the delay or full search if you need a hint, then try a new signal.", "Choose different PRNs: can a non-matching code give a strong lock?"],
  notes: "Uses the shared real 1023-chip C/A sequences for PRNs 1–5 and their exact cyclic, normalised ±1 correlation. The plot is idealised and omits noise, Doppler and multipath. Delay and distance are modulo the 1 ms code period, not an unambiguous absolute range.",
  canvas: {width: 720, height: 420},
  controls: [
    {id: "local", type: "select", label: "Local PRN", options: [["1", "PRN 1"], ["2", "PRN 2"], ["3", "PRN 3"], ["4", "PRN 4"], ["5", "PRN 5"]], value: "1", onChange(state) { state.visited = new Set(); }},
    {id: "received", type: "select", label: "Received PRN", options: [["1", "PRN 1"], ["2", "PRN 2"], ["3", "PRN 3"], ["4", "PRN 4"], ["5", "PRN 5"]], value: "1", onChange(state) { state.visited = new Set(); }},
    {id: "shift", type: "range", label: "Code phase shift", min: 0, max: 1022, step: 1, value: 0, format: (v) => `${v} chips`},
    {id: "revealDelay", type: "checkbox", label: "Reveal delay", value: false},
    {id: "fullSearch", type: "checkbox", label: "Show full search", value: false},
    {id: "newDelay", type: "button", label: "New signal delay", action(state, api) {
      const next = Math.floor(state.delayRng() * 1023);
      state.delay = next === state.delay ? (next + 1) % 1023 : next;
      state.visited = new Set();
      api.set("revealDelay", false); api.set("fullSearch", false);
    }},
  ],
  init(state) {
    state.delayRng = seeded(13013);
    state.delay = Math.floor(state.delayRng() * 1023);
    state.visited = new Set();
  },
  draw(ctx, state, api) {
    const {width, height} = api, local = Number(state.local), received = Number(state.received);
    const phase = clamp(Math.round(state.shift), 0, 1022), delay = state.delay;
    const scoreAt = (shift) => delayedCodeCorrelation(local, received, shift, delay);
    const score = scoreAt(phase);
    state.visited.add(phase);
    clear(ctx, width, height);
    const map = chart(ctx, {x: 58, y: 66, w: 620, h: 250, xMin: 0, xMax: 1022, yMin: -0.15, yMax: 1.05, xLabel: "Tested code phase (chips)", yLabel: "Normalised correlation", xTicks: 6, yTicks: 4, xFormat: (v) => `${Math.round(v)}`, yFormat: (v) => v.toFixed(1)});
    const colour = local === received ? COLORS.blue : COLORS.pink;
    if (state.fullSearch) {
      const points = Array.from({length: 1023}, (_, i) => [map.px(i), map.py(scoreAt(i))]);
      polyline(ctx, points, {color: colour, width: 1.6});
    } else {
      for (const visited of state.visited) circle(ctx, map.px(visited), map.py(scoreAt(visited)), 2.5, {fill: colour});
    }
    line(ctx, map.px(phase), map.py(-0.15), map.px(phase), map.py(score), {color: COLORS.gold, width: 2, dash: [4, 3]});
    circle(ctx, map.px(phase), map.py(score), 5, {fill: COLORS.gold});
    if (state.revealDelay) line(ctx, map.px(delay), map.py(-0.15), map.px(delay), map.py(1.05), {color: COLORS.green, dash: [4, 4]});
    text(ctx, `C/A repeats every 1 ms · tested phase ${phase} chips`, 58, 35, {size: 13, color: COLORS.white});
    text(ctx, `PRN ${local} local × PRN ${received} received · correlation ${format(score, 3)}`, 58, 365, {size: 14, color: COLORS.gold});
    text(ctx, state.revealDelay ? `Received delay: ${delay} chips (green line)` : "Dots show tested phases; the received delay is hidden.", 58, 392, {size: 12, color: COLORS.muted});
    const separation = Math.abs(state.shift - delay), cyclicError = Math.min(separation, 1023 - separation);
    if (local === received && cyclicError <= 0.5) {
      const timeUs = delay / 1.023, distanceKm = C * timeUs / 1e9;
      return {text: `Delay found: ${delay} chips = ${format(timeUs, 2)} µs ≈ ${format(distanceKm, 2)} km of light travel (modulo 1 ms).`, tone: "ok"};
    }
    if (local !== received) return `Cross-correlation ${format(score, 3)}: select the matching PRN to find the delay.`;
    return `Autocorrelation ${format(score, 3)} at this shift. Search for the peak to find the hidden delay.`;
  },
};

export function navMessageState(seconds) {
  const elapsed = Math.max(0, Number.isFinite(seconds) ? seconds : 0), frame = Math.floor(elapsed / 30), within = elapsed % 30;
  const subframe = Math.min(5, Math.floor(within / 6) + 1), word = Math.min(10, Math.floor((within % 6) / 0.6) + 1);
  return {elapsed, frame: frame + 1, withinFrame: within, subframe, word, ephemerisComplete: within >= 18 || frame > 0, almanacPages: Math.min(50, Math.floor(elapsed / 30) * 2 + (within >= 24 ? 1 : 0))};
}
export function timeToEphemeris(startSecond) {
  const start = ((Number(startSecond) % 30) + 30) % 30;
  return start < 18 ? 18 - start : 48 - start;
}
const slide14 = {
  slide: 14, title: "The navigation message", objective: "Explore how a 50 bps stream groups time, clock and orbit information into recurring GPS frames.",
  prompts: ["Play through subframes 1–3. What is collected after 18 seconds?", "Increase playback speed and watch the word highlight move.", "Change the random start time. How long until the next complete ephemeris set?"],
  notes: "The 30-second, 1,500-bit frame and subframe/word boundaries are represented faithfully. Ephemeris availability is simplified to the end of subframe 3 (about 18 s); almanac pages are counted illustratively as two per 30-second frame, with 50 pages spanning 25 frames (12.5 min).", canvas: {width: 720, height: 440}, animate: true,
  controls: [
    {id: "speed", type: "range", label: "Playback speed", min: 1, max: 1000, step: 1, value: 100, format: (v) => `${v}×`},
    {id: "start", type: "range", label: "Random start in frame", min: 0, max: 29.9, step: 0.1, value: 7.3, format: (v) => `${format(v, 1)} s`},
    {id: "play", type: "button", label: "Play / pause", action: (state) => { state.playing = !state.playing; }},
    {id: "newStart", type: "button", label: "New random start", action: (state) => { state.randomSeed = (state.randomSeed || 14) + 1; state.start = Number((seeded(state.randomSeed)() * 30).toFixed(1)); }},
  ],
  init(state) { state.playing = true; state.elapsed = 0; state.randomSeed = 14; },
  draw(ctx, state, api) {
    const {width, height} = api;
    if (state.playing) state.elapsed = (state.elapsed || 0) + api.dt * state.speed;
    const current = navMessageState(state.elapsed || 0); clear(ctx, width, height);
    text(ctx, `Frame ${current.frame} · ${format(current.withinFrame, 1)} / 30 s · 1,500 bits at 50 bps`, 24, 34, {size: 15, color: COLORS.white, weight: "600"});
    const x0 = 34, y0 = 96, w = 652, h = 70, subW = w / 5;
    for (let s = 1; s <= 5; s++) {
      const x = x0 + (s - 1) * subW, active = current.subframe === s;
      rect(ctx, x + 2, y0, subW - 4, h, {fill: active ? "#25436d" : COLORS.panel, stroke: active ? COLORS.gold : COLORS.grid, width: active ? 2 : 1});
      text(ctx, `Subframe ${s}`, x + subW / 2, y0 + 24, {size: 13, align: "center", color: active ? COLORS.gold : COLORS.text});
      text(ctx, ["Clock · health", "Ephemeris", "Ephemeris", "Almanac page", "Almanac page"][s - 1], x + subW / 2, y0 + 48, {size: 11, align: "center", color: COLORS.muted});
    }
    const wordY = 218, wordW = w / 10;
    text(ctx, "Current 30-bit word", x0, wordY - 16, {size: 12, color: COLORS.muted});
    for (let word = 1; word <= 10; word++) {
      const x = x0 + (word - 1) * wordW, active = current.word === word;
      rect(ctx, x + 1, wordY, wordW - 2, 36, {fill: active ? COLORS.orange : COLORS.panel, stroke: COLORS.grid});
      text(ctx, word === 1 ? "TLM" : word === 2 ? "HOW" : `W${word}`, x + wordW / 2, wordY + 23, {size: 11, align: "center", color: active ? COLORS.bg : COLORS.text});
    }
    const epi = current.ephemerisComplete, pageCount = current.almanacPages;
    rect(ctx, 34, 286, 652, 71, {fill: COLORS.panel});
    text(ctx, `Ephemeris: ${epi ? "complete (subframes 1–3 received)" : "collecting (clock/health, then orbit data)"}`, 48, 312, {size: 14, color: epi ? COLORS.green : COLORS.gold});
    text(ctx, `Almanac pages: ${pageCount} / 50  ·  full set takes about 12.5 minutes`, 48, 338, {size: 13, color: COLORS.blue});
    const remain = timeToEphemeris(state.start);
    text(ctx, `Random start at ${format(state.start, 1)} s into frame → about ${format(remain, 1)} s to next complete ephemeris`, 34, 390, {size: 13, color: COLORS.white});
    text(ctx, "TLM = telemetry · HOW = handover word", 34, height - 16, {size: 11, color: COLORS.muted});
    return epi ? `Ephemeris collected. Almanac coverage is ${pageCount} of 50 pages.` : `Reading subframe ${current.subframe}, word ${current.word}; ephemeris needs subframes 1–3.`;
  },
};

export function pCodeSearchSpace(uncertaintySeconds, correlators, dwellSeconds = 0.001) {
  const caCells = 1023 * 2;
  const pCells = Math.max(1, Math.ceil(Math.max(0, uncertaintySeconds) * 10.23e6 * 2));
  const workers = Math.max(1, Math.floor(correlators));
  return {caCells, pCells, ratio: pCells / caCells, caTimeSeconds: caCells / workers * dwellSeconds, pTimeSeconds: pCells / workers * dwellSeconds};
}
function durationLabel(seconds) {
  if (seconds < 1) return `${format(seconds * 1000, 1)} ms`;
  if (seconds < 60) return `${format(seconds, 1)} s`;
  if (seconds < 3600) return `${format(seconds / 60, 1)} min`;
  if (seconds < 86400) return `${format(seconds / 3600, 1)} h`;
  return `${format(seconds / 86400, 1)} days`;
}
const slide15 = {
  slide: 15, title: "Precise P(Y) code", objective: "Compare the code-phase search spaces and understand why C/A is acquired before handing over to P(Y).",
  prompts: ["Start with microseconds of time uncertainty, then extend it to days.", "Increase the number of parallel correlators. How does search time scale?", "Why does finding C/A and reading the handover word help narrow the P(Y) search?"],
  notes: "Search counts use half-chip phase cells and a fixed illustrative 1 ms dwell per cell; the one-week P-code segment is only an approximate long sequence, not a full encrypted implementation. No P(Y) code or decryption is generated. The calculator demonstrates search scaling, not receiver performance.", canvas: {width: 720, height: 420},
  controls: [
    {id: "uncertainty", type: "range", label: "Time uncertainty (log scale)", min: 0, max: 1000, step: 1, value: 520, format: (v) => durationLabel(10 ** (-6 + v / 1000 * (Math.log10(86400 * 7) + 6)))},
    {id: "correlators", type: "range", label: "Parallel correlators", min: 1, max: 10000, step: 1, value: 100, format: (v) => `${v.toLocaleString("en-GB")} correlators`},
  ],
  draw(ctx, state, api) {
    const {width, height} = api, uncertainty = 10 ** (-6 + state.uncertainty / 1000 * (Math.log10(86400 * 7) + 6));
    const result = pCodeSearchSpace(uncertainty, state.correlators); clear(ctx, width, height);
    text(ctx, `Time uncertainty: ${durationLabel(uncertainty)} · ${state.correlators.toLocaleString("en-GB")} parallel correlators`, 24, 34, {size: 14, color: COLORS.white});
    const maxLog = Math.max(4, Math.log10(result.pCells)), left = 210, top = 110, full = 440;
    const caW = full * Math.log10(result.caCells) / maxLog, pW = full * Math.log10(result.pCells) / maxLog;
    text(ctx, "C/A", 42, top + 18, {size: 15, color: COLORS.blue});
    rect(ctx, left, top, Math.max(5, caW), 36, {fill: COLORS.blue});
    text(ctx, `${result.caCells.toLocaleString("en-GB")} phase cells (1,023 chips × 2)`, left + 10, top + 24, {size: 12, color: COLORS.white});
    text(ctx, "P code", 42, top + 86, {size: 15, color: COLORS.pink});
    rect(ctx, left, top + 68, Math.max(5, pW), 36, {fill: COLORS.pink});
    text(ctx, `${result.pCells.toExponential(2)} half-chip cells in uncertainty window`, left + 10, top + 92, {size: 12, color: COLORS.white});
    text(ctx, `P(Y) search space is ${result.ratio.toExponential(2)}× C/A`, 24, 245, {size: 15, color: COLORS.gold, weight: "600"});
    text(ctx, `Idealised serial time at 1 ms per cell: C/A ${durationLabel(result.caTimeSeconds)} · P ${durationLabel(result.pTimeSeconds)}`, 24, 280, {size: 13, color: COLORS.text});
    rect(ctx, 24, 314, 672, 70, {fill: COLORS.panel});
    text(ctx, "Acquire the repeating C/A code first; decode the navigation HOW for timing assistance.", 38, 342, {size: 13, color: COLORS.green});
    text(ctx, "Accurate time narrows the week-long P-code segment search; P(Y) itself remains encrypted.", 38, 367, {size: 12, color: COLORS.muted});
    return `At this uncertainty, P-code search has ${result.pCells.toExponential(2)} phase cells; more parallel correlators reduce time, not the search space.`;
  },
};

export const widgets = [slide8, slide9, slide11, slide12, slide13, slide14, slide15];



