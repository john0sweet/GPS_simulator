// Conceptual NAVWAR awareness widgets. All scenarios and numeric effects are illustrative.
import {C, COLORS, R_EARTH_M, clamp, seeded, clear, text, line, circle, rect, polyline, chart, worldMap, format} from './kit.js';

export function trackState(mode, seconds) {
  const t = clamp(seconds, 0, 60), age = Math.max(0, t - 10);
  const truth = [t * 0.12, Math.sin(t / 12) * 0.3];
  const displayed = mode === 'spoofing' ? [truth[0], truth[1] + age * 0.035]
    : mode === 'jamming' && age > 0 ? [truth[0], Math.sin(10 / 12) * 0.3] : [...truth];
  return {truth, displayed, errorKm: Math.hypot(...truth.map((v, i) => v - displayed[i])),
    uncertaintyKm: mode === 'jamming' ? 0.03 + age * 0.012 : 0.03,
    available: mode !== 'jamming' || age === 0};
}

export function syntheticCells(seed = 124) {
  const rng = seeded(seed);
  return Array.from({length: 96}, (_, i) => {
    const total = Math.floor(rng() * 80), fraction = rng() ** 2;
    return {id: i, column: i % 16, row: Math.floor(i / 16), total, degraded: Math.round(total * fraction)};
  });
}
export function cellStats(cell, density = 100, threshold = 20, minimum = 5) {
  const total = Math.round(cell.total * clamp(density, 0, 100) / 100);
  const degraded = cell.total ? Math.min(total, Math.round(total * cell.degraded / cell.total)) : 0;
  const percent = total ? degraded / total * 100 : null;
  const band = total < minimum ? 'unknown' : percent < threshold ? 'green' : percent < Math.min(100, threshold * 2) ? 'amber' : 'red';
  return {total, degraded, percent, band};
}

export const SCENARIOS = [
  {name: 'Faulty television amplifier leaks unwanted energy', category: 'accidental', why: 'Unintended equipment emissions can disrupt weak received signals.'},
  {name: 'Solar radio burst raises background noise', category: 'environmental', why: 'Natural solar emissions can reduce signal quality.'},
  {name: 'Intentional interference aimed at denying navigation', category: 'deliberate', why: 'The stated intent is deliberate denial of service.'},
  {name: 'Privacy device intentionally switched on in a truck', category: 'deliberate', why: 'Intentional interference may also affect uninvolved users.'},
  {name: 'Ionospheric scintillation during space weather', category: 'environmental', why: 'Rapid propagation changes can disrupt tracking.'},
  {name: 'Authorised interference exercise at a test range', category: 'deliberate', why: 'Deliberate does not necessarily mean hostile; authorised testing is intentional.'},
  {name: 'Reflections in an urban canyon distort ranging', category: 'environmental', why: 'The built environment causes multipath, without an interfering transmitter.'},
  {name: 'Damaged electronic equipment emits unintentionally', category: 'accidental', why: 'Equipment faults produce unintended emissions.'},
  {name: 'Terrain masks satellites along a valley route', category: 'environmental', why: 'Obstruction is a local environmental limitation, not evidence of attack.'},
];
export function classifyScenario(index, answer) {
  const scenario = SCENARIOS[index];
  return {correct: Boolean(scenario && answer === scenario.category), explanation: scenario?.why || 'Choose a scenario.'};
}

const THREATS = ['Jamming', 'Spoofing', 'Cyber', 'Kinetic'];
const SEGMENTS = ['Control', 'Space', 'User'];
const EFFECTS = [
  ['Ground-site reception disrupted', 'Not a direct spacecraft damage effect', 'Tracking degraded or lost'],
  ['Ground reference data may be misleading', 'Not a direct spacecraft damage effect', 'Plausible but wrong position or time'],
  ['Data or service availability compromised', 'Command or service availability affected', 'Receiver data or software compromised'],
  ['Physical site unavailable', 'Satellite physically unavailable', 'Local equipment physically unavailable'],
];
export function threatEffect(threat, segment) {
  const row = THREATS.indexOf(threat), col = SEGMENTS.indexOf(segment);
  return {effect: EFFECTS[row]?.[col] || 'Choose a cell.', commonUser: segment === 'User' && ['Jamming', 'Spoofing'].includes(threat)};
}

