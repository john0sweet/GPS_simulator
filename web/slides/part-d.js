import {COLORS, clear, text, line, circle, rect, polyline, chart, skyPlot, worldMap, walkerPositions, GPS_WALKER, lookAngles, R_EARTH_M, clamp, format} from "./kit.js";
const rad = (d) => d * Math.PI / 180;
const deg = (r) => r * 180 / Math.PI;
const finite = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;

function invertMatrix(matrix) {
  const n = matrix.length;
  if (!n || matrix.some((row) => row.length !== n)) return null;
  const a = matrix.map((row, i) => [...row, ...Array.from({length: n}, (_, j) => i === j ? 1 : 0)]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (!Number.isFinite(a[pivot][col]) || Math.abs(a[pivot][col]) < 1e-11) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const scale = a[col][col];
    for (let j = 0; j < 2 * n; j++) a[col][j] /= scale;
    for (let row = 0; row < n; row++) if (row !== col) {
      const factor = a[row][col];
      for (let j = 0; j < 2 * n; j++) a[row][j] -= factor * a[col][j];
    }
  }
  return a.map((row) => row.slice(n));
}

// ENU position and receiver-clock DOP from unit line-of-sight vectors.
export function calculateDop(satellites) {
  if (!Array.isArray(satellites) || satellites.length < 4) return null;
  const h = satellites.map(({azimuth, elevation}) => {
    const az = rad(finite(azimuth)), el = rad(finite(elevation));
    return [-Math.cos(el) * Math.sin(az), -Math.cos(el) * Math.cos(az), -Math.sin(el), 1];
  });
  const normal = Array.from({length: 4}, (_, i) => Array.from({length: 4}, (_, j) => h.reduce((sum, row) => sum + row[i] * row[j], 0)));
  const q = invertMatrix(normal);
  if (!q) return null;
  const v = [q[0][0], q[1][1], q[2][2], q[3][3]];
  if (v.some((x) => !Number.isFinite(x) || x < -1e-8)) return null;
  const root = (x) => Math.sqrt(Math.max(0, x));
  return {covariance: q, gdop: root(v.reduce((a, b) => a + b, 0)), pdop: root(v[0] + v[1] + v[2]), hdop: root(v[0] + v[1]), vdop: root(v[2]), tdop: root(v[3])};
}
const DOP_PRESETS = {
  spread: [[0, 25], [58, 38], [126, 28], [205, 48], [272, 35], [326, 20]],
  overhead: [[0, 76], [60, 82], [125, 72], [190, 80], [250, 74], [315, 83]],
  line: [[35, 25], [45, 50], [38, 72], [225, 28], [220, 54], [230, 76]],
};
function dopPositions(preset = "spread", count = 6) {
  const source = DOP_PRESETS[preset] || DOP_PRESETS.spread;
  return Array.from({length: clamp(Math.round(count), 4, 8)}, (_, i) => [...source[i % source.length]]);
}
const slide26 = {
  slide: 26, title: "Satellite geometry (DOP)", objective: "Explore how satellite directions amplify range error into position and clock uncertainty.",
  prompts: ["Drag a satellite to spread the sky plot. Which DOP values improve?", "Try the overhead and line presets. Why is altitude poorly determined when every satellite is high?", "Change UERE: does geometry change, or only the resulting error estimate?"],
  notes: "The ENU geometry matrix contains unit line-of-sight vectors and a receiver-clock column; DOP values come from the diagonal of (HᵀH)⁻¹. The horizontal ellipse is the one-sigma covariance scaled by UERE. Measurements are treated as independent and equally precise; real receivers use elevation weighting and other error models.",
  canvas: {width: 720, height: 480}, canvasLabel: "Draggable satellite sky plot and geometry error ellipse",
  controls: [
    {id: "count", type: "range", label: "Satellites", min: 4, max: 8, step: 1, value: 6},
    {id: "uere", type: "range", label: "User equivalent range error", min: 0.5, max: 10, step: 0.5, value: 3, format: (v) => `${format(v, 1)} m`},
    {id: "spread", type: "button", label: "Good spread", action: (s) => { s.preset = "spread"; s.positions = dopPositions("spread", s.count); }},
    {id: "overhead", type: "button", label: "All overhead", action: (s) => { s.preset = "overhead"; s.positions = dopPositions("overhead", s.count); }},
    {id: "line", type: "button", label: "Line", action: (s) => { s.preset = "line"; s.positions = dopPositions("line", s.count); }},
  ],
  init(state) { state.preset = "spread"; state.positions = dopPositions("spread", state.count); state.dragIndex = -1; },
  draw(ctx, state, api) {
    const {width, height} = api; clear(ctx, width, height);
    if (!Array.isArray(state.positions)) state.positions = dopPositions(state.preset, state.count);
    const wanted = clamp(Math.round(finite(state.count, 6)), 4, 8);
    while (state.positions.length < wanted) state.positions.push([...DOP_PRESETS[state.preset || "spread"][state.positions.length % 6]]);
    state.positions.length = wanted;
    const cx = 248, cy = 250, radius = 174, project = skyPlot(ctx, cx, cy, radius);
    text(ctx, "Drag the satellites to change geometry", cx, 30, {size: 14, align: "center", weight: "600"});
    state.positions.forEach(([az, el], i) => { const [x, y] = project(az, el); circle(ctx, x, y, 9, {fill: COLORS.red, stroke: COLORS.white}); text(ctx, String(i + 1), x + 12, y + 4, {size: 11}); });
    const dop = calculateDop(state.positions.map(([azimuth, elevation]) => ({azimuth, elevation})));
    rect(ctx, 472, 67, 230, 300, {fill: COLORS.panel, stroke: COLORS.faint}); text(ctx, "Geometry factors", 490, 94, {size: 15, weight: "600"});
    if (!dop) { text(ctx, "Geometry is singular", 490, 145, {size: 14, color: COLORS.gold}); text(ctx, "Spread directions or add satellites", 490, 172, {size: 12, color: COLORS.muted}); return "This geometry cannot provide a stable four-unknown solution. Spread the satellites across the sky."; }
    [["GDOP", dop.gdop], ["PDOP", dop.pdop], ["HDOP", dop.hdop], ["VDOP", dop.vdop], ["TDOP", dop.tdop]].forEach(([label, value], i) => { text(ctx, label, 494, 130 + i * 31, {size: 13, color: COLORS.muted}); text(ctx, format(value, 2), 680, 130 + i * 31, {size: 14, align: "right", color: value > 8 ? COLORS.gold : COLORS.white}); });
    const q = dop.covariance, a = q[0][0] * state.uere ** 2, b = q[0][1] * state.uere ** 2, d = q[1][1] * state.uere ** 2;
    const angle = 0.5 * Math.atan2(2 * b, a - d), root = Math.sqrt((a - d) ** 2 + 4 * b * b);
    const major = Math.sqrt(Math.max(0, (a + d + root) / 2)), minor = Math.sqrt(Math.max(0, (a + d - root) / 2)), scale = Math.min(7, 120 / Math.max(major, minor, 0.01));
    ctx.save(); ctx.translate(585, 335); ctx.rotate(-angle); ctx.beginPath(); ctx.ellipse(0, 0, Math.max(4, major * scale), Math.max(4, minor * scale), 0, 0, Math.PI * 2); ctx.strokeStyle = COLORS.orange; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    circle(ctx, 585, 335, 3, {fill: COLORS.white}); text(ctx, "1σ horizontal error ellipse", 585, 363, {size: 11, align: "center", color: COLORS.muted});
    text(ctx, `Approx. horizontal RMS: ${format(dop.hdop * state.uere, 1)} m`, 490, 397, {size: 12, color: COLORS.orange});
    text(ctx, `Approx. 3-D error: ${format(dop.pdop * state.uere, 1)} m`, 490, 420, {size: 12, color: COLORS.muted});
    return `HDOP × UERE ≈ ${format(dop.hdop * state.uere, 1)} m horizontal RMS; PDOP × UERE ≈ ${format(dop.pdop * state.uere, 1)} m 3-D error. Drag a satellite to change geometry.`;
  },
  onPointer(event, state) {
    const cx = 248, cy = 250, radius = 174;
    if (event.type === "down") {
      let best = 22, index = -1;
      state.positions.forEach(([az, el], i) => { const r = (90 - el) / 90 * radius, a = rad(az), distance = Math.hypot(event.x - cx - Math.sin(a) * r, event.y - cy + Math.cos(a) * r); if (distance < best) { best = distance; index = i; } });
      state.dragIndex = index; return index >= 0;
    }
    if (event.type === "move" && state.dragIndex >= 0) {
      const dx = event.x - cx, dy = event.y - cy, r = clamp(Math.hypot(dx, dy), 0, radius);
      state.positions[state.dragIndex] = [(deg(Math.atan2(dx, -dy)) + 360) % 360, 90 - r / radius * 90]; return true;
    }
    if (event.type === "up") { const was = state.dragIndex >= 0; state.dragIndex = -1; return was; }
    return false;
  },
};

