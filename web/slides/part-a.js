// Interactive companions for the introductory slides.
import {C, COLORS, clear, text, line, circle, rect, arrow, polyline, chart, skyPlot, walkerPositions, lookAngles, GPS_WALKER, format} from "./kit.js";

const BEACONS = [[125, 115], [575, 110], [125, 345], [575, 345]];
const TARGETS = [[345, 210], [275, 260], [425, 190], [355, 290]];
export function guessError(guess, target) { return Math.hypot(guess[0] - target[0], guess[1] - target[1]); }
export function beaconRanges(target) { return BEACONS.map((p) => guessError(p, target)); }

const TOPICS = [
  {label: "Positioning", covered: true, pointer: "slides 8–9"},
  {label: "GPS signal", covered: true, pointer: "slides 11–15"},
  {label: "Receiver startup", covered: true, pointer: "slides 16–25"},
  {label: "Complicated maths", covered: false},
  {label: "PBN / RNAV in cloud", covered: false},
  {label: "Other GNSS", covered: false, pointer: "later material, slide 73"},
  {label: "GPS errors", covered: false, pointer: "later material, slides 26–28"},
  {label: "Augmentation", covered: false, pointer: "later material, slides 85–87"},
  {label: "Modernisation", covered: false, pointer: "later material, slide 97"},
  {label: "Survey / carrier tracking", covered: false},
  {label: "NAVWAR", covered: false, pointer: "lesson 2 / later material, slides 122–149"},
];
export function classifyTopic(index, covered) {
  const topic = TOPICS[index];
  if (!topic) return null;
  return {correct: topic.covered === covered, covered: topic.covered, pointer: topic.pointer || null};
}
const AUDIT = [
  ["Navigation", 0.1], ["Emergency services", 0.25], ["Precision agriculture", 0.5],
  ["Logistics", 1], ["Telecom timing", 4], ["Finance timestamps", 8], ["Power-grid sync", 24],
];
export function outageImpacts(hours, outage = true) {
  return AUDIT.map(([name, holdover]) => ({name, holdover, degraded: outage && hours >= holdover}));
}
const MILESTONES = [
  [1973, 0, "Programme begins"], [1978, 1, "First Block I test satellite"],
  [1983, 6, "Civil use announced after KAL 007"], [1993, 24, "Initial operational capability"],
  [1995, 24, "Full operational capability"], [2000, 28, "Selective Availability switched off"],
  [2005, 29, "First L2C satellite launched"], [2010, 31, "First GPS IIF satellite with L5 launched"],
  [2018, 31, "First GPS III satellite launched"],
];
export function timelineSnapshot(year) {
  return MILESTONES.reduce((result, milestone) => milestone[0] <= year ? milestone : result, MILESTONES[0]);
}

// Three additional idealised satellites sit in alternate planes, offset from the 24-slot Walker pattern.
export function constellationPositions(hours) {
  const base = walkerPositions(GPS_WALKER, hours);
  const extras = walkerPositions({...GPS_WALKER, perPlane: 1, raanOffsetDeg: 10}, hours);
  return base.concat([extras[0], extras[2], extras[4]]);
}
export function skyAt(latitude, hours, mask = 10) {
  return constellationPositions(hours).map((position, index) => ({index, ...lookAngles(latitude, 0, position)}))
    .map((sat) => ({...sat, visible: sat.elevation >= mask}));
}
export function visibilitySeries(latitude, mask = 10, stepHours = 0.25) {
  const result = [];
  for (let h = 0; h <= 24 + 1e-9; h += stepHours) result.push({hour: h, count: skyAt(latitude, h, mask).filter((s) => s.visible).length});
  return result;
}
export function passDuration(latitude, hours, mask, index, step = 1 / 60) {
  const visible = (h) => skyAt(latitude, h, mask)[index]?.visible;
  if (!visible(hours)) return null;
  let before = hours, after = hours;
  while (hours - before < 24 && visible(before - step)) before -= step;
  while (after - hours < 24 && visible(after + step)) after += step;
  return after - before + step;
}
export function propagationTimeMs(distanceKm) { return distanceKm * 1000 / C * 1000; }