// Isotropic free-space teaching abstraction, not an interference prediction tool.
export function denialRadiusKm(powerW, toleranceDb = 40, protectionDb = 0) {
  if (powerW <= 0) return 0;
  const wavelength = C / 1575.42e6;
  const allowedLossDb = 10 * Math.log10(powerW * 1000) - (-130) - toleranceDb - protectionDb;
  return wavelength / (4 * Math.PI) * 10 ** (allowedLossDb / 20) / 1000;
}
export function radioHorizonKm(heightM, sourceHeightM = 2) {
  return (Math.sqrt(2 * R_EARTH_M * Math.max(0, heightM)) + Math.sqrt(2 * R_EARTH_M * Math.max(0, sourceHeightM))) / 1000;
}
export function affectedReach(powerW, altitudeM, toleranceDb = 40) {
  const radius = denialRadiusKm(powerW, toleranceDb), horizon = radioHorizonKm(altitudeM);
  const horizontal = Math.sqrt(Math.max(0, radius ** 2 - ((altitudeM - 2) / 1000) ** 2));
  const reach = Math.min(horizontal, horizon);
  return {radius, horizon, reach, areaKm2: Math.PI * reach ** 2};
}
export function protectionEffect(powerW, toleranceDb, protectionDb) {
  const baseline = denialRadiusKm(powerW, toleranceDb), protectedRadius = denialRadiusKm(powerW, toleranceDb, protectionDb);
  return {baseline, protectedRadius, radiusFactor: 10 ** (protectionDb / 20), areaFactor: 10 ** (protectionDb / 10)};
}

export function interferenceState(approach) {
  const strength = clamp(approach, 0, 100);
  const cn0 = [47, 45, 43, 42, 41, 40, 38, 36].map(v => Math.max(0, v - strength * 0.38));
  const tracked = cn0.filter(v => v >= 28).length;
  const dop = tracked >= 4 ? 1.6 + (8 - tracked) * 0.8 : null;
  const fix = tracked >= 4, alert = tracked < 6;
  return {cn0, tracked, dop, fix, alert, navigation: !fix ? 'NO GPS FIX' : alert ? 'INTEGRITY ALERT' : 'GPS AVAILABLE',
    timing: !fix ? 'HOLDOVER — uncertainty grows' : 'GPS DISCIPLINED',
    adsb: !fix ? 'POSITION QUALITY UNAVAILABLE' : alert ? 'POSITION QUALITY REDUCED' : 'POSITION QUALITY NORMAL'};
}
export function insCoast(hours, driftNmPerHour) {
  const age = Math.max(0, hours), driftNm = age * Math.max(0, driftNmPerHour);
  return {driftNm, uncertaintyNm: 0.05 + driftNm, unableRnp: 0.05 + driftNm > 0.3};
}

