const EARTH_A = 6378137.0;
const EARTH_E2 = 6.69437999014e-3;
const ORBIT_RADIUS = 26560000.0;
const DEFAULTS = Object.freeze({
  latitude_deg: 51.5,
  longitude_deg: -0.1,
  altitude_m: 0.0,
  satellite_count: 8,
  geometry_mode: "synthetic",
  orbit_time_h: 0,
  environment: "open",
  weather: "clear",
  noise_scale: 1.0,
  averaging: "single",
  clock_bias_m: 120.0,
  seed: 42,
  correction: "none",
  satellite_overrides: {},
});

class PythonRandom {
  constructor(seed) {
    this.state = new Uint32Array(624);
    this.index = 624;
    this.gaussNext = null;
    this.seed(seed);
  }

  seed(seed) {
    let remaining = Math.abs(seed);
    const key = [];
    do {
      key.push(remaining % 4294967296);
      remaining = Math.floor(remaining / 4294967296);
    } while (remaining > 0);

    this.state[0] = 19650218;
    for (let i = 1; i < 624; i++) {
      const previous = this.state[i - 1] ^ (this.state[i - 1] >>> 30);
      this.state[i] = (Math.imul(1812433253, previous) + i) >>> 0;
    }

    let i = 1;
    let j = 0;
    for (let k = Math.max(624, key.length); k > 0; k--) {
      const previous = this.state[i - 1] ^ (this.state[i - 1] >>> 30);
      this.state[i] = (
        (this.state[i] ^ Math.imul(previous, 1664525)) + key[j] + j
      ) >>> 0;
      i++;
      j++;
      if (i >= 624) {
        this.state[0] = this.state[623];
        i = 1;
      }
      if (j >= key.length) j = 0;
    }

    for (let k = 623; k > 0; k--) {
      const previous = this.state[i - 1] ^ (this.state[i - 1] >>> 30);
      this.state[i] = (
        (this.state[i] ^ Math.imul(previous, 1566083941)) - i
      ) >>> 0;
      i++;
      if (i >= 624) {
        this.state[0] = this.state[623];
        i = 1;
      }
    }

    this.state[0] = 0x80000000;
    this.index = 624;
    this.gaussNext = null;
  }

  uint32() {
    if (this.index >= 624) {
      for (let i = 0; i < 624; i++) {
        const joined = (this.state[i] & 0x80000000) | (this.state[(i + 1) % 624] & 0x7fffffff);
        let next = this.state[(i + 397) % 624] ^ (joined >>> 1);
        if (joined & 1) next ^= 0x9908b0df;
        this.state[i] = next >>> 0;
      }
      this.index = 0;
    }

    let value = this.state[this.index++];
    value ^= value >>> 11;
    value ^= (value << 7) & 0x9d2c5680;
    value ^= (value << 15) & 0xefc60000;
    value ^= value >>> 18;
    return value >>> 0;
  }

  random() {
    const high = this.uint32() >>> 5;
    const low = this.uint32() >>> 6;
    return (high * 67108864 + low) / 9007199254740992;
  }

  uniform(lower, upper) {
    return lower + (upper - lower) * this.random();
  }

  gauss(mean, standardDeviation) {
    let normal;
    if (this.gaussNext === null) {
      const angle = this.random() * 2 * Math.PI;
      const radius = Math.sqrt(-2 * Math.log(1 - this.random()));
      normal = Math.cos(angle) * radius;
      this.gaussNext = Math.sin(angle) * radius;
    } else {
      normal = this.gaussNext;
      this.gaussNext = null;
    }
    return mean + normal * standardDeviation;
  }
}