export function ionosphereDelayM(tecU, frequencyHz, elevationDeg, shellHeightKm = 350) {
  const f = finite(frequencyHz, 0), el = rad(clamp(finite(elevationDeg), 0, 90));
  if (!(f > 0)) return 0;
  const earth = 6371e3, shell = earth + shellHeightKm * 1000;
  const mapping = 1 / Math.sqrt(Math.max(1e-6, 1 - (earth * Math.cos(el) / shell) ** 2));
  return 40.3 * Math.max(0, finite(tecU)) * 1e16 / f ** 2 * mapping;
}
const FREQS = {L1: 1575.42e6, L2: 1227.60e6, L5: 1176.45e6};
export function ionosphereFreeResidualM(tecU, elevationDeg) {
  const f1 = FREQS.L1, f2 = FREQS.L2, d1 = ionosphereDelayM(tecU, f1, elevationDeg), d2 = ionosphereDelayM(tecU, f2, elevationDeg);
  return (f1 ** 2 * d1 - f2 ** 2 * d2) / (f1 ** 2 - f2 ** 2);
}
const slide27 = {
  slide: 27, title: "Atmospheric delay", objective: "See how elevation and frequency affect ionospheric delay and how dual-frequency measurements remove most of it.",
  prompts: ["Compare day and night TEC. What happens to each frequency?", "Lower the elevation: how does the longer slant path change the delay?", "Compare the L1 broadcast-model residual with the ideal L1/L2 ionosphere-free combination."],
  notes: "A thin-shell mapping at 350 km and the first-order 1/f² ionosphere model are used. A 10 TECU vertical column gives roughly 1.6 m of L1 delay at zenith (about 5 m at a low elevation); the broadcast model is represented as removing half. The ideal dual-frequency combination cancels the first-order ionosphere, not higher-order terms. Troposphere is shown as a smaller, non-dispersive contribution.",
  canvas: {width: 720, height: 460},
  controls: [
    {id: "elevation", type: "range", label: "Satellite elevation", min: 5, max: 90, step: 1, value: 30, format: (v) => `${v}°`},
    {id: "tec", type: "range", label: "Vertical TEC", min: 2, max: 80, step: 1, value: 20, format: (v) => `${v} TECU`},
    {id: "mask", type: "range", label: "Receiver mask angle", min: 0, max: 30, step: 1, value: 10, format: (v) => `${v}°`},
    {id: "day", type: "button", label: "Daytime TEC", action: (s, api) => api.set("tec", 35)},
    {id: "night", type: "button", label: "Night-time TEC", action: (s, api) => api.set("tec", 8)},
  ],
  draw(ctx, state, api) {
    const {width, height} = api; clear(ctx, width, height);
    const elevation = clamp(finite(state.elevation, 30), 0, 90), mask = clamp(finite(state.mask, 10), 0, 90), shellH = 350;
    const earthR = 68, shellR = earthR * (1 + shellH / 6371), ox = 166, oy = 186;
    circle(ctx, ox, oy, shellR, {stroke: COLORS.pink, width: 2}); circle(ctx, ox, oy, earthR, {fill: "#203c62", stroke: COLORS.blue, width: 2});
    text(ctx, "Ionosphere shell", ox, oy - shellR - 12, {align: "center", size: 12, color: COLORS.pink}); text(ctx, "Earth", ox, oy + 5, {align: "center", size: 13});
    const rx = ox + earthR * 0.76, ry = oy - earthR * 0.65; circle(ctx, rx, ry, 5, {fill: COLORS.white}); text(ctx, "Receiver", rx + 7, ry + 2, {size: 11});
    const length = 200, a = rad(elevation), sx = rx + Math.cos(a) * length, sy = ry - Math.sin(a) * length;
    line(ctx, rx, ry, sx, sy, {color: elevation < mask ? COLORS.muted : COLORS.orange, width: 3, dash: elevation < mask ? [6, 5] : []}); circle(ctx, sx, sy, 6, {fill: COLORS.red}); text(ctx, "Satellite", sx - 4, sy - 12, {size: 11, align: "right"});
    text(ctx, `Elevation ${format(elevation, 0)}° · mask ${format(mask, 0)}°`, 26, 355, {size: 12, color: elevation < mask ? COLORS.gold : COLORS.muted});
    const values = [FREQS.L1, FREQS.L2, FREQS.L5].map((f) => ionosphereDelayM(state.tec, f, elevation));
    const residual = values[0] * 0.5, tropo = 0.12 / Math.max(0.25, Math.sin(rad(Math.max(elevation, 5))));
    const rows = [["L1 raw", values[0], COLORS.blue], ["L2 raw", values[1], COLORS.green], ["L5 raw", values[2], COLORS.gold], ["L1 after broadcast", residual, COLORS.orange], ["L1/L2 ionosphere-free", Math.abs(ionosphereFreeResidualM(state.tec, elevation)), COLORS.pink]];
    const x = 330, maxValue = Math.max(6, ...rows.map((r) => r[1])); text(ctx, "Ionospheric range delay", x, 40, {size: 15, weight: "600"});
    rows.forEach(([label, value, color], i) => { const y = 87 + i * 47; text(ctx, label, x, y + 14, {size: 12}); rect(ctx, x + 150, y, 153 * value / maxValue, 18, {fill: color}); text(ctx, `${format(value, 2)} m`, x + 305, y + 14, {size: 12, align: "right"}); });
    line(ctx, 320, 337, 690, 337, {color: COLORS.faint}); text(ctx, `Troposphere (smaller, non-dispersive): ≈ ${format(tropo, 2)} m`, x, 365, {size: 12, color: COLORS.muted});
    text(ctx, `Slant path factor ≈ ${format(values[0] / Math.max(ionosphereDelayM(state.tec, FREQS.L1, 90), 1e-9), 2)}× zenith`, x, 389, {size: 12, color: COLORS.muted});
    return elevation < mask ? `Below the ${mask}° mask: the receiver would normally exclude this low-elevation satellite. The slant path is longer, so its ionosphere delay is larger.` : `At ${elevation}° elevation, L1 delay is ${format(values[0], 2)} m; the simple broadcast correction leaves about ${format(residual, 2)} m.`;
  },
};

