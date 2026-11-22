// Shared helpers for lesson-companion slide widgets.
export const C = 299792458;
export const COLORS = {
  bg: "#0b1831", panel: "#12244a", grid: "#536988", faint: "#2a3f63", text: "#c8d6ea", muted: "#8aa0bf",
  blue: "#8aacff", red: "#ff4d4f", pink: "#ff9fd0", orange: "#ffad63", green: "#5de1b6", gold: "#ffcf70", white: "#ffffff",
};

export function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function db(ratio) { return 10 * Math.log10(ratio); }
export function fromDb(value) { return 10 ** (value / 10); }
export function format(value, digits = 1) {
  return Number(value).toLocaleString("en-GB", {minimumFractionDigits: digits, maximumFractionDigits: digits});
}

// Deterministic generator so classroom demonstrations repeat.
export function seeded(seed = 1) {
  let state = seed >>> 0 || 1;
  const next = () => {
    state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
  next.gauss = () => Math.sqrt(-2 * Math.log(next() || 1e-12)) * Math.cos(2 * Math.PI * next());
  return next;
}

export function clear(ctx, width, height) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = COLORS.bg; ctx.fillRect(0, 0, width, height);
}

export function text(ctx, value, x, y, {color = COLORS.text, size = 13, align = "left", baseline = "alphabetic", weight = ""} = {}) {
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px Segoe UI, sans-serif`.trim();
  ctx.textAlign = align; ctx.textBaseline = baseline; ctx.fillText(value, x, y);
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
}

export function line(ctx, x1, y1, x2, y2, {color = COLORS.grid, width = 1, dash = []} = {}) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
}

export function circle(ctx, x, y, r, {fill = null, stroke = null, width = 1, dash = []} = {}) {
  ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]); }
}

export function rect(ctx, x, y, w, h, {fill = null, stroke = null, width = 1} = {}) {
  if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.strokeRect(x, y, w, h); }
}

export function arrow(ctx, x1, y1, x2, y2, {color = COLORS.text, width = 1.5, head = 8, dash = []} = {}) {
  line(ctx, x1, y1, x2, y2, {color, width, dash});
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(angle - 0.4), y2 - head * Math.sin(angle - 0.4));
  ctx.lineTo(x2 - head * Math.cos(angle + 0.4), y2 - head * Math.sin(angle + 0.4)); ctx.fill();
}

export function polyline(ctx, points, {color = COLORS.blue, width = 1.5, dash = []} = {}) {
  if (points.length < 2) return;
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.stroke(); ctx.setLineDash([]);
}

// Simple x/y chart frame. Returns mapping functions for plotting data.
export function chart(ctx, {x, y, w, h, xMin, xMax, yMin, yMax, xLabel = "", yLabel = "", xTicks = 5, yTicks = 4, xFormat = (v) => format(v, 0), yFormat = (v) => format(v, 0)}) {
  const px = (value) => x + (value - xMin) / (xMax - xMin) * w;
  const py = (value) => y + h - (value - yMin) / (yMax - yMin) * h;
  for (let i = 0; i <= xTicks; i++) {
    const value = xMin + (xMax - xMin) * i / xTicks;
    line(ctx, px(value), y, px(value), y + h, {color: COLORS.faint});
    text(ctx, xFormat(value), px(value), y + h + 15, {size: 11, align: "center", color: COLORS.muted});
  }
  for (let i = 0; i <= yTicks; i++) {
    const value = yMin + (yMax - yMin) * i / yTicks;
    line(ctx, x, py(value), x + w, py(value), {color: COLORS.faint});
    text(ctx, yFormat(value), x - 6, py(value) + 4, {size: 11, align: "right", color: COLORS.muted});
  }
  rect(ctx, x, y, w, h, {stroke: COLORS.grid});
  if (xLabel) text(ctx, xLabel, x + w / 2, y + h + 32, {size: 12, align: "center", color: COLORS.muted});
  if (yLabel) {
    ctx.save(); ctx.translate(x - 42, y + h / 2); ctx.rotate(-Math.PI / 2);
    text(ctx, yLabel, 0, 0, {size: 12, align: "center", color: COLORS.muted}); ctx.restore();
  }
  return {px, py};
}

// Polar sky plot: centre = overhead, edge = horizon. Returns a projector for azimuth/elevation.
export function skyPlot(ctx, cx, cy, radius, {labels = true} = {}) {
  for (const elevation of [0, 30, 60]) circle(ctx, cx, cy, (90 - elevation) / 90 * radius, {stroke: COLORS.grid});
  line(ctx, cx - radius, cy, cx + radius, cy); line(ctx, cx, cy - radius, cx, cy + radius);
  if (labels) {
    text(ctx, "N", cx, cy - radius - 6, {align: "center", size: 12});
    text(ctx, "E", cx + radius + 8, cy + 4, {size: 12});
    text(ctx, "S", cx, cy + radius + 16, {align: "center", size: 12});
    text(ctx, "W", cx - radius - 18, cy + 4, {size: 12});
  }
  return (azimuthDeg, elevationDeg) => {
    const r = (90 - elevationDeg) / 90 * radius, a = azimuthDeg * Math.PI / 180;
    return [cx + Math.sin(a) * r, cy - Math.cos(a) * r];
  };
}

let earthImage = null;
// Equirectangular world map from the shared Earth texture. Calls redraw once the image loads.
export function worldMap(ctx, x, y, w, h, redraw = () => {}) {
  if (!earthImage && typeof Image !== "undefined") {
    earthImage = new Image();
    earthImage.onload = () => redraw();
    earthImage.src = "./earth.png";
  }
  if (earthImage?.complete && earthImage.naturalWidth) ctx.drawImage(earthImage, x, y, w, h);
  else rect(ctx, x, y, w, h, {fill: COLORS.panel});
  ctx.fillStyle = "rgba(11,24,49,.35)"; ctx.fillRect(x, y, w, h);
  return {
    project: (lon, lat) => [x + (lon + 180) / 360 * w, y + (90 - lat) / 180 * h],
    unproject: (px, py) => [(px - x) / w * 360 - 180, 90 - (py - y) / h * 180],
  };
}

const R_EARTH = 6371e3;
// Idealised circular-orbit constellation (Walker-like), Earth-fixed ECEF positions in metres.
export function walkerPositions({planes, perPlane, inclinationDeg, altitudeKm, phaseDeg = 0, raanOffsetDeg = 0}, hours) {
  const radius = R_EARTH + altitudeKm * 1e3;
  const period = 2 * Math.PI * Math.sqrt(radius ** 3 / 3.986004418e14) / 3600;
  const inclination = inclinationDeg * Math.PI / 180;
  const earthTurn = 2 * Math.PI * hours / 23.9345;
  const positions = [];
  for (let p = 0; p < planes; p++) {
    const raan = (raanOffsetDeg + p * 360 / planes) * Math.PI / 180 - earthTurn;
    for (let s = 0; s < perPlane; s++) {
      const u = (s * 360 / perPlane + p * phaseDeg) * Math.PI / 180 + 2 * Math.PI * hours / period;
      const xo = Math.cos(u), yo = Math.sin(u);
      positions.push([
        radius * (Math.cos(raan) * xo - Math.sin(raan) * Math.cos(inclination) * yo),
        radius * (Math.sin(raan) * xo + Math.cos(raan) * Math.cos(inclination) * yo),
        radius * Math.sin(inclination) * yo,
      ]);
    }
  }
  return positions;
}

export function surfacePoint(latDeg, lonDeg, heightM = 0) {
  const lat = latDeg * Math.PI / 180, lon = lonDeg * Math.PI / 180, r = R_EARTH + heightM;
  return [r * Math.cos(lat) * Math.cos(lon), r * Math.cos(lat) * Math.sin(lon), r * Math.sin(lat)];
}

// Azimuth/elevation (degrees) of an ECEF position from a spherical-Earth observer.
export function lookAngles(latDeg, lonDeg, position) {
  const observer = surfacePoint(latDeg, lonDeg);
  const d = position.map((v, i) => v - observer[i]);
  const lat = latDeg * Math.PI / 180, lon = lonDeg * Math.PI / 180;
  const east = -Math.sin(lon) * d[0] + Math.cos(lon) * d[1];
  const north = -Math.sin(lat) * Math.cos(lon) * d[0] - Math.sin(lat) * Math.sin(lon) * d[1] + Math.cos(lat) * d[2];
  const up = Math.cos(lat) * Math.cos(lon) * d[0] + Math.cos(lat) * Math.sin(lon) * d[1] + Math.sin(lat) * d[2];
  return {azimuth: (Math.atan2(east, north) * 180 / Math.PI + 360) % 360, elevation: Math.atan2(up, Math.hypot(east, north)) * 180 / Math.PI};
}

export const GPS_WALKER = {planes: 6, perPlane: 4, inclinationDeg: 55, altitudeKm: 20180, phaseDeg: 15};
export const R_EARTH_M = R_EARTH;