function validate(config) {
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("Scenario must be an object.");
  }
  const unknown = Object.keys(config).filter((key) => !Object.hasOwn(DEFAULTS, key)).sort();
  if (unknown.length) throw new Error(`Unknown scenario fields: ${unknown.join(", ")}`);

  const values = {...DEFAULTS, ...config};
  const bounds = {
    latitude_deg: [-90, 90],
    longitude_deg: [-180, 180],
    altitude_m: [-500, 100000],
    satellite_count: [4, 12],
    orbit_time_h: [0, 24],
    noise_scale: [0, 3],
    clock_bias_m: [-100000, 100000],
    seed: [0, 2147483647],
  };
  for (const [key, [lower, upper]] of Object.entries(bounds)) {
    const value = values[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`${key} must be a number.`);
    }
    if (value < lower || value > upper) {
      throw new Error(`${key} must be between ${lower} and ${upper}.`);
    }
    if ((key === "seed" || key === "satellite_count") && !Number.isInteger(value)) {
      throw new Error(`${key} must be an integer.`);
    }
  }
  if (!["open", "urban", "trees"].includes(values.environment)) {
    throw new Error("environment must be open, urban, or trees.");
  }
  if (!["synthetic", "orbit", "celestrak"].includes(values.geometry_mode)) {
    throw new Error("geometry_mode must be synthetic, orbit, or celestrak.");
  }
  if (!["none", "dgps", "sbas"].includes(values.correction)) {
    throw new Error("correction must be none, dgps, or sbas.");
  }
  if (!["clear", "wet"].includes(values.weather)) {
    throw new Error("weather must be clear or wet.");
  }
  if (!["single", "average10"].includes(values.averaging)) {
    throw new Error("averaging must be single or average10.");
  }
  const overrides = values.satellite_overrides;
  if (overrides === null || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new Error("satellite_overrides must be an object.");
  }
  for (const [id, settings] of Object.entries(overrides)) {
    if (!/^(G(0[1-9]|[12][0-9]|3[0-2])|S\d{2})$/.test(id) || settings === null ||
        typeof settings !== "object" || Array.isArray(settings)) {
      throw new Error(`Invalid satellite settings: ${id}.`);
    }
    for (const [key, value] of Object.entries(settings)) {
      if (key === "enabled") {
        if (typeof value !== "boolean") throw new Error(`${id} enabled must be true or false.`);
      } else {
        const bounds = {azimuth_deg: [0, 360], elevation_deg: [5, 90], attenuation_db: [0, 30]};
        const limits = Object.hasOwn(bounds, key) ? bounds[key] : null;
        if (!limits || typeof value !== "number" || !Number.isFinite(value) ||
            value < limits[0] || value > limits[1] ||
            (key === "azimuth_deg" && value === 360)) {
          throw new Error(`Invalid ${id} setting: ${key}.`);
        }
      }
    }
  }
  return values;
}

function geodeticToEcef(latitude, longitude, altitude) {
  const lat = latitude * Math.PI / 180;
  const lon = longitude * Math.PI / 180;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const radius = EARTH_A / Math.sqrt(1 - EARTH_E2 * sinLat * sinLat);
  return [
    (radius + altitude) * cosLat * Math.cos(lon),
    (radius + altitude) * cosLat * Math.sin(lon),
    (radius * (1 - EARTH_E2) + altitude) * sinLat,
  ];
}

function ecefToGeodetic(position) {
  const [x, y, z] = position;
  const longitude = Math.atan2(y, x);
  const horizontal = Math.hypot(x, y);
  if (horizontal < 1e-8) {
    return [
      (z < 0 ? -1 : 1) * 90,
      0,
      Math.abs(z) - EARTH_A * Math.sqrt(1 - EARTH_E2),
    ];
  }
  let latitude = Math.atan2(z, horizontal * (1 - EARTH_E2));
  for (let i = 0; i < 15; i++) {
    const sinLat = Math.sin(latitude);
    const radius = EARTH_A / Math.sqrt(1 - EARTH_E2 * sinLat * sinLat);
    const nextLatitude = Math.atan2(z + EARTH_E2 * radius * sinLat, horizontal);
    if (Math.abs(nextLatitude - latitude) < 1e-14) {
      latitude = nextLatitude;
      break;
    }
    latitude = nextLatitude;
  }
  const radius = EARTH_A / Math.sqrt(1 - EARTH_E2 * Math.sin(latitude) ** 2);
  const altitude = horizontal / Math.cos(latitude) - radius;
  return [latitude * 180 / Math.PI, longitude * 180 / Math.PI, altitude];
}

function norm(vector) {
  return Math.sqrt(vector.reduce((sum, component) => sum + component * component, 0));
}

class PositionError extends Error {}