const slide1 = {
  slide: 1, title: "How GPS knows where you are",
  objective: "Use distances from known beacons to locate an unknown position.",
  prompts: ["Click the map to guess the hidden position.", "Reveal one range at a time: where could the receiver be?", "Try a new position and improve your guess."],
  notes: "A flat, ideal map with exact ranges and a 10 km grid. Real GPS uses satellite pseudoranges, three dimensions and a receiver clock correction.",
  canvas: {width: 720, height: 440},
  controls: [
    {id: "reveal", type: "button", label: "Reveal next range", action: (s) => { if (s.guess) s.revealed = Math.min(4, s.revealed + 1); }},
    {id: "new", type: "button", label: "New position", action: (s) => { s.targetIndex = (s.targetIndex + 1) % TARGETS.length; s.guess = null; s.revealed = 0; }},
  ],
  init(s) { s.targetIndex = 0; s.guess = null; s.revealed = 0; },
  onPointer(p, s) { if (p.type === "down" && p.x >= 40 && p.x <= 680 && p.y >= 55 && p.y <= 385 && s.revealed === 0) { s.guess = [p.x, p.y]; return true; } return false; },
  draw(ctx, s, api) {
    clear(ctx, api.width, api.height);
    rect(ctx, 40, 55, 640, 330, {fill: COLORS.panel, stroke: COLORS.grid});
    for (let x = 40; x <= 680; x += 64) line(ctx, x, 55, x, 385, {color: COLORS.faint});
    for (let y = 55; y <= 385; y += 64) line(ctx, 40, y, 680, y, {color: COLORS.faint});
    const target = TARGETS[s.targetIndex], ranges = beaconRanges(target);
    ctx.save(); ctx.beginPath(); ctx.rect(40, 55, 640, 330); ctx.clip();
    BEACONS.forEach(([x, y], i) => { if (i < s.revealed) circle(ctx, x, y, ranges[i], {stroke: COLORS.blue, width: 2}); });
    ctx.restore();
    BEACONS.forEach(([x, y], i) => { circle(ctx, x, y, 7, {fill: COLORS.red}); text(ctx, `Beacon ${i + 1}`, x + 10, y - 10, {color: COLORS.text, size: 12}); });
    if (s.guess) { circle(ctx, ...s.guess, 6, {fill: COLORS.orange}); text(ctx, "Your guess", s.guess[0] > 600 ? s.guess[0] - 9 : s.guess[0] + 9, s.guess[1] - 10, {align: s.guess[0] > 600 ? "right" : "left", color: COLORS.orange, size: 12}); }
    if (s.revealed >= 3) { circle(ctx, ...target, 7, {fill: COLORS.green}); text(ctx, "Position", target[0] + 10, target[1] + 18, {color: COLORS.green, size: 12}); }
    text(ctx, "Click a guess, then reveal ranges", 40, 30, {size: 16, weight: "600"});
    text(ctx, "Grid: 10 km per square  •  orange: guess  •  blue: ranges  •  green: position", 40, 416, {size: 12, color: COLORS.muted});
    if (!s.guess) return "Click anywhere on the map to place your guess.";
    if (s.revealed < 3) return `${s.revealed} of 4 ranges revealed. Each circle contains every point at that distance from its beacon.`;
    return {text: `Guess error: ${format(guessError(s.guess, target) / 64 * 10, 1)} km. The ranges intersect at the position.`, tone: "ok"};
  },
};

