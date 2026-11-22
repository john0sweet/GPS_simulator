// Interactive startup and acquisition illustrations for slides 16–25.
import {COLORS, clear, text, line, rect, circle, polyline, chart, format, seeded, clamp} from './kit.js';
import {caCode} from '../experiments.js';

export function classifyStart({almanac, almanacAge, ephemeris, positionTime, offHours}) {
  const usableAlmanac = almanac && almanacAge + offHours / 24 < 14;
  const usableEphemeris = ephemeris && offHours < 4;
  if (!usableAlmanac || !positionTime) return 'cold';
  return usableEphemeris ? 'hot' : 'warm';
}

export function powerBudget(signalDbm, integrationMs) {
  const noiseDbm = -174 + 10 * Math.log10(2e6);
  const cn0 = signalDbm + 174;
  const processingGain = 10 * Math.log10(2e6 * integrationMs / 1000);
  return {noiseDbm, cn0, processingGain, inputSnr: signalDbm - noiseDbm, outputSnr: cn0 + 10 * Math.log10(integrationMs / 1000)};
}

// Complex correlator power relative to mean noise power, in dB, at 200 trial phases.
export function correlationOutput(signalDbm, integrationMs, seed = 1) {
  const rng = seeded(seed), truePhase = 128, thresholdDb = 12;
  const signalAmplitude = Math.sqrt(10 ** (powerBudget(signalDbm, integrationMs).outputSnr / 10));
  const powers = Array.from({length: 200}, (_, i) => {
    const real = rng.gauss() / Math.SQRT2 + (i === truePhase ? signalAmplitude : 0);
    const imaginary = rng.gauss() / Math.SQRT2;
    return 10 * Math.log10(Math.max(1e-12, real * real + imaginary * imaginary));
  });
  return {powers, truePhase, thresholdDb};
}

// A deterministic display model; one cell means one code phase at one Doppler bin.
export function acquisitionCell(prn, phase, dopplerIndex, noise) {
  const hash = Math.sin((phase + 17) * 12.9898 + (dopplerIndex + 3) * 78.233) * 43758.5453;
  const background = (hash - Math.floor(hash)) * noise;
  const peak = Number(Number(prn) === 3 && phase === 412 && dopplerIndex === 12);
  return {score: background + peak * 1.4, peak: Boolean(peak)};
}

export function searchProgress(seconds, dwellMs, prn) {
  const total = 1023 * 21;
  const searched = Math.min(total, Math.floor(Math.max(0, seconds) * 1000 / dwellMs));
  const peakIndex = 12 * 1023 + 412;
  return {total, searched, elapsedMs: searched * dwellMs, found: Number(prn) === 3 && searched > peakIndex};
}

const CODE = caCode(4);
export function replicaCorrelation(offset) {
  // Piecewise-constant chips, integrated over the complete repeating code period.
  const whole = Math.floor(offset), fraction = offset - whole, length = CODE.length;
  const corr = (shift) => CODE.reduce((sum, chip, i) => sum + chip * CODE[((i - shift) % length + length) % length], 0) / length;
  const signed = (1 - fraction) * corr(whole) + fraction * corr(whole + 1);
  const products = CODE.slice(0, 16).map((chip, i) => {
    const a = CODE[((i - whole) % length + length) % length];
    const b = CODE[((i - whole - 1) % length + length) % length];
    return {received: chip, local: (1 - fraction) * a + fraction * b, product: chip * ((1 - fraction) * a + fraction * b)};
  });
  return {signed, magnitude: Math.abs(signed), products};
}

export function reducedSearch({almanac, positionTime, ephemeris, dwellMs}) {
  const prns = almanac && positionTime ? 8 : 32;
  const dopplers = almanac && positionTime ? 5 : 21;
  const phases = ephemeris && positionTime ? 32 : 1023;
  const cells = prns * dopplers * phases;
  const kind = !almanac || !positionTime ? 'cold' : ephemeris ? 'hot' : 'warm';
  return {prns, dopplers, phases, cells, searchSeconds: cells * dwellMs / 1000, kind};
}