function linearSolve(matrix, right) {
  const rows = matrix.map((row, index) => [...row, right[index]]);
  for (let column = 0; column < 4; column++) {
    let pivot = column;
    for (let index = column + 1; index < 4; index++) {
      if (Math.abs(rows[index][column]) > Math.abs(rows[pivot][column])) pivot = index;
    }
    if (Math.abs(rows[pivot][column]) < 1e-12) {
      throw new PositionError("Satellite geometry is singular.");
    }
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    const divisor = rows[column][column];
    for (let item = column; item < 5; item++) rows[column][item] /= divisor;
    for (let row = 0; row < 4; row++) {
      if (row === column) continue;
      const factor = rows[row][column];
      for (let item = column; item < 5; item++) {
        rows[row][item] -= factor * rows[column][item];
      }
    }
  }
  return rows.map((row) => row[4]);
}

function solvePosition(satellites) {
  if (satellites.length < 4) {
    throw new PositionError("At least four received satellites are needed.");
  }
  let estimate = [0, 0, 0, 0];
  for (let iteration = 0; iteration < 30; iteration++) {
    const normal = Array.from({length: 4}, () => [0, 0, 0, 0]);
    const right = [0, 0, 0, 0];
    for (const satellite of satellites) {
      const delta = estimate.slice(0, 3).map((value, index) => value - satellite.position_ecef_m[index]);
      const distance = norm(delta);
      if (distance < 1) throw new PositionError("Receiver estimate coincides with a satellite.");
      const row = [...delta.map((component) => component / distance), 1];
      const residual = satellite.pseudorange_m - distance - estimate[3];
      for (let i = 0; i < 4; i++) {
        right[i] += row[i] * residual;
        for (let j = 0; j < 4; j++) normal[i][j] += row[i] * row[j];
      }
    }
    const update = linearSolve(normal, right);
    estimate = estimate.map((value, index) => value + update[index]);
    if (!estimate.every(Number.isFinite)) throw new PositionError("Position solution diverged.");
    if (Math.max(...update.map(Math.abs)) < 0.0001) return estimate;
  }
  throw new PositionError("Position solution did not converge.");
}

function satellitePosition(receiver, latitude, longitude, azimuth, elevation) {
  const toRadians = (degrees) => degrees * Math.PI / 180;
  const lat = toRadians(latitude);
  const lon = toRadians(longitude);
  const az = toRadians(azimuth);
  const el = toRadians(elevation);
  const east = [-Math.sin(lon), Math.cos(lon), 0];
  const north = [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)];
  const up = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const direction = receiver.map((_, index) =>
    Math.cos(el) * Math.sin(az) * east[index]
    + Math.cos(el) * Math.cos(az) * north[index]
    + Math.sin(el) * up[index]);
  const projection = direction.reduce((sum, value, index) => sum + receiver[index] * value, 0);
  const distance = -projection + Math.sqrt(projection ** 2 + ORBIT_RADIUS ** 2 - norm(receiver) ** 2);
  return receiver.map((value, index) => value + distance * direction[index]);
}

function skyDirection(receiver, latitude, longitude, position) {
  const lat = latitude * Math.PI / 180, lon = longitude * Math.PI / 180;
  const delta = position.map((value, index) => value - receiver[index]);
  const east = -Math.sin(lon) * delta[0] + Math.cos(lon) * delta[1];
  const north = -Math.sin(lat) * Math.cos(lon) * delta[0] - Math.sin(lat) * Math.sin(lon) * delta[1] + Math.cos(lat) * delta[2];
  const up = Math.cos(lat) * Math.cos(lon) * delta[0] + Math.cos(lat) * Math.sin(lon) * delta[1] + Math.sin(lat) * delta[2];
  return {
    elevation: Math.atan2(up, Math.hypot(east, north)) * 180 / Math.PI,
    azimuth: (Math.atan2(east, north) * 180 / Math.PI + 360) % 360,
  };
}

