// CelesTrak GP mean elements are approximated as two-body Keplerian orbits.
// They are not osculating elements; this is not an SGP4 propagator.
const MU = 398600.4418;
const EARTH_RADIUS = 6371;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export function parseElements(records) {
  if (!Array.isArray(records) || records.length === 0) throw new Error("The GPS satellite list is empty.");
  return records.map((record) => {
    const epoch = Date.parse(`${String(record.EPOCH).replace(/Z$/, "")}Z`);
    const fields = ["MEAN_MOTION", "ECCENTRICITY", "INCLINATION", "RA_OF_ASC_NODE", "ARG_OF_PERICENTER", "MEAN_ANOMALY"];
    if (!Number.isFinite(epoch) || fields.some((key) => typeof record[key] !== "number" || !Number.isFinite(record[key])) ||
        record.MEAN_MOTION <= 0 || record.ECCENTRICITY < 0 || record.ECCENTRICITY >= 1 ||
        typeof record.OBJECT_NAME !== "string" || !record.OBJECT_NAME.trim()) {
      throw new Error("The GPS satellite list contains invalid orbital data.");
    }
    return {...record, epoch};
  });
}

export function earthRotation(timeMs) {
  const jd = timeMs / 86400000 + 2440587.5;
  const t = (jd - 2451545.0) / 36525;
  return ((280.46061837 + 360.98564736629 * (jd - 2451545) + 0.000387933 * t * t - t * t * t / 38710000) * DEG) % TAU;
}

export function satellitePosition(record, timeMs) {
  const meanMotion = record.MEAN_MOTION * TAU / 86400;
  const semiMajor = Math.cbrt(MU / (meanMotion * meanMotion));
  const anomaly = (record.MEAN_ANOMALY * DEG + meanMotion * ((timeMs - record.epoch) / 1000)) % TAU;
  let eccentricAnomaly = anomaly;
  for (let i = 0; i < 10; i++) {
    const delta = (eccentricAnomaly - record.ECCENTRICITY * Math.sin(eccentricAnomaly) - anomaly) /
      (1 - record.ECCENTRICITY * Math.cos(eccentricAnomaly));
    eccentricAnomaly -= delta;
    if (Math.abs(delta) < 1e-12) break;
  }
  const x = semiMajor * (Math.cos(eccentricAnomaly) - record.ECCENTRICITY);
  const y = semiMajor * Math.sqrt(1 - record.ECCENTRICITY ** 2) * Math.sin(eccentricAnomaly);
  const omega = record.ARG_OF_PERICENTER * DEG;
  const inclination = record.INCLINATION * DEG;
  const node = record.RA_OF_ASC_NODE * DEG;
  const u = x * Math.cos(omega) - y * Math.sin(omega);
  const v = x * Math.sin(omega) + y * Math.cos(omega);
  const inertialX = u * Math.cos(node) - v * Math.cos(inclination) * Math.sin(node);
  const inertialY = u * Math.sin(node) + v * Math.cos(inclination) * Math.cos(node);
  const z = v * Math.sin(inclination);
  const rotation = earthRotation(timeMs);
  return [
    (inertialX * Math.cos(rotation) + inertialY * Math.sin(rotation)) / EARTH_RADIUS,
    (-inertialX * Math.sin(rotation) + inertialY * Math.cos(rotation)) / EARTH_RADIUS,
    z / EARTH_RADIUS,
  ];
}

export function footprintAngle(radius, elevationDeg = 5) {
  if (!(radius > 1) || elevationDeg < 0 || elevationDeg >= 90) throw new Error("Invalid footprint geometry.");
  const elevation = elevationDeg * DEG;
  return Math.acos(Math.cos(elevation) / radius) - elevation;
}

export function elevationAngle(receiver, position) {
  const lineOfSight = position.map((value, i) => value - receiver[i]);
  const up = receiver.reduce((sum, value, i) => sum + value * lineOfSight[i], 0) / Math.hypot(...receiver);
  return Math.asin(Math.max(-1, Math.min(1, up / Math.hypot(...lineOfSight)))) / DEG;
}

export function footprintPoints(position, elevationDeg = 5, count = 72) {
  const radius = Math.hypot(...position);
  const normal = position.map((value) => value / radius);
  const reference = Math.abs(normal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const first = cross(reference, normal);
  const length = Math.hypot(...first);
  for (let i = 0; i < 3; i++) first[i] /= length;
  const second = cross(normal, first);
  const angle = footprintAngle(radius, elevationDeg);
  return Array.from({length: count + 1}, (_, index) => {
    const bearing = index * TAU / count;
    return normal.map((value, i) => value * Math.cos(angle) +
      Math.sin(angle) * (first[i] * Math.cos(bearing) + second[i] * Math.sin(bearing)));
  });
}