export function motionSamples(windowSize) {
  const rng = seeded(2501), samples = [], count = clamp(Math.round(windowSize), 1, 15);
  const position = (t) => t <= 20 ? t : t <= 40 ? 20 + 4 * (t - 20) : 100 + (t - 40);
  for (let t = 0; t <= 60; t++) {
    const truth = position(t), fix = truth + rng.gauss() * 3, cross = rng.gauss() * 3;
    const doppler = (t < 20 ? 1 : t < 40 ? 4 : 1) + rng.gauss() * 0.18;
    samples.push({t, truth, fix, cross, doppler});
    const recent = samples.slice(Math.max(0, samples.length - count));
    samples[t].average = recent.reduce((sum, item) => sum + item.fix, 0) / recent.length;
    samples[t].difference = t ? fix - samples[t - 1].fix : 0;
  }
  return samples;
}

const slide16 = {
  slide: 16, title: 'GPS startup', objective: 'Classify a receiver start from its retained information and compare illustrative fix times.',
  prompts: ['Remove the almanac: what start is needed?', 'Keep the almanac but let the ephemeris expire.', 'Compare a hot start with a cold start.'],
  notes: 'Illustrative categories: an almanac is assumed useful for 14 days; ephemeris is assumed valid for less than 4 hours. Ages at shutdown increase by time off. Times are examples, not guarantees; real receivers vary.',
  canvas: {width: 720, height: 390},
  controls: [
    {id: 'almanac', type: 'checkbox', label: 'Has almanac', value: true},
    {id: 'almanacAge', type: 'range', label: 'Almanac age at shutdown', min: 0, max: 30, step: 1, value: 1, format: v => `${v} days`},
    {id: 'ephemeris', type: 'checkbox', label: 'Ephemeris valid at shutdown', value: true},
    {id: 'positionTime', type: 'checkbox', label: 'Approximate position and time known', value: true},
    {id: 'offHours', type: 'range', label: 'Time since switch-off', min: 0, max: 336, step: 1, value: 1, format: v => `${v} h`},
  ],
  draw(ctx, state, api) {
    clear(ctx, api.width, api.height);
    const kind = classifyStart(state);
    text(ctx, `Selected: ${kind.toUpperCase()} start`, 32, 38, {size: 20, color: COLORS.orange, weight: '600'});
    text(ctx, 'Illustrative time to first fix · logarithmic scale', 32, 75, {size: 14});
    const rows = [['cold', 750, '12.5–25 min'], ['warm', 30, '≈30 s'], ['hot', 2, '≈2 s']];
    rows.forEach(([name, seconds, label], i) => {
      const y = 110 + i * 70, w = Math.log10(seconds + 1) / Math.log10(1501) * 430;
      text(ctx, name.toUpperCase(), 32, y + 20, {size: 14, color: kind === name ? COLORS.orange : COLORS.text});
      rect(ctx, 125, y, w, 28, {fill: kind === name ? COLORS.orange : COLORS.blue});
      text(ctx, label, 570, y + 20, {size: 14});
    });
    text(ctx, `Effective almanac age: ${format(state.almanacAge + state.offHours / 24, 1)} days`, 32, 342, {size: 13, color: COLORS.muted});
    return `${kind.toUpperCase()} start. Cold: missing or stale context; warm: context but no valid ephemeris; hot: both context and valid ephemeris.`;
  },
};