function orbitSky(receiver, latitude, longitude, time) {
  const inclination = 55 * Math.PI / 180;
  const rotation = 2 * Math.PI * time / 23.934;
  const orbitalAngle = 2 * Math.PI * time / 11.967;
  const candidates = [];
  for (let plane = 0; plane < 6; plane++) {
    for (let slot = 0; slot < 4; slot++) {
      const ascendingNode = plane * Math.PI / 3 - rotation;
      const argument = orbitalAngle + slot * Math.PI / 2 + (plane % 2) * Math.PI / 4;
      const x = ORBIT_RADIUS * (Math.cos(ascendingNode) * Math.cos(argument) - Math.sin(ascendingNode) * Math.sin(argument) * Math.cos(inclination));
      const y = ORBIT_RADIUS * (Math.sin(ascendingNode) * Math.cos(argument) + Math.cos(ascendingNode) * Math.sin(argument) * Math.cos(inclination));
      const z = ORBIT_RADIUS * Math.sin(argument) * Math.sin(inclination);
      const {azimuth, elevation} = skyDirection(receiver, latitude, longitude, [x, y, z]);
      if (elevation >= 5) candidates.push({
        id: `G${String(plane * 4 + slot + 1).padStart(2, "0")}`,
        azimuth, elevation,
      });
    }
  }
  candidates.sort((a, b) => b.elevation - a.elevation);
  return candidates;
}

function constellationSky(receiver, latitude, longitude, constellation) {
  if (!constellation || !Array.isArray(constellation.satellites) || !constellation.satellites.length) {
    throw new Error("CelesTrak satellite positions are not available yet. Wait for the globe to load them or choose another satellite geometry.");
  }
  return constellation.satellites
    .map((satellite) => ({id: satellite.id, position: satellite.position_ecef_m, ...skyDirection(receiver, latitude, longitude, satellite.position_ecef_m)}))
    .filter((candidate) => candidate.elevation >= 5)
    .sort((a, b) => b.elevation - a.elevation);
}