const slide2 = {
  slide: 2, title: "What this lesson covers",
  objective: "Sort the introductory lesson topics from topics outside its stated scope.",
  prompts: ["Select a topic chip, then choose a category.", "Find a topic that is outside this lesson but appears later in the deck."],
  notes: "The slide explicitly places errors, other GNSS, augmentation, modernisation and NAVWAR outside this introductory lesson; later slide numbers are pointers, not claims that they are in scope today.",
  canvas: {width: 720, height: 420},
  controls: [
    {id: "topic", type: "select", label: "Selected topic", options: TOPICS.map((t, i) => [String(i), t.label]), value: "0", onChange: (s) => { s.feedback = ""; }},
    {id: "covered", type: "button", label: "Covered today", action: (s) => sortTopic(s, true)},
    {id: "outside", type: "button", label: "Out of scope", action: (s) => sortTopic(s, false)},
    {id: "reset", type: "button", label: "Reset sorter", action: (s) => { s.answers = {}; s.feedback = ""; }},
  ],
  init(s) { s.answers = {}; s.feedback = ""; },
  onPointer(p, s, api) {
    if (p.type !== "down") return false;
    const col = p.x >= 370 && p.x <= 690 ? 1 : p.x >= 30 && p.x <= 350 ? 0 : -1;
    const row = Math.floor((p.y - 65) / 48), index = row * 2 + col;
    if (col >= 0 && row >= 0 && row < 6 && index < TOPICS.length && (p.y - 65) % 48 < 39) { api.set("topic", String(index)); s.feedback = ""; return true; }
    return false;
  },
  draw(ctx, s, api) {
    clear(ctx, api.width, api.height);
    text(ctx, "Select a chip, then sort it using the buttons", 30, 30, {size: 16, weight: "600"});
    TOPICS.forEach((topic, i) => {
      const x = 30 + (i % 2) * 340, y = 65 + Math.floor(i / 2) * 48;
      const answer = s.answers[i], selected = Number(s.topic) === i;
      rect(ctx, x, y, 320, 39, {fill: COLORS.panel, stroke: selected ? COLORS.orange : COLORS.faint, width: selected ? 2 : 1});
      text(ctx, topic.label, x + 10, y + 24, {size: 13});
      if (answer !== undefined) text(ctx, answer ? "TODAY ✓" : "OUT ✓", x + 310, y + 24, {size: 12, align: "right", color: COLORS.green});
    });
    const topic = TOPICS[Number(s.topic)];
    text(ctx, `${Object.keys(s.answers).length} / ${TOPICS.length} sorted correctly`, 30, 383, {size: 13, color: COLORS.muted});
    return s.feedback || `Selected: ${topic.label}. Choose “Covered today” or “Out of scope”.`;
  },
};
function sortTopic(s, covered) {
  const i = Number(s.topic), topic = TOPICS[i], result = classifyTopic(i, covered);
  if (!result) return;
  if (result.correct) s.answers[i] = covered;
  s.feedback = `${topic.label}: ${result.correct ? "Correct" : "Not quite"} — ${result.covered ? "covered today" : "out of scope"}${result.pointer ? ` (${result.pointer})` : ""}.`;
}

const slide3 = {
  slide: 3, title: "Why care?",
  objective: "Explore how dependencies may degrade at different times during a GNSS outage.",
  prompts: ["Switch on the outage and move the duration slider.", "Compare immediate positioning losses with timing holdover.", "What alternatives might reduce these impacts?"],
  notes: "Illustrative thresholds, not predictions or standards: applications, backup clocks, redundancy and operational procedures vary greatly. Degraded does not mean total failure.",
  canvas: {width: 720, height: 410},
  controls: [
    {id: "outage", type: "checkbox", label: "GNSS outage", value: false},
    {id: "hours", type: "range", label: "Outage duration", min: 0, max: 48, step: 0.25, value: 1, format: (v) => `${format(v, 2)} h`},
  ],
  draw(ctx, s, api) {
    clear(ctx, api.width, api.height);
    text(ctx, s.outage ? `Outage: ${format(s.hours, 2)} hours` : "GNSS available", 30, 32, {size: 16, weight: "600"});
    const impacts = outageImpacts(s.hours, s.outage);
    impacts.forEach((item, i) => {
      const y = 65 + i * 44;
      rect(ctx, 30, y, 660, 34, {fill: COLORS.panel});
      circle(ctx, 48, y + 17, 6, {fill: item.degraded ? COLORS.orange : COLORS.green});
      text(ctx, item.name, 65, y + 22, {size: 14});
      text(ctx, `Illustrative threshold: ${format(item.holdover, 2)} h`, 375, y + 22, {size: 12, color: COLORS.muted});
      text(ctx, item.degraded ? "Degraded" : "Available*", 675, y + 22, {size: 12, align: "right", color: item.degraded ? COLORS.orange : COLORS.green});
    });
    text(ctx, "*May rely on holdover or alternative sources during an outage.", 30, 396, {size: 12, color: COLORS.muted});
    return s.outage ? `${impacts.filter((i) => i.degraded).length} of ${impacts.length} illustrative functions have reached their degradation threshold.` : "Turn on the outage to explore illustrative dependencies.";
  },
};