const slide17 = {
  slide: 17, title: 'Cold start: signal beneath noise', objective: 'Relate the signal and thermal noise powers to coherent correlation gain.',
  prompts: ['Increase integration time: what happens to SNR?', 'Weaken the signal and compare before and after correlation.', 'Compare the 1 ms gain with about 30 dB.'],
  notes: 'Thermal noise density is −174 dBm/Hz at room temperature and bandwidth is 2 MHz; receiver noise figure is omitted. Gain is 10 log10(BT): about 33 dB at 1 ms, close to the common 30 dB 1023-chip approximation. C/N0 assumes noise density N0 = −174 dBm/Hz. The phase plot uses 200 illustrative independent complex-noise bins with one true-phase signal; power is relative to mean noise power and is clipped below ?20 dB for display. The 12 dB threshold is illustrative, not a calibrated detector; noise can cause false alarms or missed detections. Coherent integration is limited by navigation bits, Doppler and oscillator error.',
  canvas: {width: 720, height: 440}, animate: true,
  controls: [
    {id: 'signal', type: 'range', label: 'Received signal power', min: -145, max: -120, step: 1, value: -130, format: v => `${v} dBm`},
    {id: 'integration', type: 'range', label: 'Coherent integration', min: 1, max: 20, step: 1, value: 1, format: v => `${v} ms`},
  ],
  draw(ctx, state, api) {
    clear(ctx, api.width, api.height);
    const b = powerBudget(state.signal, state.integration);
    text(ctx, 'Power budget', 24, 30, {size: 17, weight: '600'});
    const entries = [['Signal', state.signal, COLORS.green], ['2 MHz noise', b.noiseDbm, COLORS.blue], ['Input SNR', b.inputSnr, COLORS.gold], ['Processing gain', b.processingGain, COLORS.orange], ['Output SNR', b.outputSnr, COLORS.green]];
    entries.forEach(([label, value, color], i) => {
      const x = 25 + i * 140;
      text(ctx, label, x, 58, {size: 12, color: COLORS.muted});
      text(ctx, `${format(value, 1)} ${i < 2 ? 'dBm' : 'dB'}`, x, 82, {size: 15, color});
    });
    text(ctx, `C/N₀ = ${format(b.cn0, 1)} dB-Hz`, 25, 115, {size: 14});
    const frame = Math.floor(api.t * 6) % 120;
    const rng = seeded(1729 + frame), pre = [];
    const preAmp = Math.sqrt(10 ** (b.inputSnr / 10));
    for (let i = 0; i < 130; i++) {
      const x = 35 + i * 5;
      pre.push([x, 191 - clamp(rng.gauss() * 15 + preAmp * 15 * Math.sin(i * 0.5), -42, 42)]);
    }
    line(ctx, 35, 191, 680, 191, {color: COLORS.faint});
    polyline(ctx, pre, {color: COLORS.blue});
    text(ctx, 'Before correlation: noise dominates (time →)', 35, 140, {size: 13});

    const output = correlationOutput(state.signal, state.integration, 417 + frame);
    const left = 64, right = 675, top = 260, bottom = 400;
    const px = i => left + i / (output.powers.length - 1) * (right - left);
    const py = value => bottom - (clamp(value, -20, 42) + 20) / 62 * (bottom - top);
    text(ctx, 'After correlation: power relative to mean noise (dB)', 35, 241, {size: 13});
    text(ctx, 'True phase ↓', px(output.truePhase), 255, {size: 12, color: COLORS.orange, align: 'center'});
    [-20, 0, 20, 40].forEach(value => {
      line(ctx, left, py(value), right, py(value), {color: COLORS.faint});
      text(ctx, `${value}`, left - 8, py(value) + 4, {size: 11, align: 'right', color: COLORS.muted});
    });
    line(ctx, px(output.truePhase), top, px(output.truePhase), bottom, {color: COLORS.orange, dash: [3, 5]});
    line(ctx, left, py(output.thresholdDb), right, py(output.thresholdDb), {color: COLORS.gold, dash: [5, 4]});
    text(ctx, 'Threshold +12 dB', right - 4, py(output.thresholdDb) - 5, {size: 12, color: COLORS.gold, align: 'right'});
    polyline(ctx, output.powers.map((power, i) => [px(i), py(power)]), {color: COLORS.blue, width: 1.2});
    circle(ctx, px(output.truePhase), py(output.powers[output.truePhase]), 4, {fill: COLORS.orange});
    text(ctx, 'Code phase bin 0', left, 420, {size: 12, color: COLORS.muted});
    text(ctx, '199', right, 420, {size: 12, color: COLORS.muted, align: 'right'});
    const detected = output.powers[output.truePhase] >= output.thresholdDb;
    return `Input SNR ${format(b.inputSnr, 1)} dB; C/N₀ ${format(b.cn0, 1)} dB-Hz; post-correlation SNR ${format(b.outputSnr, 1)} dB. The true-phase output is ${detected ? 'above' : 'below'} the illustrative threshold.`;
  },
};