export function ephemerisErrorM(ageHours) { const h = Math.max(0, finite(ageHours)); return 0.1 + 1.2 * h; }
export function multipathErrorM(speedKmh, staticAmplitudeM = 1) { return Math.max(0, staticAmplitudeM) / (1 + Math.max(0, finite(speedKmh)) * 0.16); }
const slide28 = {
  slide: 28, title: "Orbit, receiver noise and multipath", objective: "Compare three distinct range-error sources and see why receiver design and motion matter.",
  prompts: ["Increase ephemeris age: how quickly does the orbit prediction error grow?", "Compare the C/A and P(Y) tracking scatter.", "Raise receiver speed. How does averaging reduce the multipath bias?"],
  notes: "Ephemeris error uses a simple illustrative growth curve (not a navigation-message prediction); 2.5 m is a representative scale. Receiver tracking scatter is illustrative and contrasts about 3 m for C/A with 0.3 m for P(Y). The multipath path and correlation curve are conceptual; moving-receiver averaging is represented by a speed-dependent attenuation and is not universal.",
  canvas: {width: 720, height: 460},
  controls: [
    {id: "mode", type: "select", label: "Error source", options: [["orbit", "Ephemeris / orbit"], ["noise", "Receiver noise"], ["multipath", "Multipath"]], value: "orbit"},
    {id: "age", type: "range", label: "Ephemeris age", min: 0, max: 12, step: 0.5, value: 2, format: (v) => `${format(v, 1)} h`},
    {id: "code", type: "select", label: "Tracked code", options: [["ca", "C/A code"], ["py", "P(Y) code"]], value: "ca"},
    {id: "speed", type: "range", label: "Receiver speed", min: 0, max: 100, step: 5, value: 0, format: (v) => `${v} km/h`},
  ],
  draw(ctx, state, api) {
    const {width, height} = api; clear(ctx, width, height);
    if (state.mode === "orbit") {
      text(ctx, "Broadcast orbit prediction vs. true path", 30, 39, {size: 16, weight: "600"});
      const x0 = 70, y0 = 260; polyline(ctx, [[x0, y0], [220, 220], [370, 175], [530, 126], [650, 92]], {color: COLORS.green, width: 3});
      polyline(ctx, [[x0, y0 + 8], [220, 229], [370, 185], [530, 139], [650, 109]], {color: COLORS.blue, width: 2, dash: [7, 5]});
      text(ctx, "True satellite orbit", 482, 70, {size: 12, color: COLORS.green}); text(ctx, "Broadcast ephemeris", 482, 88, {size: 12, color: COLORS.blue});
      const error = ephemerisErrorM(state.age); line(ctx, 565, 125, 565, 125 + Math.min(100, error * 13), {color: COLORS.orange, width: 3});
      text(ctx, `Illustrative orbit error: ${format(error, 1)} m`, 30, 353, {size: 15, color: COLORS.orange});
      return `At ${format(state.age, 1)} h age, this illustrative ephemeris model gives about ${format(error, 1)} m orbit error (representative scale, not a forecast).`;
    }
    if (state.mode === "noise") {
      const sigma = state.code === "py" ? 0.3 : 3.0, cx = 210;
      text(ctx, "Tracking jitter around the true code delay", 30, 39, {size: 16, weight: "600"}); line(ctx, cx, 74, cx, 292, {color: COLORS.white, dash: [5, 5]});
      for (let i = 0; i < 50; i++) {
        const v = Math.sin((i + 1) * 921) * 43758.5453, frac = v - Math.floor(v), v2 = Math.sin((i + 5) * 74.4) * 9271.33;
        circle(ctx, cx + (frac - 0.5) * sigma * 42, 90 + (i % 10) * 19 + (v2 - Math.floor(v2) - 0.5) * 10, 3, {fill: state.code === "py" ? COLORS.green : COLORS.blue});
      }
      line(ctx, 58, 312, 362, 312, {color: COLORS.grid, width: 2}); text(ctx, "Early", 58, 337, {size: 12, color: COLORS.muted}); text(ctx, "Late", 362, 337, {size: 12, align: "right", color: COLORS.muted});
      const halfWidth = state.code === "py" ? 18 : 70;
      text(ctx, "Code correlation peak", 500, 94, {size: 12, align: "center", color: COLORS.muted});
      polyline(ctx, [[430, 250], [500 - halfWidth, 250], [500, 137], [500 + halfWidth, 250], [570, 250]], {color: state.code === "py" ? COLORS.green : COLORS.blue, width: 3});
      line(ctx, 500, 128, 500, 258, {color: COLORS.faint, dash: [4, 4]});
      text(ctx, state.code === "py" ? "P(Y): ≈ 0.10 µs/chip" : "C/A: ≈ 0.98 µs/chip", 500, 280, {size: 12, align: "center", color: COLORS.text});
      text(ctx, `Illustrative 1σ range scatter: ${format(sigma, 1)} m`, 30, 383, {size: 15, color: COLORS.orange});
      return `${state.code === "py" ? "P(Y)" : "C/A"} tracking jitter is represented as about ${format(sigma, 1)} m range scatter. Actual performance depends on receiver and signal conditions.`;
    }
    const speed = clamp(finite(state.speed), 0, 100), err = multipathErrorM(speed);
    text(ctx, "A building creates a delayed reflection", 28, 38, {size: 15, weight: "600"});
    rect(ctx, 515, 87, 100, 150, {fill: COLORS.panel, stroke: COLORS.faint}); text(ctx, "Building", 565, 168, {size: 13, align: "center"});
    circle(ctx, 100, 210, 10, {fill: COLORS.gold}); text(ctx, "Satellite", 100, 185, {size: 12, align: "center"}); rect(ctx, 265, 206, 54, 35, {fill: COLORS.blue}); text(ctx, "Receiver", 292, 262, {size: 12, align: "center"});
    line(ctx, 110, 214, 265, 214, {color: COLORS.green, width: 3}); polyline(ctx, [[110, 225], [200, 125], [515, 125], [470, 240], [319, 230]], {color: COLORS.orange, width: 2});
    text(ctx, "direct", 176, 206, {size: 11, color: COLORS.green}); text(ctx, "reflected", 400, 118, {size: 11, color: COLORS.orange});
    const bx = 75, by = 332, peakX = bx + 195; polyline(ctx, [[bx, by], [peakX, by - 47], [peakX + 8, by - 47], [bx + 530, by]], {color: COLORS.blue, width: 3});
    polyline(ctx, [[bx + 70, by], [peakX + 55, by - 22], [peakX + 67, by - 22], [bx + 300, by]], {color: COLORS.orange, width: 2, dash: [5, 4]});
    line(ctx, peakX, by - 57, peakX, by + 7, {color: COLORS.white, dash: [3, 4]}); line(ctx, peakX + err * 8, by - 29, peakX + err * 8, by + 6, {color: COLORS.orange, width: 2});
    text(ctx, `Moving ${speed} km/h`, 30, 413, {size: 13, color: COLORS.muted}); text(ctx, `Residual range bias ≈ ${format(err, 2)} m`, 245, 413, {size: 14, color: COLORS.orange});
    return `Multipath adds a delayed copy of the signal. In this illustrative model, motion averages the bias from 1.0 m to ${format(err, 2)} m.`;
  },
};