const range = (id, label, min, max, value, step = 1, unit = '') => ({id, type: 'range', label, min, max, value, step, format: v => `${format(v, step < 1 ? 1 : 0)}${unit}`});
const select = (id, label, options, value) => ({id, type: 'select', label, options, value});
const check = (id, label, value = false) => ({id, type: 'checkbox', label, value});
function wrap(ctx, message, x, y, maxWidth = 650, color = COLORS.text) {
  let row = '';
  for (const word of message.split(' ')) {
    const next = row ? `${row} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && row) { text(ctx, row, x, y, {size: 13, color}); y += 20; row = word; }
    else row = next;
  }
  text(ctx, row, x, y, {size: 13, color});
}
function heading(ctx, title, subtitle) {
  text(ctx, title, 20, 28, {size: 17, weight: '600'});
  if (subtitle) text(ctx, subtitle, 20, 50, {size: 12, color: COLORS.muted});
}
function advance(state, api, id, speed, max) {
  if (state.playing) {
    api.set(id, Math.min(max, state[id] + api.dt * speed));
    if (state[id] >= max) state.playing = false;
  }
}
const playControls = (id) => [
  {id: 'play', type: 'button', label: 'Play / pause', action: s => { s.playing = !s.playing; }},
  {id: 'reset', type: 'button', label: 'Reset', action: (s, api) => { s.playing = false; api.set(id, 0); }},
];
const base = (slide, title, objective, prompts, notes, controls, draw, extra = {}) => ({slide, title, objective, prompts, notes, canvas: {width: 720, height: 420}, controls, draw, ...extra});

const slide122 = base(122, "Where you aren't", 'Distinguish an unavailable position from a misleading position.',
  ['Play the true track with no interference.', 'Compare jamming and spoofing after 10 seconds.', 'Does a plausible displayed track prove it is correct?'],
  'Synthetic 2-D track in kilometres. Interference begins at 10 seconds. Coasting assumes continued eastbound travel; a growing circle illustrates uncertainty, not a statistical bound. Spoofing need not produce an alert.',
  [select('mode', 'Interference', [['none', 'None'], ['jamming', 'Jamming'], ['spoofing', 'Spoofing']], 'none'), range('seconds', 'Elapsed time', 0, 60, 0, 0.5, ' s'), ...playControls('seconds')],
  (ctx, s, api) => {
    advance(s, api, 'seconds', 5, 60); clear(ctx, api.width, api.height);
    heading(ctx, 'True track versus navigation display', 'Green: truth • Blue: displayed / coasted estimate • interference starts at 10 s');
    const screen = ([x, y]) => [55 + x * 80, 280 - y * 80];
    const samples = Array.from({length: Math.floor(s.seconds) + 1}, (_, i) => trackState(s.mode, i));
    polyline(ctx, samples.map(p => screen(p.truth)), {color: COLORS.green, width: 3});
    polyline(ctx, samples.map(p => screen(p.displayed)), {color: COLORS.blue, dash: [5, 4], width: 2});
    const p = trackState(s.mode, s.seconds), [dx, dy] = screen(p.displayed);
    circle(ctx, dx, dy, p.uncertaintyKm * 80, {stroke: p.available ? COLORS.blue : COLORS.gold, dash: [4, 4]});
    circle(ctx, ...screen(p.truth), 7, {fill: COLORS.green}); circle(ctx, dx, dy, 5, {fill: COLORS.blue});
    text(ctx, p.available ? 'Displayed position' : 'COASTING — GPS position unavailable', 20, 350, {color: p.available ? COLORS.blue : COLORS.gold});
    text(ctx, `True/displayed separation: ${format(p.errorKm, 2)} km`, 20, 378, {size: 15});
    return `${p.available ? 'GPS display available' : 'No GPS fix; estimate only'}. Truth is shown for teaching; a real user does not have this reference.`;
  }, {animate: true});

const MAP = {x: 24, y: 78, w: 672, h: 252};
const BAND_COLOR = {green: COLORS.green, amber: COLORS.gold, red: COLORS.red, unknown: COLORS.grid};
function mapCellAt(x, y) {
  if (x < MAP.x || x >= MAP.x + MAP.w || y < MAP.y || y >= MAP.y + MAP.h) return null;
  return Math.floor((y - MAP.y) / (MAP.h / 6)) * 16 + Math.floor((x - MAP.x) / (MAP.w / 16));
}
const slide124 = base(124, 'GPS interference maps', 'Interpret reported accuracy without confusing sparse traffic with good reception.',
  ['Reduce traffic to zero: what can be concluded?', 'Change the degraded-accuracy threshold.', 'Click a cell or choose its number to inspect reports.'],
  'Every cell and report is seeded synthetic data, unrelated to actual locations or events. Aircraft-reported accuracy can suggest interference but cannot establish its cause. Fewer than five reports means unknown. Green < T; amber T to < 2T; red ≥ 2T.',
  [range('threshold', 'Band threshold T (% degraded)', 5, 45, 20, 1, '%'), range('density', 'Traffic density', 0, 100, 100, 1, '%'), range('cell', 'Selected cell', 1, 96, 1)],
  (ctx, s, api) => {
    clear(ctx, api.width, api.height); heading(ctx, 'SYNTHETIC reported navigation accuracy', 'Not live data • colours are fractions of degraded reports, not proof of jamming');
    const map = worldMap(ctx, MAP.x, MAP.y, MAP.w, MAP.h, api.redraw);
    const cells = s.cells || syntheticCells();
    cells.forEach(cell => {
      const stats = cellStats(cell, s.density, s.threshold);
      const [x, y] = map.project(-180 + cell.column * 22.5, 90 - cell.row * 30);
      ctx.globalAlpha = 0.65; rect(ctx, x + 1, y + 1, 40, 40, {fill: BAND_COLOR[stats.band]}); ctx.globalAlpha = 1;
      if (cell.id === s.cell - 1) rect(ctx, x + 1, y + 1, 40, 40, {stroke: COLORS.white, width: 3});
    });
    const stats = cellStats(cells[s.cell - 1], s.density, s.threshold);
    text(ctx, `Green < ${s.threshold}%    Amber < ${s.threshold * 2}%    Red ≥ ${s.threshold * 2}%    Grey: < 5 reports`, 24, 355, {size: 12});
    text(ctx, `Cell ${s.cell}: ${stats.degraded}/${stats.total} degraded • ${stats.percent === null ? 'no reports' : format(stats.percent, 0) + '%'} • ${stats.band}`, 24, 385, {size: 14});
    return stats.band === 'unknown' ? 'Unknown: insufficient traffic. Absence of reports is not evidence of clean reception.' : 'Reported accuracy is an indicator, not a diagnosis; corroborate with independent observations.';
  }, {init(s) { s.cells = syntheticCells(); }, onPointer(p, s, api) { const cell = mapCellAt(p.x, p.y); if (p.type !== 'down' || cell === null) return false; api.set('cell', cell + 1); return true; }});

const slide125 = base(125, 'Deliberate, accidental, environmental', 'Classify causes of degraded reception and explain why an effect alone does not prove intent.',
  ['Classify each of the nine scenarios.', 'Compare authorised testing with accidental leakage.', 'Could degraded accuracy alone reveal the cause?'],
  'These are awareness examples, not incident diagnoses. Environmental includes natural propagation and local obstruction/multipath. One scored answer per card; resetting starts a new attempt.',
  [range('scenario', 'Scenario card', 1, 9, 1), select('answer', 'Classification', [['deliberate', 'Deliberate'], ['accidental', 'Accidental'], ['environmental', 'Environmental']], 'deliberate'),
    {id: 'submit', type: 'button', label: 'Check answer', action(s) { const i = s.scenario - 1; if (!s.answers[i]) s.answers[i] = {answer: s.answer, ...classifyScenario(i, s.answer)}; }},
    {id: 'reset', type: 'button', label: 'Reset quiz', action(s, api) { s.answers = {}; api.set('scenario', 1); }}],
  (ctx, s, api) => {
    clear(ctx, api.width, api.height); heading(ctx, 'What caused the effect?', 'Select a numbered card, choose a category, then check your answer');
    SCENARIOS.forEach((_, i) => {
      const x = 26 + i * 75, result = s.answers[i];
      rect(ctx, x, 75, 64, 45, {fill: s.scenario === i + 1 ? COLORS.faint : COLORS.panel, stroke: result ? result.correct ? COLORS.green : COLORS.orange : COLORS.grid});
      text(ctx, String(i + 1), x + 32, 104, {align: 'center', size: 17});
    });
    wrap(ctx, SCENARIOS[s.scenario - 1].name, 28, 166, 650);
    const result = s.answers[s.scenario - 1];
    if (result) {
      text(ctx, `${result.correct ? 'Correct' : 'Not this category'} — ${SCENARIOS[s.scenario - 1].category}`, 28, 230, {color: result.correct ? COLORS.green : COLORS.gold});
      wrap(ctx, result.explanation, 28, 258);
    } else text(ctx, 'Choose a classification below the diagram.', 28, 230, {color: COLORS.muted});
    const answers = Object.values(s.answers), score = answers.filter(a => a.correct).length;
    text(ctx, `${score} correct • ${answers.length}/9 answered`, 28, 370, {size: 16});
    return result ? result.explanation : 'Classify intent and mechanism, not merely the observed navigation error.';
  }, {init(s) { s.answers = {}; }, onPointer(p, s, api) { if (p.type !== 'down' || p.y < 75 || p.y > 120) return false; const i = Math.floor((p.x - 26) / 75); if (i < 0 || i > 8 || (p.x - 26) % 75 > 64) return false; api.set('scenario', i + 1); return true; }});

const slide126 = base(126, 'Deliberate action', 'Relate threat effects to the control, space and user segments.',
  ['Select jamming in the user segment.', 'Compare service disruption with physical damage.', 'Which threats are most commonly encountered by users?'],
  'Conceptual effects matrix, not an attack-method catalogue. Highlighted user cells emphasise common direct reception threats; other cells describe possible effects, not equal likelihood. Blank-like space entries intentionally distinguish signal interference from physical damage.',
  [select('threat', 'Threat type', THREATS.map(v => [v, v]), 'Jamming'), select('segment', 'Segment', SEGMENTS.map(v => [v, v]), 'User')],
  (ctx, s, api) => {
    clear(ctx, api.width, api.height); heading(ctx, 'Threat × segment', 'Orange: common direct user reception threats • click a cell or use the selectors');
    SEGMENTS.forEach((v, i) => text(ctx, v, 225 + i * 185, 84, {align: 'center', size: 14}));
    THREATS.forEach((v, row) => {
      text(ctx, v, 20, 126 + row * 47, {size: 14});
      SEGMENTS.forEach((segment, col) => {
        const x = 135 + col * 185, y = 99 + row * 47;
        const common = threatEffect(v, segment).commonUser, selected = s.threat === v && s.segment === segment;
        rect(ctx, x, y, 178, 39, {fill: COLORS.panel, stroke: selected ? COLORS.white : common ? COLORS.orange : COLORS.grid, width: selected || common ? 2 : 1});
        text(ctx, common ? 'Common user effect' : 'Inspect effect', x + 89, y + 25, {size: 12, align: 'center', color: common ? COLORS.orange : COLORS.text});
      });
    });
    const result = threatEffect(s.threat, s.segment);
    text(ctx, `${s.threat} / ${s.segment}`, 20, 320, {size: 16}); wrap(ctx, result.effect, 20, 348);
    wrap(ctx, 'Defence: cross-check data, monitor integrity and preserve independent navigation options.', 20, 382);
    return `${result.effect}. ${result.commonUser ? 'Direct user reception threat highlighted.' : 'Effects and likelihood depend on context.'}`;
  }, {onPointer(p, s, api) { if (p.type !== 'down') return false; const col = Math.floor((p.x - 135) / 185), row = Math.floor((p.y - 99) / 47); if (col < 0 || col > 2 || row < 0 || row > 3 || (p.x - 135) % 185 > 178 || (p.y - 99) % 47 > 39) return false; api.set('threat', THREATS[row]); api.set('segment', SEGMENTS[col]); return true; }});

const PHYSICS_NOTES = 'Generic isotropic free-space, inverse-square teaching model at GPS L1 with received GPS set to −130 dBm. EIRP, receiver tolerance and protective gains are illustrative, not equipment specifications or operational predictions. Ignores bandwidth, antenna patterns, processing, terrain, buildings, propagation variability and receiver diversity. No real deployment locations are modelled.';
const powerControl = () => ({id: 'power', type: 'range', label: 'Illustrative EIRP (log scale)', min: -30, max: 25, value: 0, step: 1, format: v => `${format(10 ** (v / 10), v < 0 ? 3 : 1)} W`});
function radiusPlane(ctx, radius, baseline = radius) {
  const scale = 155 / Math.max(1, baseline), cx = 250, cy = 230;
  for (let i = -3; i <= 3; i++) { line(ctx, cx + i * 50, 74, cx + i * 50, 385, {color: COLORS.faint}); line(ctx, 94, cy + i * 50, 406, cy + i * 50, {color: COLORS.faint}); }
  if (baseline !== radius) circle(ctx, cx, cy, baseline * scale, {stroke: COLORS.orange, dash: [6, 4]});
  circle(ctx, cx, cy, radius * scale, {fill: 'rgba(255,173,99,.16)', stroke: COLORS.gold, width: 2});
  circle(ctx, cx, cy, 5, {fill: COLORS.white});
  line(ctx, cx, cy, cx + radius * scale, cy, {color: COLORS.gold});
  text(ctx, 'Hypothetical source', cx, 404, {align: 'center', size: 12});
  text(ctx, 'Plan view • auto-scaled', 20, 68, {size: 11, color: COLORS.muted});
}
const slide127 = base(127, 'Types of jamming', 'Explore inverse-square scaling and receiver tolerance without treating a simple model as a coverage prediction.',
  ['Increase power by 10× and compare radius.', 'Raise tolerance by 10 dB.', 'Enable the illustrative line-of-sight limit.'], PHYSICS_NOTES,
  [powerControl(), range('tolerance', 'Required J/S tolerance', 25, 60, 40, 1, ' dB'), check('los', 'Apply illustrative 10 km line-of-sight limit')],
  (ctx, s, api) => {
    clear(ctx, api.width, api.height); heading(ctx, 'Illustrative free-space scaling — not a real coverage map');
    const power = 10 ** (s.power / 10), free = denialRadiusKm(power, s.tolerance), radius = s.los ? Math.min(10, free) : free;
    radiusPlane(ctx, radius);
    text(ctx, `Radius: ${format(radius, 2)} km`, 435, 125, {size: 17, color: COLORS.gold});
    text(ctx, `Free-space: ${format(free, 2)} km`, 435, 160, {size: 13});
    text(ctx, `Area: ${format(Math.PI * radius ** 2, 1)} km²`, 435, 190, {size: 13});
    wrap(ctx, '10× power → √10× radius; terrain and antenna geometry can dominate the real effect.', 435, 235, 255);
    wrap(ctx, 'J/S exceeds tolerance inside the circle. Scale changes with the model radius.', 435, 325, 250);
    return 'This is a generic physics illustration only. Lower-power devices and higher-power sources can both affect weak-signal reception; power alone does not define real reach.';
  });

const slide128 = base(128, 'Jammer power and reach', 'Explain why an airborne receiver can have a much wider line of sight than a ground receiver.',
  ['Compare ground level with 10 km altitude.', 'Compare 1, 10 and 100 W illustrative sources.', 'Is reach limited by line of sight or by received strength?'],
  `${PHYSICS_NOTES} Horizon uses √(2Rh) for each antenna, with a 2 m source antenna and no atmospheric refraction. Horizontal footprint is limited by both slant-range strength and horizon. More altitude increases visibility, but a finite power budget can ultimately limit the footprint. Cross-section is vertically exaggerated.`,
  [range('altitude', 'Receiver altitude', 0, 12000, 10000, 100, ' m'), select('power', 'Illustrative power', [['1', '1 W'], ['10', '10 W'], ['100', '100 W']], '10')],
  (ctx, s, api) => {
    clear(ctx, api.width, api.height); heading(ctx, 'Line of sight grows with height', 'Side view • vertically exaggerated • orange shading: modelled affected footprint');
    const air = affectedReach(Number(s.power), s.altitude), ground = affectedReach(Number(s.power), 2);
    const sx = d => 65 + d / 420 * 600, sy = h => 290 - h / 12000 * 175;
    const ax = sx(air.reach), ay = sy(s.altitude);
    rect(ctx, sx(0), 292, sx(air.reach) - sx(0), 24, {fill: 'rgba(255,173,99,.3)'});
    line(ctx, 35, 290, 690, 290, {color: COLORS.green, width: 2});
    line(ctx, sx(0), 278, sx(air.horizon), ay, {color: COLORS.muted, dash: [5, 5]});
    line(ctx, sx(0), 278, ax, ay, {color: COLORS.gold, width: 2});
    circle(ctx, ax, ay, 7, {fill: COLORS.blue}); circle(ctx, sx(0), 278, 5, {fill: COLORS.white});
    text(ctx, `Receiver ${format(s.altitude, 0)} m`, clamp(ax - 40, 80, 510), ay - 18, {size: 13, color: COLORS.blue});
    text(ctx, 'Source: 2 m', 35, 342, {size: 12});
    text(ctx, `Airborne horizon: ${format(air.horizon)} km • affected reach: ${format(air.reach)} km`, 35, 368, {size: 13});
    text(ctx, `Ground reach: ${format(ground.reach)} km • airborne footprint: ${format(air.areaKm2, 0)} km²`, 35, 394, {size: 13});
    return `Visibility is not denial: the affected reach is the smaller of line of sight and signal-strength reach. Ground footprint ${format(ground.areaKm2, 0)} km²; airborne ${format(air.areaKm2, 0)} km².`;
  });

const PROTECTIONS = [['blocking', 'Illustrative shielding / placement (+10 dB)', 10], ['processing', 'Illustrative P(Y)/M-code processing (+10 dB)', 10], ['crpa', 'Illustrative adaptive antenna / CRPA (+20 dB)', 20], ['spot', 'Illustrative stronger received signal / spot beam (+10 dB)', 10]];
const slide132 = base(132, 'Counter-jamming', 'See the rule of 10 and distinguish reception protection from navigation coasting.',
  ['Enable one 10 dB protection: compare radius.', 'Enable 20 dB: compare radius and area.', 'Enable INS: does it restore GPS reception?'],
  `${PHYSICS_NOTES} The gains are hypothetical, additive for teaching only, not claims about P(Y), M-code, CRPA or spot-beam performance. Shielding represents signal geometry, not guaranteed protection. INS/EGI provides independent coasting and adds no RF tolerance. Availability and gains depend on equipment and service.`,
  [powerControl(), range('tolerance', 'Baseline J/S tolerance', 25, 60, 40, 1, ' dB'), ...PROTECTIONS.map(([id, label]) => check(id, label)), check('ins', 'INS / EGI coasting (no RF gain)')],
  (ctx, s, api) => {
    clear(ctx, api.width, api.height); heading(ctx, 'Illustrative protection — the rule of 10');
    const gain = PROTECTIONS.reduce((sum, [id, , value]) => sum + (s[id] ? value : 0), 0);
    const effect = protectionEffect(10 ** (s.power / 10), s.tolerance, gain);
    radiusPlane(ctx, effect.protectedRadius, effect.baseline);
    text(ctx, `Extra protection: ${gain} dB`, 435, 112, {size: 16, color: COLORS.green});
    text(ctx, `Baseline: ${format(effect.baseline, 2)} km`, 435, 152);
    text(ctx, `Protected: ${format(effect.protectedRadius, 3)} km`, 435, 183);
    text(ctx, `Radius ÷ ${format(effect.radiusFactor, 2)}`, 435, 214);
    text(ctx, `Area ÷ ${format(effect.areaFactor, 0)}`, 435, 245);
    wrap(ctx, '10 dB → radius ÷ 3.16; 20 dB → radius ÷ 10 and area ÷ 100.', 435, 283, 255);
    wrap(ctx, s.ins ? 'INS coasts through GPS loss; uncertainty still grows with time.' : 'Dashed orange: baseline. Solid gold: protected radius.', 435, 351, 255);
    return `Hypothetical ${gain} dB protection. These are not system performance claims. ${s.ins ? 'INS preserves a navigation estimate, not the GPS signal.' : 'Protection can reduce exposure but does not guarantee availability.'}`;
  });

const slide135 = base(135, 'Jamming impacts', 'Follow degraded tracking through integrity warnings, fix loss and downstream consequences.',
  ['Play the approach and watch weak satellites disappear first.', 'Pause at the integrity alert.', 'Compare timing holdover with position availability after loss of fix.'],
  'Synthetic C/N₀ values in dB-Hz, a 28 dB-Hz tracking threshold and illustrative DOP/integrity transitions; no receiver specification. DOP here is a geometry-degradation proxy, not calculated from a real constellation. An integrity warning is not a universal jamming detector. ADS-B and timing states are generic, not certified equipment behaviour. Approach is a dimensionless scenario ramp, not a real distance-to-effect prediction.',
  [range('approach', 'Approach: far → near (illustrative interference)', 0, 100, 0, 1, '%'), ...playControls('approach')],
  (ctx, s, api) => {
    advance(s, api, 'approach', 8, 100); clear(ctx, api.width, api.height);
    heading(ctx, 'Tracking → integrity → loss of fix', 'Synthetic ramp • red bars: tracked satellites • pink: tracking lost');
    const m = interferenceState(s.approach), bx = 35, by = 196;
    line(ctx, bx, by - 28 * 2.3, 341, by - 28 * 2.3, {color: COLORS.gold, dash: [4, 4]});
    text(ctx, '28 dB-Hz tracking threshold (dashed)', 35, 234, {size: 11, color: COLORS.gold});
    m.cn0.forEach((v, i) => {
      rect(ctx, bx + i * 39, by - v * 2.3, 24, v * 2.3, {fill: v >= 28 ? COLORS.red : COLORS.pink});
      text(ctx, `S${i + 1}`, bx + i * 39 + 12, by + 17, {align: 'center', size: 11});
      text(ctx, format(v, 0), bx + i * 39 + 12, by - v * 2.3 - 6, {align: 'center', size: 11});
    });
    const graph = chart(ctx, {x: 45, y: 255, w: 287, h: 100, xMin: 0, xMax: 100, yMin: 0, yMax: 6, xLabel: 'Approach / synthetic time ramp', yLabel: 'DOP proxy', xTicks: 4, yTicks: 3});
    const samples = Array.from({length: Math.floor(s.approach) + 1}, (_, i) => [i, interferenceState(i).dop]).filter(([, dop]) => dop !== null);
    polyline(ctx, samples.map(([x, y]) => [graph.px(x), graph.py(y)]), {color: COLORS.blue, width: 2});
    line(ctx, graph.px(s.approach), 255, graph.px(s.approach), 355, {color: COLORS.gold});
    text(ctx, `${m.tracked}/8 tracked • DOP ${m.dop === null ? 'unavailable' : format(m.dop)}`, 380, 95, {size: 15});
    const rows = [['Navigation', m.navigation], ['Time synchronisation', m.timing], ['ADS-B position quality', m.adsb]];
    rows.forEach(([label, value], i) => { const y = 135 + i * 76; text(ctx, label, 380, y, {size: 13, color: COLORS.muted}); wrap(ctx, value, 380, y + 25, 310, m.alert ? COLORS.gold : COLORS.green); });
    text(ctx, m.alert ? 'Generic integrity warning active' : 'No modelled integrity warning', 380, 380, {size: 12, color: m.alert ? COLORS.gold : COLORS.green});
    return `${m.navigation}. Satellite loss worsens geometry; fewer than four tracked satellites prevents this model's GPS fix. Integrity alert is illustrative, not a diagnosis of interference.`;
  }, {animate: true});