const slide18 = {
  slide: 18, title: 'Cold start signal acquisition', objective: 'Explore a serial search across code phase, Doppler and satellite PRN.',
  prompts: ['Watch the sweep and compare searched cells with elapsed dwell time.', 'Choose the wrong PRN, restart and look for a peak.', 'Increase noise and compare the background.'],
  notes: 'Serial search is accelerated for display; each cell is one of 1,023 whole-chip phases and 21 Doppler centres from −5 to +5 kHz at 500 Hz spacing. The display groups phases into 64 columns. The peak and noise are illustrative; real detection uses thresholds and can produce false alarms or missed detections.',
  canvas: {width: 720, height: 430}, animate: true,
  controls: [
    {id: 'prn', type: 'select', label: 'PRN to search', options: [['1', 'PRN 1'], ['2', 'PRN 2'], ['3', 'PRN 3'], ['4', 'PRN 4'], ['5', 'PRN 5']], value: '3', onChange: (s, api) => {s.searched = 0; s.spentMs = 0; s.pendingMs = 0; api.restart();}},
    {id: 'dwell', type: 'range', label: 'Dwell per cell', min: 1, max: 20, step: 1, value: 1, format: v => `${v} ms`},
    {id: 'noise', type: 'range', label: 'Noise level', min: 0, max: 2, step: 0.1, value: 0.7},
    {id: 'reset', type: 'button', label: 'Restart sweep', action: (s, api) => {s.searched = 0; s.spentMs = 0; s.pendingMs = 0; api.restart();}},
  ],
  init(s) { s.searched = 0; s.spentMs = 0; s.pendingMs = 0; },
  draw(ctx, state, api) {
    state.pendingMs += api.dt * 100000;
    const count = Math.min(1023 * 21 - state.searched, Math.floor(state.pendingMs / state.dwell));
    state.searched += count; state.spentMs += count * state.dwell; state.pendingMs -= count * state.dwell;
    const p = {total: 1023 * 21, searched: state.searched, elapsedMs: state.spentMs, found: Number(state.prn) === 3 && state.searched > 12 * 1023 + 412};
    clear(ctx, api.width, api.height);
    const x0 = 85, y0 = 48, cw = 8.5, ch = 13;
    text(ctx, 'Code phase (chips)', 355, 25, {size: 13, align: 'center'});
    for (let d = 0; d < 21; d++) for (let col = 0; col < 64; col++) {
      const phase = Math.floor(col * 1023 / 64), index = d * 1023 + phase;
      const visited = index < p.searched, peak = d === 12 && col === Math.floor(412 * 64 / 1023) && p.found;
      const score = acquisitionCell(state.prn, phase, d, state.noise).score;
      const alpha = clamp(0.13 + score * 0.3, 0.13, 0.8);
      rect(ctx, x0 + col * cw, y0 + d * ch, cw - 1, ch - 1, {fill: peak ? COLORS.orange : visited ? `rgba(138,172,255,${alpha})` : COLORS.panel});
    }
    [0, 5, 10, 15, 20].forEach(d => text(ctx, `${-5 + d * 0.5}`, 74, y0 + d * ch + 10, {size: 11, align: 'right', color: COLORS.muted}));
    text(ctx, 'kHz', 35, 39, {size: 12, color: COLORS.muted});
    text(ctx, '0', x0, 342, {size: 12, color: COLORS.muted}); text(ctx, '1022', x0 + 64 * cw, 342, {size: 12, align: 'right', color: COLORS.muted});
    text(ctx, `Cells: ${p.searched.toLocaleString('en-GB')} / ${p.total.toLocaleString('en-GB')}    Simulated dwell: ${format(p.elapsedMs / 1000, 2)} s`, 85, 370, {size: 14});
    text(ctx, p.found ? 'Peak encountered (orange)' : p.searched === p.total ? 'Sweep complete: no peak for this PRN' : 'Searching…', 85, 400, {size: 14, color: p.found ? COLORS.orange : COLORS.text});
    return `${p.searched} cells searched in ${format(p.elapsedMs / 1000, 2)} simulated seconds. ${p.found ? 'A peak was found.' : 'No peak has yet been encountered.'}`;
  },
};