const slide4 = {
  slide: 4, title: "GPS through the years",
  objective: "Relate the constellation's growth to major programme and service milestones.",
  prompts: ["Move the slider from 1973 to 1995. What changed?", "Find when Selective Availability was switched off.", "Compare L2C, L5 and GPS III milestones."],
  notes: "Satellite counts are rough illustrative in-orbit snapshots, including early experimental spacecraft, not a launch log or an authoritative operational inventory. The 1993 milestone is initial, not full, operational capability.",
  canvas: {width: 720, height: 420},
  controls: [{id: "year", type: "range", label: "Year", min: 1973, max: 2018, step: 1, value: 1978}],
  draw(ctx, s, api) {
    clear(ctx, api.width, api.height);
    const [year, count, event] = timelineSnapshot(s.year);
    text(ctx, `${s.year}: ${event}`, 30, 35, {size: 17, weight: "600"});
    text(ctx, `Most recent milestone: ${year}   •   Approx. ${count} satellites in orbit`, 30, 62, {size: 13, color: COLORS.muted});
    const graph = chart(ctx, {x: 90, y: 105, w: 575, h: 220, xMin: 1973, xMax: 2018, yMin: 0, yMax: 36, xTicks: 3, yTicks: 3, xLabel: "Year", yLabel: "Illustrative count", xFormat: (v) => String(Math.round(v))});
    polyline(ctx, MILESTONES.map(([y, n]) => [graph.px(y), graph.py(n)]), {color: COLORS.blue, width: 2});
    MILESTONES.forEach(([y, n]) => circle(ctx, graph.px(y), graph.py(n), 4, {fill: y <= s.year ? COLORS.orange : COLORS.grid}));
    line(ctx, graph.px(s.year), 105, graph.px(s.year), 325, {color: COLORS.green, dash: [4, 4]});
    text(ctx, "Counts are approximate snapshots, not cumulative launches.", 90, 395, {size: 12, color: COLORS.muted});
    return `${year}: ${event}. Move the year slider to explore other milestones.`;
  },
};

const slide5 = {
  slide: 5, title: "Segments and services",
  objective: "Trace how the control, space and user segments support positioning, navigation and timing.",
  prompts: ["Follow a packet from monitor station to satellite and user.", "Toggle each service: which segment uses it?", "Why must the control segment update the satellites?"],
  notes: "Schematic links and packet motion are not to scale. The control segment monitors satellites, computes updates at master control and sends them via ground antennas. Users receive broadcast signals and compute PNT locally.",
  canvas: {width: 720, height: 420}, animate: true,
  controls: [
    {id: "position", type: "checkbox", label: "Positioning", value: true},
    {id: "navigation", type: "checkbox", label: "Navigation", value: true},
    {id: "timing", type: "checkbox", label: "Timing", value: true},
  ],
  draw(ctx, s, api) {
    clear(ctx, api.width, api.height);
    text(ctx, "CONTROL SEGMENT", 30, 42, {size: 14, color: COLORS.muted, weight: "600"});
    text(ctx, "SPACE SEGMENT", 305, 42, {size: 14, color: COLORS.muted, weight: "600"});
    text(ctx, "USER SEGMENT", 530, 42, {size: 14, color: COLORS.muted, weight: "600"});
    const boxes = [[30, 85, 200, 50, "Monitor stations"], [30, 180, 200, 50, "Master control"], [30, 275, 200, 50, "Ground antennas"], [305, 180, 150, 50, "Satellites"], [530, 180, 160, 50, "Receiver"]];
    boxes.forEach(([x, y, w, h, label]) => { rect(ctx, x, y, w, h, {fill: COLORS.panel, stroke: COLORS.grid}); text(ctx, label, x + w / 2, y + 30, {align: "center", size: 14}); });
    const links = [[130, 135, 130, 180], [130, 230, 130, 275], [230, 300, 305, 205], [455, 205, 530, 205]];
    links.forEach(([x1, y1, x2, y2], i) => {
      arrow(ctx, x1, y1, x2, y2, {color: COLORS.blue});
      const p = (api.t * 0.45 - i * 0.2 + 10) % 1;
      circle(ctx, x1 + (x2 - x1) * p, y1 + (y2 - y1) * p, 4, {fill: COLORS.orange});
    });
    text(ctx, "uplink", 260, 265, {size: 12, color: COLORS.muted});
    text(ctx, "broadcast", 492, 191, {size: 12, color: COLORS.muted, align: "center"});
    const services = [["Position", s.position], ["Navigation", s.navigation], ["Timing", s.timing]];
    services.forEach(([name, enabled], i) => {
      const x = 340 + i * 120;
      rect(ctx, x, 300, 110, 40, {fill: COLORS.panel, stroke: enabled ? COLORS.green : COLORS.faint});
      text(ctx, name, x + 55, 325, {align: "center", size: 13, color: enabled ? COLORS.green : COLORS.muted});
    });
    text(ctx, "Orange packets show the flow, not actual transmission timing.", 30, 390, {size: 12, color: COLORS.muted});
    const selected = services.filter(([, enabled]) => enabled).map(([name]) => name.toLowerCase());
    return selected.length ? `User receivers use GPS signals for ${selected.join(", ")}.` : "Select a service to highlight how users benefit from the signal.";
  },
};