const GNSS_SYSTEMS = [
  {id: "gps", name: "GPS", color: COLORS.red, config: GPS_WALKER},
  {id: "galileo", name: "Galileo", color: COLORS.green, config: {planes: 3, perPlane: 8, inclinationDeg: 56, altitudeKm: 23222, phaseDeg: 7}},
  {id: "glonass", name: "GLONASS", color: COLORS.orange, config: {planes: 3, perPlane: 8, inclinationDeg: 64.8, altitudeKm: 19100, phaseDeg: 5}},
  {id: "beidou", name: "BeiDou", color: COLORS.gold, config: {planes: 3, perPlane: 8, inclinationDeg: 55, altitudeKm: 21528, phaseDeg: 9}},
  {id: "navic", name: "NavIC", color: COLORS.pink},
  {id: "qzss", name: "QZSS", color: "#72d5ff"},
];
const slide73Controls = [
  {id: "latitude", type: "range", label: "Latitude", min: -60, max: 75, step: 1, value: 51, format: (v) => `${v}°`},
  {id: "longitude", type: "range", label: "Longitude", min: -180, max: 180, step: 1, value: 0, format: (v) => `${v}°`},
  {id: "time", type: "range", label: "Time in day", min: 0, max: 24, step: 1, value: 12, format: (v) => `${String(v).padStart(2, "0")}:00`},
  {id: "mask", type: "range", label: "Elevation mask", min: 0, max: 45, step: 1, value: 10, format: (v) => `${v}°`},
  ...GNSS_SYSTEMS.map((system) => ({id: system.id, type: "checkbox", label: system.name, value: true})),
];
function highOrbitPositions(geoLongitudes, igso = [], hours = 0) {
  const radius = R_EARTH_M + 35786e3, phase = 2 * Math.PI * hours / 23.9345;
  const position = (longitude, latitude) => {
    const lon = rad(longitude), lat = rad(latitude), r = radius * Math.cos(lat);
    return [r * Math.cos(lon), r * Math.sin(lon), radius * Math.sin(lat)];
  };
  return [...geoLongitudes.map((lon) => position(lon, 0)), ...igso.map(({longitude, inclination, phaseOffset}) => {
    const angle = phase + phaseOffset;
    return position(longitude + 5 * Math.cos(angle), inclination * Math.sin(angle));
  })];
}
function satellitesForSystem(system, hours) {
  if (system.id === "navic") return highOrbitPositions([55, 83, 111], [0, 1, 2, 3].map((i) => ({longitude: 83, inclination: 29, phaseOffset: i * Math.PI / 2})), hours);
  if (system.id === "qzss") return highOrbitPositions([135], [0, 1, 2].map((i) => ({longitude: 135, inclination: 43, phaseOffset: i * 2 * Math.PI / 3})), hours);
  const sats = walkerPositions(system.config, hours);
  if (system.id === "beidou") sats.push(...highOrbitPositions([80, 110, 140], [0, 1, 2].map((i) => ({longitude: 110, inclination: 55, phaseOffset: i * 2 * Math.PI / 3})), hours));
  return sats;
}export function countVisibleConstellations(latitude, longitude, hours, maskDeg, enabled = {}) {
  return Object.fromEntries(GNSS_SYSTEMS.map((system) => [system.id, enabled[system.id] === false ? 0 : satellitesForSystem(system, hours).reduce((n, sat) => n + (lookAngles(latitude, longitude, sat).elevation >= maskDeg ? 1 : 0), 0)]));
}
const slide73 = {
  slide: 73, title: "Other constellations", objective: "Compare idealised sky visibility across GNSS constellations and see how combining systems increases choice.",
  prompts: ["Move the location and time. Which constellation has the most satellites above the mask?", "Toggle systems off. How does the combined in-view total change?", "Try a higher mask angle. Why do low-elevation satellites disappear first?"],
  notes: "The sky plot uses idealised Walker-like orbits from public approximate plane, inclination and altitude parameters. BeiDou adds approximate high-orbit spacecraft; NavIC and QZSS use illustrative regional GEO/IGSO-like samples. This is not a live almanac or guaranteed view prediction.",
  canvas: {width: 720, height: 480}, controls: slide73Controls,
  draw(ctx, state, api) {
    const {width, height} = api; clear(ctx, width, height);
    const lat = finite(state.latitude, 51), lon = finite(state.longitude, 0), hours = finite(state.time, 12), mask = finite(state.mask, 10);
    const enabled = Object.fromEntries(GNSS_SYSTEMS.map((s) => [s.id, Boolean(state[s.id])]));
    const counts = countVisibleConstellations(lat, lon, hours, mask, enabled), cx = 238, cy = 250, project = skyPlot(ctx, cx, cy, 166);
    for (const system of GNSS_SYSTEMS) if (enabled[system.id]) for (const sat of satellitesForSystem(system, hours)) {
      const angle = lookAngles(lat, lon, sat);
      if (angle.elevation >= mask) { const [x, y] = project(angle.azimuth, angle.elevation); circle(ctx, x, y, 3.5, {fill: system.color}); }
    }
    rect(ctx, 438, 54, 258, 370, {fill: COLORS.panel, stroke: COLORS.faint});
    text(ctx, `Location ${format(lat, 0)}° ${format(lon, 0)}° · ${String(hours).padStart(2, "0")}:00`, 454, 81, {size: 12, color: COLORS.muted});
    let total = 0;
    GNSS_SYSTEMS.forEach((system, i) => { const y = 117 + i * 37; circle(ctx, 462, y - 4, 5, {fill: system.color}); text(ctx, system.name, 477, y, {size: 13, color: enabled[system.id] ? COLORS.text : COLORS.muted}); text(ctx, enabled[system.id] ? `${counts[system.id]} in view` : "off", 678, y, {size: 12, align: "right", color: system.color}); total += counts[system.id]; });
    line(ctx, 454, 344, 680, 344, {color: COLORS.grid}); text(ctx, "Combined total", 454, 375, {size: 14, weight: "600"}); text(ctx, String(total), 678, 375, {size: 18, align: "right", color: COLORS.green, weight: "600"});
    text(ctx, `Elevation mask ${mask}° · idealised sky`, 454, 404, {size: 11, color: COLORS.muted});
    return `${total} idealised satellites are above the ${mask}° mask across enabled systems at this location and time. Actual availability varies.`;
  },
};