const slide136 = base(136, 'Jamming in the cockpit', 'Understand why an INS-only estimate becomes less trustworthy as time since GPS loss increases.',
  ['Compare illustrative INS drift grades after one hour.', 'Play from GPS loss until the uncertainty exceeds 0.3 NM.', 'Does a moving navigation symbol imply a GPS fix?'],
  'Synthetic straight flight after GPS loss. Grade values are examples (0.1–2 NM/h), not manufacturer ratings. Linear drift and the circle are illustrative, not probabilistic containment. Generic annunciations are not certified cockpit logic; 0.3 NM is an example requirement. Actual INS errors and RNP capability depend on system, alignment, aiding and flight conditions.',
  [select('grade', 'Illustrative INS drift', [['0.1', 'Low drift: 0.1 NM/h'], ['0.5', 'Medium drift: 0.5 NM/h'], ['2', 'High drift: 2 NM/h']], '0.5'), range('hours', 'Time since GPS loss', 0, 2, 0, 0.02, ' h'), ...playControls('hours')],
  (ctx, s, api) => {
    advance(s, api, 'hours', 0.04, 2); clear(ctx, api.width, api.height);
    heading(ctx, 'INS-only navigation after GPS loss', 'Green: true track • Blue: INS estimate • circle: illustrative uncertainty');
    const m = insCoast(s.hours, Number(s.grade)), x = 90 + s.hours * 230, truthY = 200, estimateY = truthY + m.driftNm * 24;
    line(ctx, 90, truthY, 550, truthY, {color: COLORS.green, dash: [5, 5]});
    line(ctx, 90, truthY, x, estimateY, {color: COLORS.blue, width: 2});
    circle(ctx, x, estimateY, m.uncertaintyNm * 24, {stroke: COLORS.gold, dash: [4, 4]});
    circle(ctx, x, truthY, 7, {fill: COLORS.green}); circle(ctx, x, estimateY, 5, {fill: COLORS.blue});
    text(ctx, 'GPS LOSS — generic annunciation', 25, 90, {color: COLORS.gold, size: 15});
    text(ctx, m.unableRnp ? 'UNABLE RNP — generic example' : 'INS coasting within example requirement', 25, 118, {color: m.unableRnp ? COLORS.orange : COLORS.green, size: 14});
    text(ctx, `Estimate/truth separation: ${format(m.driftNm, 2)} NM`, 25, 355, {size: 15});
    text(ctx, `Uncertainty: ${format(m.uncertaintyNm, 2)} NM • example requirement: 0.3 NM`, 25, 384, {size: 13});
    return 'INS preserves continuity, not indefinite accuracy. Independent cross-checks and approved procedures remain important; this diagram is not flight guidance.';
  }, {animate: true});

export const widgets = [slide122, slide124, slide125, slide126, slide127, slide128, slide132, slide135, slide136];