const slide6 = {
  slide: 6, title: "The space segment",
  objective: "Explore how satellite visibility changes with latitude and time.",
  prompts: ["Change latitude and compare the sky plots.", "Move time through a day and count satellites above the mask.", "Raise the mask: how does the selected satellite's pass change?"],
  notes: "Idealised circular 27-satellite model: 6 × 4 at 55° inclination and 20,180 km, plus three illustrative extras; spherical Earth, longitude 0°. Roughly two orbits per sidereal day. Pass duration is sampled to about a minute; actual operational geometry and horizon obstructions differ. Four hours is an approximate typical pass, not guaranteed.",
  canvas: {width: 720, height: 440},
  controls: [
    {id: "latitude", type: "range", label: "Observer latitude", min: -90, max: 90, step: 5, value: 50, format: (v) => `${v}°`},
    {id: "hour", type: "range", label: "Time", min: 0, max: 24, step: 0.25, value: 6, format: (v) => `${format(v, 2)} h`},
    {id: "mask", type: "range", label: "Elevation mask", min: 0, max: 40, step: 5, value: 10, format: (v) => `${v}°`},
  ],
  draw(ctx, s, api) {
    clear(ctx, api.width, api.height);
    const sats = skyAt(s.latitude, s.hour, s.mask), visible = sats.filter((sat) => sat.visible);
    const selected = visible.reduce((best, sat) => !best || sat.elevation > best.elevation ? sat : best, null);
    text(ctx, "Sky above observer", 165, 35, {size: 15, align: "center", weight: "600"});
    const project = skyPlot(ctx, 165, 190, 120);
    circle(ctx, 165, 190, (90 - s.mask) / 90 * 120, {stroke: COLORS.gold, dash: [4, 4]});
    sats.filter((sat) => sat.elevation >= 0).forEach((sat) => {
      const [x, y] = project(sat.azimuth, sat.elevation);
      circle(ctx, x, y, sat.index === selected?.index ? 6 : 4, {fill: sat.index === selected?.index ? COLORS.orange : sat.visible ? COLORS.red : COLORS.pink});
    });
    text(ctx, "Gold: mask  •  red: in view", 165, 345, {size: 12, align: "center", color: COLORS.muted});
    text(ctx, "24-hour visibility", 510, 35, {size: 15, align: "center", weight: "600"});
    const graph = chart(ctx, {x: 375, y: 80, w: 300, h: 220, xMin: 0, xMax: 24, yMin: 0, yMax: 16, xTicks: 4, yTicks: 4, xLabel: "Hours", yLabel: "Satellites"});
    const series = visibilitySeries(s.latitude, s.mask);
    polyline(ctx, series.map(({hour, count}) => [graph.px(hour), graph.py(count)]), {color: COLORS.blue, width: 2});
    line(ctx, graph.px(s.hour), 80, graph.px(s.hour), 300, {color: COLORS.orange, dash: [4, 4]});
    const duration = selected ? passDuration(s.latitude, s.hour, s.mask, selected.index) : null;
    text(ctx, selected ? `Orange SV ${selected.index + 1}: ~${format(duration, 1)} h above mask` : "No satellite above the mask", 30, 400, {size: 13, color: COLORS.orange});
    return `${visible.length} satellites above ${s.mask}° at ${format(s.hour, 2)} h${selected ? `; selected SV ${selected.index + 1} pass is approximately ${format(duration, 1)} h` : ""}.`;
  },
};