export function augmentationErrors(distanceKm) {
  const d = Math.max(0, finite(distanceKm));
  return {without: 5.2 + 0.006 * d, withCorrections: 0.8 + 0.012 * d + 0.00006 * d * d};
}
const slide85 = {
  slide: 85, title: "Augmentation concepts", objective: "See how a nearby reference station can estimate shared errors and send corrections to a rover.",
  prompts: ["Move the rover farther from the base. How does decorrelation change the corrected error?", "Compare rover error with and without corrections.", "Why are satellite clock, orbit and nearby atmospheric errors partly common to both receivers?"],
  notes: "This conceptual DGPS model combines common satellite clock/orbit and local atmospheric errors, then lets the residual grow quadratically with base-rover distance. Values are illustrative, not accuracy guarantees. Real augmentation systems have separate monitoring, integrity, latency and coverage requirements.",
  canvas: {width: 720, height: 440}, animate: true,
  controls: [
    {id: "distance", type: "range", label: "Base-to-rover distance", min: 1, max: 300, step: 1, value: 25, format: (v) => `${v} km`},
    {id: "broadcast", type: "button", label: "Animate correction broadcast", action: (s) => { s.broadcastAt = 0; s.animateBroadcast = true; }},
  ],
  init(state) { state.animateBroadcast = false; state.broadcastAt = 0; },
  draw(ctx, state, api) {
    const {width, height} = api; clear(ctx, width, height);
    const distance = clamp(finite(state.distance, 25), 1, 300), errors = augmentationErrors(distance), xBase = 105, xRover = 105 + distance / 300 * 300, y = 145;
    circle(ctx, xBase, y, 13, {fill: COLORS.green}); text(ctx, "Base", xBase, y + 34, {align: "center", size: 12});
    circle(ctx, xRover, y, 13, {fill: COLORS.blue}); text(ctx, "Rover", xRover, y + 34, {align: "center", size: 12}); line(ctx, xBase + 15, y, xRover - 15, y, {color: COLORS.grid, width: 2});
    text(ctx, `${distance} km`, (xBase + xRover) / 2, y + 59, {size: 12, align: "center", color: COLORS.muted}); text(ctx, "Shared clock / orbit / atmosphere", 28, 49, {size: 13, color: COLORS.orange});
    [[-16, "clock"], [0, "orbit"], [16, "atmosphere"]].forEach(([dy, label]) => { line(ctx, 330, 73 + dy, 402, 73 + dy, {color: COLORS.orange, width: 2, dash: [5, 4]}); text(ctx, label, 413, 77 + dy, {size: 11, color: COLORS.muted}); });
    if (state.animateBroadcast) { state.broadcastAt = (finite(state.broadcastAt) + api.dt * 0.65) % 1; circle(ctx, xBase + 15 + (xRover - xBase - 30) * state.broadcastAt, y, 6, {fill: COLORS.gold}); }
    text(ctx, "Illustrative rover position error", 28, 252, {size: 15, weight: "600"});
    const max = Math.max(8, errors.without * 1.1), bx = 260, bw = 390;
    text(ctx, "Without corrections", 28, 295, {size: 13}); rect(ctx, bx, 278, bw * errors.without / max, 23, {fill: COLORS.red}); text(ctx, `${format(errors.without, 1)} m`, bx + bw * errors.without / max + 8, 295, {size: 12});
    text(ctx, "With base corrections", 28, 337, {size: 13}); rect(ctx, bx, 320, bw * errors.withCorrections / max, 23, {fill: COLORS.green}); text(ctx, `${format(errors.withCorrections, 1)} m`, bx + bw * errors.withCorrections / max + 8, 337, {size: 12});
    text(ctx, "Common errors cancel best when receivers are close; residuals grow with separation.", 28, 397, {size: 12, color: COLORS.muted});
    return `At ${distance} km separation, the illustrative rover error falls from ${format(errors.without, 1)} m to ${format(errors.withCorrections, 1)} m with corrections.`;
  },
};

