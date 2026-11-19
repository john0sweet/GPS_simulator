export const BEACONS = [
  {x: 10, y: 15},
  {x: 90, y: 20},
  {x: 55, y: 90},
];
export const RANGE_TRUTH = {x: 62, y: 45, clock: 12};
const METRES_PER_NANOSECOND = 0.299792458;

export function clockNanosecondsToMetres(nanoseconds) {
  return nanoseconds * METRES_PER_NANOSECOND;
}

export function clockMetresToNanoseconds(metres) {
  return metres / METRES_PER_NANOSECOND;
}

export function rangingExercise(x, y, clock, delays = [0, 0, 0], correctDelays = false) {
  const observations = BEACONS.map((beacon, index) =>
    Math.hypot(RANGE_TRUTH.x - beacon.x, RANGE_TRUTH.y - beacon.y) + RANGE_TRUTH.clock + delays[index]);
  const measurements = observations.map((observation, index) =>
    observation - (correctDelays ? delays[index] : 0));
  const residuals = BEACONS.map((beacon, index) =>
    measurements[index] - Math.hypot(x - beacon.x, y - beacon.y) - clock);
  const rms = Math.sqrt(residuals.reduce((sum, value) => sum + value * value, 0) / residuals.length);
  return {observations, measurements, residuals, rms};
}

export function solveRanging(measurements) {
  if (!Array.isArray(measurements) || measurements.length !== BEACONS.length ||
      !measurements.every(Number.isFinite)) {
    throw new Error("Three finite range measurements are required.");
  }
  const estimate = [50, 50, 0];
  for (let iteration = 0; iteration < 30; iteration++) {
    const rows = BEACONS.map((beacon, index) => {
      const dx = estimate[0] - beacon.x, dy = estimate[1] - beacon.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 1e-9) throw new Error("The trial position coincides with a beacon.");
      return [dx / distance, dy / distance, 1, measurements[index] - distance - estimate[2]];
    });
    for (let column = 0; column < 3; column++) {
      let pivot = column;
      for (let row = column + 1; row < 3; row++) {
        if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
      }
      if (Math.abs(rows[pivot][column]) < 1e-12) throw new Error("The ranging geometry is singular.");
      [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
      const divisor = rows[column][column];
      for (let item = column; item < 4; item++) rows[column][item] /= divisor;
      for (let row = 0; row < 3; row++) {
        if (row === column) continue;
        const factor = rows[row][column];
        for (let item = column; item < 4; item++) rows[row][item] -= factor * rows[column][item];
      }
    }
    const update = rows.map((row) => row[3]);
    for (let index = 0; index < 3; index++) estimate[index] += update[index];
    if (!estimate.every(Number.isFinite)) throw new Error("The ranging solution diverged.");
    if (Math.max(...update.map(Math.abs)) < 1e-9) {
      return {x: estimate[0], y: estimate[1], clock: estimate[2]};
    }
  }
  throw new Error("The ranging solution did not converge.");
}

export function positionErrorComponents(truePosition, estimatedPosition, latitude, longitude) {
  const lat = latitude * Math.PI / 180, lon = longitude * Math.PI / 180;
  const [x, y, z] = estimatedPosition.map((value, index) => value - truePosition[index]);
  return {
    east: -Math.sin(lon) * x + Math.cos(lon) * y,
    north: -Math.sin(lat) * Math.cos(lon) * x - Math.sin(lat) * Math.sin(lon) * y + Math.cos(lat) * z,
    up: Math.cos(lat) * Math.cos(lon) * x + Math.cos(lat) * Math.sin(lon) * y + Math.sin(lat) * z,
  };
}

export function caCode(prn) {
  const taps = {1: [2, 6], 2: [3, 7], 3: [4, 8], 4: [5, 9], 5: [1, 9]}[prn];
  if (!taps) throw new Error("Choose a supported PRN (1–5).");
  const g1 = Array(10).fill(1), g2 = Array(10).fill(1), chips = [];
  for (let i = 0; i < 1023; i++) {
    const bit = g1[9] ^ g2[taps[0] - 1] ^ g2[taps[1] - 1];
    chips.push(bit ? 1 : -1);
    const feedback1 = g1[2] ^ g1[9];
    const feedback2 = g2[1] ^ g2[2] ^ g2[5] ^ g2[7] ^ g2[8] ^ g2[9];
    g1.pop(); g1.unshift(feedback1);
    g2.pop(); g2.unshift(feedback2);
  }
  return chips;
}