function replicaWidget(slide, preset, expectation) {
  return {
    slide, title: `Acquisition in time: ${slide === 21 ? 'first guess' : slide === 22 ? 'second attempt' : 'full correlation'}`,
    objective: 'Shift a local PRN replica and see how multiplication and integration reveal alignment.',
    prompts: ['Move the replica in quarter-chip steps.', 'Compare the product row and correlation near zero offset.', 'Compare this preset with the other acquisition slides.'],
    notes: 'The deck describes T0, T0 + 1/1024 ms and T0 + 2/1024 ms. One C/A chip is approximately 1/1023 ms; these presets use offsets −2, −1 and 0 chips. PRN 4 has a small negative sidelobe at −2 chips, almost zero at −1, and full alignment at zero. The first 16 chips are displayed; the meter and curve integrate all 1,023 chips. Fractional chips use exact rectangular-chip overlap; the absolute correlation is plotted.',
    canvas: {width: 720, height: 480},
    controls: [{id: 'offset', type: 'range', label: 'Replica offset from alignment', min: -3, max: 3, step: 0.25, value: preset, format: v => `${format(v, 2)} chips`}],
    draw(ctx, state, api) {
      clear(ctx, api.width, api.height);
      const model = replicaCorrelation(state.offset), x0 = 138, step = 32, ys = [75, 135, 195];
      text(ctx, `Preset: ${expectation}`, 24, 27, {size: 14, color: COLORS.orange});
      ['Received', 'Replica', 'Product'].forEach((label, i) => text(ctx, label, 20, ys[i] + 4, {size: 13}));
      const chipAt = (index) => CODE[((index % CODE.length) + CODE.length) % CODE.length];
      for (let i = 0; i < 16; i++) {
        line(ctx, x0 + i * step, 55, x0 + i * step, 222, {color: COLORS.faint});
        for (let q = 0; q < 4; q++) {
          const incoming = chipAt(i), local = chipAt(Math.floor(i + (q + 0.5) / 4 - state.offset));
          [incoming, local, incoming * local].forEach((v, row) => {
            const y = ys[row] - v * 13, x = x0 + i * step + q * step / 4;
            line(ctx, x, y, x + step / 4, y, {color: [COLORS.green, COLORS.blue, COLORS.orange][row], width: 2});
            if (q > 0) {
              const prevLocal = chipAt(Math.floor(i + (q - 0.5) / 4 - state.offset));
              const prev = row === 0 ? incoming : row === 1 ? prevLocal : incoming * prevLocal;
              if (prev !== v) line(ctx, x, ys[row] - prev * 13, x, y, {color: [COLORS.green, COLORS.blue, COLORS.orange][row], width: 2});
            } else if (i > 0) {
              const prevReceived = chipAt(i - 1), prevLocal = chipAt(Math.floor(i - 0.125 - state.offset));
              const prev = row === 0 ? prevReceived : row === 1 ? prevLocal : prevReceived * prevLocal;
              if (prev !== v) line(ctx, x, ys[row] - prev * 13, x, y, {color: [COLORS.green, COLORS.blue, COLORS.orange][row], width: 2});
            }
          });
        }
      }
      text(ctx, 'First 16 chips shown; integrated over all 1,023', x0, 237, {size: 12, color: COLORS.muted});
      text(ctx, `Signed sum / 1,023 = ${format(model.signed, 3)}   |correlation| = ${format(model.magnitude, 3)}`, 25, 270, {size: 14});
      rect(ctx, 25, 283, 250, 12, {fill: COLORS.panel}); rect(ctx, 25, 283, 250 * model.magnitude, 12, {fill: COLORS.orange});
      const a = chart(ctx, {x: 100, y: 318, w: 530, h: 115, xMin: -3, xMax: 3, yMin: 0, yMax: 1, xTicks: 6, yTicks: 2, xLabel: 'Offset (chips)', yLabel: '|Correlation|', yFormat: v => format(v, 1)});
      const points = Array.from({length: 49}, (_, i) => {const offset = -3 + i / 8; return [a.px(offset), a.py(replicaCorrelation(offset).magnitude)];});
      polyline(ctx, points, {color: COLORS.green, width: 2});
      circle(ctx, a.px(state.offset), a.py(model.magnitude), 5, {fill: COLORS.orange});
      return `${expectation} At ${format(state.offset, 2)} chips the signed correlation is ${format(model.signed, 3)} and its magnitude is ${format(model.magnitude, 3)}.`;
    },
  };
}