export function augmentationAccuracy(distanceKm) {
  const d = Math.max(0, finite(distanceKm));
  return {standalone: 5 + d * 0.004, sbas: 1.5 + d * 0.0015, gbas: 0.35 + d * 0.025};
}
const SCENARIOS = {enroute: {label: "En-route", limit: 10}, approach: {label: "Approach", limit: 3}, precision: {label: "Precision landing", limit: 0.5}};
const slide86 = {
  slide: 86, title: "SBAS vs GBAS", objective: "Contrast wide-area satellite augmentation with local airport augmentation as distance and accuracy needs change.",
  prompts: ["Choose an approach scenario. Which curves meet its illustrative accuracy need?", "Move farther from the GBAS reference: what happens to local accuracy?", "Why is SBAS useful over a wide region while GBAS can be more precise close to an airport?"],
  notes: "The chart is a conceptual comparison, not a certification or aviation minima source. SBAS represents a wide-area correction service delivered via geostationary satellite; GBAS represents local airport corrections distributed over a VHF data link. Distance slopes and scenario thresholds are illustrative only.",
  canvas: {width: 720, height: 455},
  controls: [
    {id: "scenario", type: "select", label: "Illustrative operation", options: [["enroute", "En-route"], ["approach", "Approach"], ["precision", "Precision landing"]], value: "approach"},
    {id: "distance", type: "range", label: "Distance from local GBAS", min: 0, max: 100, step: 1, value: 20, format: (v) => `${v} km`},
  ],
  draw(ctx, state, api) {
    const {width, height} = api; clear(ctx, width, height);
    const plot = chart(ctx, {x: 78, y: 62, w: 570, h: 270, xMin: 0, xMax: 100, yMin: 0, yMax: 12, xLabel: "Distance from local reference station (km)", yLabel: "Illustrative horizontal error (m)", xTicks: 5, yTicks: 4, yFormat: (v) => format(v, 0)});
    const curve = (key, color) => { const points = []; for (let d = 0; d <= 100; d += 2) points.push([plot.px(d), plot.py(augmentationAccuracy(d)[key])]); polyline(ctx, points, {color, width: 3}); };
    curve("standalone", COLORS.red); curve("sbas", COLORS.green); curve("gbas", COLORS.blue);
    const scenario = SCENARIOS[state.scenario] || SCENARIOS.approach, y = plot.py(scenario.limit); line(ctx, 78, y, 648, y, {color: COLORS.gold, width: 2, dash: [7, 5]});
    [["Standalone", COLORS.red, 420, 25], ["SBAS", COLORS.green, 540, 25], ["GBAS", COLORS.blue, 420, 44]].forEach(([name, color, x, y]) => { line(ctx, x, y, x + 20, y, {color, width: 3}); text(ctx, name, x + 26, y + 4, {size: 11}); });
    const d = finite(state.distance), vals = augmentationAccuracy(d);
    text(ctx, `${scenario.label} illustrative need: ${format(scenario.limit, 1)} m`, 82, 373, {size: 13, color: COLORS.gold});
    text(ctx, `At ${format(d, 0)} km: standalone ${format(vals.standalone, 1)} m · SBAS ${format(vals.sbas, 1)} m · GBAS ${format(vals.gbas, 1)} m`, 82, 402, {size: 12});
    const meets = Object.entries(vals).filter(([, value]) => value <= scenario.limit).map(([name]) => name.toUpperCase());
    return `At ${format(d, 0)} km, illustrative ${scenario.label.toLowerCase()} threshold is ${scenario.limit} m. Meets it here: ${meets.length ? meets.join(", ") : "none"}.`;
  },
};