export function codeAlignment(delay, phase, prn) {
  const code = caCode(prn);
  const chips = Array.from({length: 32}, (_, index) => ({
    incoming: code[(index - delay + code.length) % code.length],
    local: code[(index - phase + code.length) % code.length],
  }));
  const offset = (phase - delay + code.length + Math.floor(code.length / 2)) % code.length - Math.floor(code.length / 2);
  return {chips, offset, matches: chips.filter((chip) => chip.incoming === chip.local).length};
}

function fft(real, imaginary, inverse = false) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imaginary[i], imaginary[j]] = [imaginary[j], imaginary[i]];
    }
  }
  for (let length = 2; length <= n; length *= 2) {
    const angle = (inverse ? 2 : -2) * Math.PI / length;
    for (let start = 0; start < n; start += length) {
      for (let k = 0; k < length / 2; k++) {
        const wr = Math.cos(angle * k), wi = Math.sin(angle * k);
        const even = start + k, odd = even + length / 2;
        const tr = wr * real[odd] - wi * imaginary[odd];
        const ti = wr * imaginary[odd] + wi * real[odd];
        real[odd] = real[even] - tr;
        imaginary[odd] = imaginary[even] - ti;
        real[even] += tr;
        imaginary[even] += ti;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      real[i] /= n;
      imaginary[i] /= n;
    }
  }
}

export function correlationSearch(delay, noise, method, prn = 1, signalDoppler = 0, localDoppler = 0) {
  const code = caCode(prn);
  const size = code.length;
  const incoming = code.map((_, i) => {
    const chip = code[(i - delay + size) % size];
    const angle = 2 * Math.PI * (signalDoppler - localDoppler) * i / 1023000;
    return {
      real: chip * Math.cos(angle) + noise * Math.sin((i + 1) * 12.9898) * 1.4,
      imaginary: chip * Math.sin(angle),
    };
  });
  let scores;
  if (method === "serial") {
    scores = code.map((_, phase) => {
      let real = 0, imaginary = 0;
      for (let index = 0; index < size; index++) {
        const chip = code[(index - phase + size) % size];
        real += incoming[index].real * chip;
        imaginary += incoming[index].imaginary * chip;
      }
      return Math.hypot(real, imaginary) / size;
    });
  } else if (method === "fft") {
    const fftSize = 2048;
    const signalReal = [...incoming.map((sample) => sample.real), ...Array(fftSize - size).fill(0)];
    const signalImaginary = [...incoming.map((sample) => sample.imaginary), ...Array(fftSize - size).fill(0)];
    const codeReal = [...code, ...Array(fftSize - size).fill(0)];
    const codeImaginary = Array(fftSize).fill(0);
    fft(signalReal, signalImaginary);
    fft(codeReal, codeImaginary);
    for (let i = 0; i < fftSize; i++) {
      const real = signalReal[i] * codeReal[i] + signalImaginary[i] * codeImaginary[i];
      const imaginary = signalImaginary[i] * codeReal[i] - signalReal[i] * codeImaginary[i];
      signalReal[i] = real;
      signalImaginary[i] = imaginary;
    }
    fft(signalReal, signalImaginary, true);
    scores = Array.from({length: size}, (_, phase) => {
      const wrap = fftSize + phase - size;
      const real = signalReal[phase] + (phase ? signalReal[wrap] : 0);
      const imaginary = signalImaginary[phase] + (phase ? signalImaginary[wrap] : 0);
      return Math.hypot(real, imaginary) / size;
    });
  } else {
    throw new Error("Unknown correlation search method.");
  }
  const best = scores.indexOf(Math.max(...scores));
  return {scores, best};
}

export function orbitPoint(hours, planeDegrees, slot = 0) {
  const inclination = 55 * Math.PI / 180;
  const planeNumber = planeDegrees / 60;
  const angle = 2 * Math.PI * hours / 11.967 + slot * Math.PI / 2 + (planeNumber % 2) * Math.PI / 4;
  const plane = planeDegrees * Math.PI / 180;
  const earthRotation = 2 * Math.PI * hours / 23.934;
  const latitude = Math.asin(Math.sin(inclination) * Math.sin(angle)) * 180 / Math.PI;
  const rawLongitude = (plane + Math.atan2(Math.cos(inclination) * Math.sin(angle), Math.cos(angle)) - earthRotation) * 180 / Math.PI;
  const longitude = ((rawLongitude + 180) % 360 + 360) % 360 - 180;
  return {latitude, longitude};
}

export function trackingStep(state, drift) {
  const truth = state.truth + drift;
  const error = truth - state.local;
  if (Math.abs(error) >= 1.5) return {...state, truth, error, locked: false, early: 0, late: 0};
  const early = Math.max(0, 1 - Math.abs(error + 0.5));
  const late = Math.max(0, 1 - Math.abs(error - 0.5));
  const local = state.local + 0.4 * (late - early);
  return {truth, local, error: truth - local, locked: true, early, late};
}