const slide24 = {
  slide: 24, title: 'Warm and hot start', objective: 'See how retained information narrows a serial acquisition search.',
  prompts: ['Add almanac and position/time together. How many satellites and Doppler bins remain?', 'Add valid ephemeris and compare the code window.', 'Change dwell time and compare the search estimate with the example TTFF.'],
  notes: 'Illustrative assumptions: 32 candidate PRNs, 21 Doppler centres and 1,023 code phases become 8 PRNs and 5 Doppler centres with almanac plus position/time, and 32 code phases when position/time and valid ephemeris are available. These are not universal receiver limits. Search estimates are serial worst-case dwell only; the fixed TTFF examples also include navigation data and implementation effects and are not calculated from the grid. A hot military receiver may proceed to P(Y) tracking where authorised.',
  canvas: {width: 720, height: 440},
  controls: [
    {id: 'almanac', type: 'checkbox', label: 'Almanac known', value: true},
    {id: 'positionTime', type: 'checkbox', label: 'Position and time known', value: true},
    {id: 'ephemeris', type: 'checkbox', label: 'Ephemeris valid', value: false},
    {id: 'dwellMs', type: 'range', label: 'Dwell per cell', min: 1, max: 20, step: 1, value: 1, format: v => `${v} ms`},
  ],
  draw(ctx, state, api) {
    clear(ctx, api.width, api.height);
    const m = reducedSearch(state), x0 = 85, y0 = 48, cw = 8.5, ch = 11;
    text(ctx, 'Code phase (chips)', 355, 25, {size: 13, align: 'center'});
    for (let d = 0; d < 21; d++) for (let col = 0; col < 64; col++) {
      const inDoppler = m.dopplers === 21 || (d >= 8 && d <= 12);
      const inPhase = m.phases === 1023 || (col >= 31 && col <= 32);
      rect(ctx, x0 + col * cw, y0 + d * ch, cw - 1, ch - 1, {fill: inDoppler && inPhase ? COLORS.blue : COLORS.panel});
    }
    [0, 5, 10, 15, 20].forEach(d => text(ctx, `${-5 + d * 0.5}`, 74, y0 + d * ch + 9, {size: 11, align: 'right', color: COLORS.muted}));
    text(ctx, 'kHz', 35, 39, {size: 12, color: COLORS.muted});
    text(ctx, '0', x0, 300, {size: 12, color: COLORS.muted}); text(ctx, '1022', x0 + 64 * cw, 300, {size: 12, align: 'right', color: COLORS.muted});
    text(ctx, `${m.prns} PRNs × ${m.dopplers} Doppler bins × ${m.phases} phases = ${m.cells.toLocaleString('en-GB')} cells`, 32, 332, {size: 14});
    text(ctx, `Serial worst-case dwell: ${format(m.searchSeconds, 1)} s · ${m.kind.toUpperCase()} example`, 32, 360, {size: 14, color: COLORS.orange});
    text(ctx, 'Typical illustrative TTFF: cold 12.5–25 min · warm ≈30 s · hot ≈2 s', 32, 392, {size: 13});
    text(ctx, 'Grid shows one PRN; excluded cells are dark.', 32, 418, {size: 12, color: COLORS.muted});
    return `${m.kind.toUpperCase()} start: ${m.cells.toLocaleString('en-GB')} cells and ${format(m.searchSeconds, 1)} s serial dwell, excluding data collection and processing overhead.`;
  },
};