export function simulate(config, {constellation = null} = {}) {
  const values = validate(config);
  const random = new PythonRandom(values.seed);
  const receiver = geodeticToEcef(values.latitude_deg, values.longitude_deg, values.altitude_m);
  const blockedProbability = {open: 0, trees: 0.10, urban: 0.20}[values.environment];
  const multipathScale = {open: 1, trees: 5, urban: 12}[values.environment];
  const signalLoss = {open: 0, trees: 6, urban: 10}[values.environment];
  const correction = {none: 1, dgps: 0.3, sbas: 0.5}[values.correction];
  const elevations = [73, 24, 43, 17, 58, 31, 48, 21, 64, 37, 52, 27];
  const satellites = [];
  const satelliteCatalog = [];
  const orbitCandidates = values.geometry_mode === "orbit"
    ? orbitSky(receiver, values.latitude_deg, values.longitude_deg, values.orbit_time_h).slice(0, values.satellite_count)
    : values.geometry_mode === "celestrak"
      ? constellationSky(receiver, values.latitude_deg, values.longitude_deg, constellation).slice(0, values.satellite_count)
      : null;
  let blocked = 0;
  let disabled = 0;

  for (let index = 0; index < (orbitCandidates ? orbitCandidates.length : values.satellite_count); index++) {
    const candidate = orbitCandidates ? orbitCandidates[index] : null;
    const id = candidate ? candidate.id : `G${String(index + 1).padStart(2, "0")}`;
    const settings = values.satellite_overrides[id] || {};
    let generatedAzimuth = (index * 360 / values.satellite_count + random.uniform(-5, 5)) % 360;
    if (generatedAzimuth < 0) generatedAzimuth += 360;
    const generatedElevation = elevations[index] + random.uniform(-3, 3);
    const azimuth = settings.azimuth_deg ?? (candidate ? candidate.azimuth : generatedAzimuth);
    const elevation = settings.elevation_deg ?? (candidate ? candidate.elevation : generatedElevation);
    const position = candidate?.position && settings.azimuth_deg === undefined && settings.elevation_deg === undefined
      ? candidate.position
      : satellitePosition(receiver, values.latitude_deg, values.longitude_deg, azimuth, elevation);
    const blockedDraw = random.random();
    const satelliteClock = random.gauss(0, 2) * values.noise_scale;
    const ephemeris = random.gauss(0, 1.5) * values.noise_scale;
    const mapping = 1 / Math.max(Math.sin(elevation * Math.PI / 180), 0.2);
    const ionosphere = random.uniform(2, 4) * mapping * values.noise_scale;
    const troposphere = random.uniform(1, 2) * mapping * values.noise_scale * (values.weather === "wet" ? 1.5 : 1);
    const multipath = random.gauss(0, multipathScale) * values.noise_scale;
    const receiverNoise = random.gauss(0, 1) * values.noise_scale * 10 ** ((settings.attenuation_db ?? 0) / 20) / (values.averaging === "average10" ? Math.sqrt(10) : 1);
    const isBlocked = blockedDraw < blockedProbability;
    const isEnabled = settings.enabled !== false;
    const signal = 37 + 12 * Math.sin(elevation * Math.PI / 180) - signalLoss - (settings.attenuation_db ?? 0);
    satelliteCatalog.push({
      id, azimuth_deg: azimuth, elevation_deg: elevation,
      signal_dbhz: signal, blocked: isBlocked, enabled: isEnabled,
      attenuation_db: settings.attenuation_db ?? 0,
    });
    if (!isEnabled) {
      disabled++;
      continue;
    }
    if (isBlocked) {
      blocked++;
      continue;
    }
    const errors = {
      satellite_clock: satelliteClock * correction,
      ephemeris: ephemeris * correction,
      ionosphere: ionosphere * correction,
      troposphere: troposphere * correction,
      multipath,
      receiver_noise: receiverNoise,
    };
    const distance = norm(position.map((value, i) => value - receiver[i]));
    satellites.push({
      id,
      position_ecef_m: position,
      elevation_deg: elevation,
      azimuth_deg: azimuth,
      signal_dbhz: signal,
      pseudorange_m: distance + values.clock_bias_m + Object.values(errors).reduce((sum, error) => sum + error, 0),
      errors_m: errors,
    });
  }

  const notes = [
    `${blocked} enabled satellite${blocked === 1 ? "" : "s"} blocked; ${disabled} manually disabled.`,
    "Error and correction values are illustrative; manually weakening a signal increases simulated receiver noise, but does not weight the solver. Averaging reduces only independent receiver noise.",
  ];
  if (values.geometry_mode === "orbit") {
    notes.push(`${orbitCandidates.length} of up to ${values.satellite_count} requested satellites are above the 5° mask in the idealized constellation.`);
    notes.push("Error draws are assigned in current elevation order, so the same satellite may receive different errors when time changes.");
  }
  if (values.geometry_mode === "celestrak") {
    const time = Number.isFinite(constellation.time_ms) ? ` at ${new Date(constellation.time_ms).toISOString().replace("T", " ").slice(0, 19)} UTC` : "";
    notes.push(`${orbitCandidates.length} of up to ${values.satellite_count} requested satellites are above the 5° mask in the CelesTrak constellation${time}, using approximate two-body positions; satellite health is not checked.`);
    notes.push("Error draws are assigned in current elevation order, so the same satellite may receive different errors when time changes. Pause the globe to keep the geometry fixed while comparing results.");
  }
  if (satellites.length === 4) {
    notes.push("With four measurements, a small residual does not establish accuracy.");
  }
  const result = {
    config: values,
    true_position_ecef_m: receiver,
    satellites,
    satellite_catalog: satelliteCatalog,
    solution: null,
    error: null,
    model_notes: notes,
  };
  let estimate;
  try {
    estimate = solvePosition(satellites);
  } catch (error) {
    if (!(error instanceof PositionError)) throw error;
    result.error = error.message;
    return result;
  }
  const residuals = satellites.map((satellite) =>
    satellite.pseudorange_m
    - norm(estimate.slice(0, 3).map((value, index) => value - satellite.position_ecef_m[index]))
    - estimate[3]);
  const [latitude, longitude, altitude] = ecefToGeodetic(estimate.slice(0, 3));
  result.solution = {
    position_ecef_m: estimate.slice(0, 3),
    latitude_deg: latitude,
    longitude_deg: longitude,
    altitude_m: altitude,
    clock_bias_m: estimate[3],
    position_error_m: norm(estimate.slice(0, 3).map((value, index) => value - receiver[index])),
    residual_rms_m: Math.sqrt(residuals.reduce((sum, residual) => sum + residual * residual, 0) / residuals.length),
  };
  return result;
}