const SIGNAL_SATS = [[110, 110], [275, 80], [445, 80], [610, 110]];
const SIGNAL_DISTANCES = [20500, 22100, 23700, 21000];
const STAGE_SECONDS = 2.4;
function setStep(s, step) { s.step = step; s.playing = false; s.elapsed = step * STAGE_SECONDS; }
const slide7 = {
  slide: 7, title: "Four steps to a position",
  objective: "Connect signal travel time to range and see why a fourth satellite helps determine a 3D fix.",
  prompts: ["Step through the four satellite signals.", "Play the slowed-down pulses and compare their arrival times.", "Why does solving receiver time as well as x, y and z require four measurements?"],
  notes: "The four steps accumulate satellite measurements, not separate GPS processing algorithms. The animation replays the signals sequentially for clarity, although the illustrative transmission timestamps have the same origin. Drawn geometry is not to scale. Actual pseudoranges include receiver clock bias, atmospheric and other errors; four suitably positioned satellites allow a 3D position and receiver clock offset to be estimated.",
  canvas: {width: 720, height: 440}, animate: true,
  controls: [
    ...[1, 2, 3, 4].map((n) => ({id: `step${n}`, type: "button", label: `Step ${n}`, action: (s) => setStep(s, n)})),
    {id: "play", type: "button", label: "Play from start", action: (s) => { s.elapsed = 0; s.step = 1; s.playing = true; }},
  ],
  init(s) { s.step = 1; s.playing = false; s.elapsed = STAGE_SECONDS; },
  draw(ctx, s, api) {
    if (s.playing) {
      s.elapsed = Math.min(4 * STAGE_SECONDS, s.elapsed + api.dt);
      s.step = Math.min(4, Math.floor(s.elapsed / STAGE_SECONDS) + 1);
      if (s.elapsed >= 4 * STAGE_SECONDS) s.playing = false;
    }
    clear(ctx, api.width, api.height);
    const currentArrival = STAGE_SECONDS * 0.8 * SIGNAL_DISTANCES[s.step - 1] / Math.max(...SIGNAL_DISTANCES);
    const latestArrived = !s.playing || s.elapsed - (s.step - 1) * STAGE_SECONDS >= currentArrival;
    text(ctx, `Step ${s.step}: ${s.step === 4 && latestArrived ? "fourth measurement completes the 3D fix" : "collect a satellite range"}`, 30, 32, {size: 16, weight: "600"});
    const receiver = [360, 270];
    SIGNAL_SATS.forEach(([x, y], i) => {
      const active = i < s.step, current = s.playing && i === s.step - 1;
      line(ctx, x, y, ...receiver, {color: active ? COLORS.blue : COLORS.faint, dash: [4, 5]});
      circle(ctx, x, y, 10, {fill: active ? COLORS.red : COLORS.faint});
      text(ctx, `SV ${i + 1}`, x, y - 18, {size: 13, align: "center"});
      if (current) {
        const progress = Math.min(1, (s.elapsed - i * STAGE_SECONDS) / (STAGE_SECONDS * 0.8 * SIGNAL_DISTANCES[i] / Math.max(...SIGNAL_DISTANCES)));
        circle(ctx, x + (receiver[0] - x) * progress, y + (receiver[1] - y) * progress, 6, {fill: COLORS.orange});
      }
      const arrived = active && (!current || (s.elapsed - i * STAGE_SECONDS) >= STAGE_SECONDS * 0.8 * SIGNAL_DISTANCES[i] / Math.max(...SIGNAL_DISTANCES));
      text(ctx, arrived ? `${format(propagationTimeMs(SIGNAL_DISTANCES[i]), 1)} ms` : active ? "in flight" : "waiting", x, y + 32, {size: 12, align: "center", color: arrived ? COLORS.blue : COLORS.muted});
    });
    rect(ctx, 320, 258, 80, 35, {fill: COLORS.panel, stroke: COLORS.green});
    text(ctx, "Receiver", 360, 281, {size: 13, align: "center", color: COLORS.green});
    const last = s.step - 1, elapsed = propagationTimeMs(SIGNAL_DISTANCES[last]);
    text(ctx, `SV ${s.step}: tₜ = 0 ms, tᵣ = ${format(elapsed, 1)} ms`, 30, 340, {size: 14});
    text(ctx, `Distance = Δt × c ≈ ${format(SIGNAL_DISTANCES[last], 0)} km`, 30, 370, {size: 14, color: COLORS.blue});
    text(ctx, "Pulse motion is slowed and schematic; clock error adds a common range bias.", 30, 415, {size: 12, color: COLORS.muted});
    return s.step === 4 && latestArrived ? "Four suitably placed satellites provide measurements for x, y, z and receiver clock offset." : `${s.step - (latestArrived ? 0 : 1)} of 4 signals received: each measurement helps constrain the unknown position and clock offset.`;
  },
};

export const widgets = [slide1, slide2, slide3, slide4, slide5, slide6, slide7];