const slide25 = {
  slide: 25, title: 'Position vs velocity', objective: 'Compare noisy position fixes, a lagging moving average and two velocity measurements.',
  prompts: ['Increase the averaging window: what happens to scatter and lag?', 'Compare the two velocity traces around a speed change.', 'Watch the motion repeat and relate a short interval to an average pace.'],
  notes: 'Seeded, independent Gaussian position noise (3 m standard deviation) and Doppler speed noise (0.18 m/s); one fix per second on a straight path. The trailing average is causal and initially uses fewer samples. Differenced velocity uses consecutive raw position fixes; Doppler estimates instantaneous line-of-motion speed. This idealised one-dimensional example omits geometry, correlated errors and receiver filtering.',
  canvas: {width: 720, height: 475}, animate: true,
  controls: [{id: 'window', type: 'range', label: 'Trailing position-average window', min: 1, max: 15, step: 1, value: 5, format: v => `${v} fixes (${v} s)`}],
  draw(ctx, state, api) {
    clear(ctx, api.width, api.height);
    const samples = motionSamples(state.window), index = Math.floor(api.t * 3) % samples.length, current = samples[index];
    const x = value => 55 + value / 120 * 590;
    text(ctx, `Receiver path · t = ${index} s`, 28, 27, {size: 15, weight: '600'});
    line(ctx, 55, 96, 645, 96, {color: COLORS.grid, width: 2});
    samples.slice(0, index + 1).forEach(s => circle(ctx, x(s.fix), 96 - clamp(s.cross * 3, -45, 45), 2.5, {fill: COLORS.blue}));
    circle(ctx, x(current.truth), 96, 7, {fill: COLORS.green});
    circle(ctx, x(current.average), 96, 7, {stroke: COLORS.orange, width: 3});
    text(ctx, 'Green: true position   Blue: fixes   Orange ring: trailing mean', 30, 163, {size: 12});
    text(ctx, `Current mean error: ${format(current.average - current.truth, 1)} m  (negative means behind)`, 30, 187, {size: 13, color: COLORS.orange});
    const a = chart(ctx, {x: 72, y: 226, w: 590, h: 175, xMin: 0, xMax: 60, yMin: -10, yMax: 12, xTicks: 6, yTicks: 4, xLabel: 'Time (s)', yLabel: 'Speed (m/s)'});
    const visible = samples.slice(0, index + 1);
    polyline(ctx, visible.map(s => [a.px(s.t), a.py(clamp(s.difference, -10, 12))]), {color: COLORS.blue});
    polyline(ctx, visible.map(s => [a.px(s.t), a.py(s.doppler)]), {color: COLORS.green, width: 2});
    line(ctx, a.px(index), a.py(-10), a.px(index), a.py(12), {color: COLORS.orange, dash: [4, 4]});
    text(ctx, 'Blue: differenced fixes   Green: Doppler speed   Orange: current time', 72, 462, {size: 12});
    return `At ${index} s the trailing position mean is ${format(current.average - current.truth, 1)} m from truth. Longer averages reduce scatter but lag changes; Doppler speed is less noisy than differences of fixes.`;
  },
};

export const widgets = [slide16, slide17, slide18,
  replicaWidget(21, -2, 'T0: slight correlation'),
  replicaWidget(22, -1, 'T0 + 1/1024 ms: almost no correlation'),
  replicaWidget(23, 0, 'T0 + 2/1024 ms: full correlation'),
  slide24, slide25];