const SBAS_AREAS = [
  {id: "waas", name: "WAAS", status: "Operational", center: [-100, 38], rx: 42, ry: 25, color: COLORS.blue},
  {id: "egnos", name: "EGNOS", status: "Operational", center: [15, 50], rx: 24, ry: 16, color: COLORS.green},
  {id: "msas", name: "MSAS", status: "Operational", center: [137, 36], rx: 20, ry: 15, color: COLORS.orange, labelOffset: [75, -42]},
  {id: "gagan", name: "GAGAN", status: "Operational", center: [78, 21], rx: 18, ry: 17, color: COLORS.gold},
  {id: "sdcm", name: "SDCM", status: "Operational / expanding", center: [70, 58], rx: 45, ry: 27, color: COLORS.pink},
  {id: "kass", name: "KASS", status: "Operational / expanding", center: [127, 37], rx: 10, ry: 10, color: "#72d5ff", labelOffset: [90, 15]},
  {id: "bdsbas", name: "BDSBAS", status: "Service deployment", center: [105, 32], rx: 25, ry: 20, color: "#bd8cff", labelOffset: [130, 57]},
  {id: "southpan", name: "SouthPAN", status: "Initial service / expanding", center: [145, -30], rx: 31, ry: 21, color: "#5de1b6"},
];
export function sbasCoverageAt(latitude, longitude, enabled = {}) {
  return SBAS_AREAS.filter((area) => {
    if (enabled[area.id] === false) return false;
    const dx = ((((longitude - area.center[0] + 540) % 360) - 180) * Math.cos(rad(latitude))), dy = latitude - area.center[1];
    return (dx / area.rx) ** 2 + (dy / area.ry) ** 2 <= 1;
  }).map((area) => area.name);
}
const slide87 = {
  slide: 87, title: "Global SBAS coverage", objective: "Explore approximate satellite-based augmentation service regions and identify overlaps at a chosen point.",
  prompts: ["Click North America, Europe, Japan and Australia. Which service regions cover each point?", "Toggle one region off. How does the selected-location list change?", "Why should these simple regions not be treated as official service boundaries?"],
  notes: "The ellipses are rough geographic illustrations, not official footprints or guarantees of service. Regional status labels summarize commonly published operational or deployment descriptions and can change; consult service providers and current aviation notices for authoritative coverage and status.",
  canvas: {width: 720, height: 440}, controls: SBAS_AREAS.map((area) => ({id: area.id, type: "checkbox", label: `${area.name} · ${area.status}`, value: true})),
  init(state) { state.selected = [0, 0]; },
  draw(ctx, state, api) {
    const {width, height} = api; clear(ctx, width, height); const map = worldMap(ctx, 15, 50, 690, 325, api.redraw);
    for (const area of SBAS_AREAS) if (state[area.id]) {
      const [x, y] = map.project(...area.center), rx = area.rx / 360 * 690, ry = area.ry / 180 * 325;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = `${area.color}24`; ctx.fill(); ctx.strokeStyle = area.color; ctx.lineWidth = 2; ctx.stroke();
      const [labelX, labelY] = area.labelOffset ? [x + area.labelOffset[0], y + area.labelOffset[1]] : [x, y];
      if (area.labelOffset) line(ctx, x, y, labelX - 4, labelY, {color: area.color, width: 1.5});
      text(ctx, area.name, labelX, labelY, {align: area.labelOffset ? "right" : "center", size: 11, color: area.color, weight: "600"});
    }
    const [lon, lat] = state.selected || [0, 0], [px, py] = map.project(lon, lat); circle(ctx, px, py, 6, {fill: COLORS.white, stroke: COLORS.red, width: 2});
    const enabled = Object.fromEntries(SBAS_AREAS.map((area) => [area.id, Boolean(state[area.id])])), covered = sbasCoverageAt(lat, lon, enabled);
    rect(ctx, 24, 386, 672, 38, {fill: COLORS.panel, stroke: COLORS.faint});
    text(ctx, `Selected ${format(lat, 1)}° lat, ${format(lon, 1)}° lon · ${covered.length ? covered.join(", ") : "no enabled illustrative area"}`, 36, 410, {size: 12, color: covered.length ? COLORS.green : COLORS.gold});
    return covered.length ? `This point lies within ${covered.join(" and ")} illustrative service area${covered.length > 1 ? "s" : ""}. Boundaries are approximate.` : "No enabled illustrative service region covers this point.";
  },
  onPointer(event, state) {
    if (event.type !== "down" || event.x < 15 || event.x > 705 || event.y < 50 || event.y > 375) return false;
    state.selected = [(event.x - 15) / 690 * 360 - 180, 90 - (event.y - 50) / 325 * 180]; return true;
  },
};

const SIGNALS = ["L1 C/A", "L1 P(Y)", "L1C", "L1 M", "L2 P(Y)", "L2C", "L2 M", "L5"];
const BLOCKS = [
  {id: "iir", name: "Block IIR", signals: [0, 1, 4]},
  {id: "iirm", name: "Block IIR-M", signals: [0, 1, 2, 3, 4, 5, 6]},
  {id: "iif", name: "Block IIF", signals: [0, 1, 4, 5, 6, 7]},
  {id: "iii", name: "Block III / IIIF", signals: [0, 1, 2, 3, 4, 5, 6, 7]},
];
export function signalsForBlock(blockId) { return [...(BLOCKS.find((block) => block.id === blockId)?.signals || [])]; }
const slide97 = {
  slide: 97, title: "GPS modernisation", objective: "Connect GPS satellite blocks with their signal capabilities and frequency bands.",
  prompts: ["Select each block. Which signals were added by later generations?", "Find L1, L2 and L5 in the spectrum view.", "Toggle Flex Power. What conceptual change does power redistribution illustrate?"],
  notes: "The matrix is a simplified signal-capability summary for representative blocks; individual spacecraft configurations and signal availability vary. Signal bars indicate band placement rather than exact occupied bandwidth or power. M-code uses a split-spectrum representation. Flex Power is shown conceptually as a redistribution, not an engineering specification.",
  canvas: {width: 720, height: 475},
  controls: [
    {id: "block", type: "select", label: "Satellite block", options: BLOCKS.map((b) => [b.id, b.name]), value: "iii"},
    {id: "flex", type: "checkbox", label: "Illustrate Flex Power redistribution", value: false},
  ],
  draw(ctx, state, api) {
    const {width, height} = api; clear(ctx, width, height);
    text(ctx, "Block-to-signal matrix", 24, 32, {size: 15, weight: "600"});
    const selected = signalsForBlock(state.block || "iii");
    text(ctx, "Satellite block", 24, 64, {size: 11, color: COLORS.muted});
    SIGNALS.forEach((name, i) => text(ctx, name, 209 + i * 60, 64, {size: 11, align: "center", color: COLORS.muted}));
    BLOCKS.forEach((block, row) => {
      const y = 87 + row * 30, active = block.id === state.block;
      if (active) rect(ctx, 18, y - 15, 685, 25, {fill: COLORS.faint});
      text(ctx, block.name, 24, y + 2, {size: 12, color: active ? COLORS.orange : COLORS.text});
      SIGNALS.forEach((_, i) => { const x = 209 + i * 60, yes = block.signals.includes(i); rect(ctx, x - 8, y - 8, 16, 16, {fill: yes ? (active ? COLORS.green : COLORS.blue) : COLORS.bg, stroke: yes ? null : COLORS.faint}); if (yes) text(ctx, "✓", x, y + 4, {size: 11, align: "center", color: COLORS.bg, weight: "700"}); });
    });
    text(ctx, `Selected ${BLOCKS.find((b) => b.id === state.block)?.name || "block"}: ${selected.map((i) => SIGNALS[i]).join(", ")}`, 24, 220, {size: 12, color: COLORS.green});
    text(ctx, "Signal spectrum (illustrative placement)", 24, 251, {size: 14, weight: "600"});
    const bands = [{name: "L1 · 1575.42 MHz", x: 83, w: 145, ids: [0, 1, 2, 3]}, {name: "L2 · 1227.60 MHz", x: 287, w: 145, ids: [4, 5, 6]}, {name: "L5 · 1176.45 MHz", x: 491, w: 145, ids: [7]}];
    bands.forEach((band) => {
      text(ctx, band.name, band.x + band.w / 2, 280, {size: 11, align: "center", color: COLORS.muted}); line(ctx, band.x, 374, band.x + band.w, 374, {color: COLORS.grid, width: 2});
      for (const id of band.ids) {
        const label = SIGNALS[id], color = label.includes("M") ? COLORS.orange : label.includes("C/A") ? COLORS.blue : label === "L5" ? COLORS.gold : COLORS.green, y = id === 3 || id === 6 ? 324 : 343;
        if (id === 3 || id === 6) {
          const power = state.flex ? 1 : 0.62, width = 32 + power * 10;
          rect(ctx, band.x + 30, y, width, 16, {fill: COLORS.orange}); rect(ctx, band.x + band.w - 30 - width, y, width, 16, {fill: COLORS.orange});
          text(ctx, "M", band.x + 30 + width / 2, y + 12, {size: 11, align: "center", color: COLORS.bg, weight: "700"}); text(ctx, "M", band.x + band.w - 30 - width / 2, y + 12, {size: 11, align: "center", color: COLORS.bg, weight: "700"});
        } else {
          const slot = band.ids.indexOf(id), x = band.x + 8 + slot * (band.w - 26) / Math.max(1, band.ids.length - 1);
          rect(ctx, x, y, 36, 16, {fill: color}); text(ctx, label.replace("L1 ", "").replace("L2 ", ""), x + 18, y + 12, {size: 11, align: "center", color: COLORS.bg, weight: "600"});
        }
      }
    });
    const extra = state.flex ? "Flex Power conceptually shifts emphasis toward M-code spot beams." : "M-code is represented by split-spectrum components.";
    text(ctx, extra, 24, 415, {size: 12, color: state.flex ? COLORS.orange : COLORS.muted}); text(ctx, "Bars show relative frequency placement only; not to scale.", 24, 443, {size: 11, color: COLORS.muted});
    return `${BLOCKS.find((b) => b.id === state.block)?.name || "Selected block"} is highlighted in the matrix. ${extra}`;
  },
};

export const widgets = [slide26, slide27, slide28, slide73, slide85, slide86, slide87, slide97];









