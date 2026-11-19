import {BEACONS, RANGE_TRUTH, clockNanosecondsToMetres, clockMetresToNanoseconds, rangingExercise, solveRanging, codeAlignment, correlationSearch, orbitPoint, trackingStep} from "./experiments.js";

const byId = (id) => document.getElementById(id);
const value = (id) => Number(byId(id).value);
let rangeDelays = null;

function currentRanging() {
  const delays = byId("range-errors").checked ? rangeDelays : [0, 0, 0];
  return rangingExercise(value("range-x"), value("range-y"), clockNanosecondsToMetres(value("range-clock")), delays, byId("range-correct").checked);
}

function generateRangeDelays() {
  rangeDelays = BEACONS.map(() => Math.round((2 + 3 * Math.random()) * 100) / 100);
}

function drawRanging() {
  const x = value("range-x"), y = value("range-y"), clockNs = value("range-clock");
  const clock = clockNanosecondsToMetres(clockNs);
  byId("range-x-value").textContent = `${x} m`;
  byId("range-y-value").textContent = `${y} m`;
  byId("range-clock-value").textContent = `${clockNs.toFixed(1)} ns (${clock.toFixed(2)} m)`;
  const result = currentRanging();
  byId("range-delay-detail").textContent = byId("range-errors").checked
    ? `Added delays: ${rangeDelays.map((delay, index) => `Beacon ${index + 1}: ${delay.toFixed(2)} m`).join("; ")}. ${byId("range-correct").checked ? "The known simulated delays are subtracted before solving." : "These delays remain in the measured ranges."}`
    : "No additional atmospheric delays are applied.";
  byId("range-result").textContent = `Range residuals: ${result.residuals.map((residual) => `${residual.toFixed(1)} m`).join(", ")}. RMS mismatch: ${result.rms.toFixed(1)} m. ${result.rms < 0.5 ? "The ranges fit your position and clock; a good fit does not prove that the position is correct." : "Adjust position and clock to reduce all three residuals."}`;

  const canvas = byId("ranging-canvas"), ctx = canvas.getContext("2d");
  const scale = 3.4, left = 120, bottom = 380;
  const point = (px, py) => [left + px * scale, bottom - py * scale];
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0b1831"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#30415c"; ctx.strokeRect(left, bottom - 100 * scale, 100 * scale, 100 * scale);
  const colors = ["#8aacff", "#ffcb77", "#f38fb1"];
  BEACONS.forEach((beacon, index) => {
    const [bx, by] = point(beacon.x, beacon.y);
    ctx.strokeStyle = colors[index]; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(bx, by, Math.max(0, result.measurements[index] - clock) * scale, 0, 2 * Math.PI); ctx.stroke();
    ctx.fillStyle = colors[index]; ctx.beginPath(); ctx.arc(bx, by, 6, 0, 2 * Math.PI); ctx.fill();
    ctx.font = "14px Segoe UI"; ctx.fillText(`Beacon ${index + 1}`, bx + 8, by - 8);
  });
  const [rx, ry] = point(x, y);
  ctx.fillStyle = "#5de1b6"; ctx.beginPath(); ctx.arc(rx, ry, 7, 0, 2 * Math.PI); ctx.fill();
  ctx.fillText("Your receiver", rx + 10, ry + 18);
}

for (const id of ["range-x", "range-y", "range-clock"]) byId(id).addEventListener("input", drawRanging);
byId("range-errors").addEventListener("change", () => {
  const enabled = byId("range-errors").checked;
  if (enabled && !rangeDelays) generateRangeDelays();
  byId("range-correct").disabled = !enabled;
  byId("range-regenerate").disabled = !enabled;
  if (!enabled) byId("range-correct").checked = false;
  byId("range-answer").textContent = "";
  drawRanging();
});
byId("range-correct").addEventListener("change", () => {
  byId("range-answer").textContent = "";
  drawRanging();
});
byId("range-regenerate").addEventListener("click", () => {
  generateRangeDelays();
  byId("range-answer").textContent = "";
  drawRanging();
});
byId("range-reveal").addEventListener("click", () => {
  try {
    const estimate = solveRanging(currentRanging().measurements);
    const controls = [["range-x", estimate.x], ["range-y", estimate.y], ["range-clock", clockMetresToNanoseconds(estimate.clock)]];
    for (const [id, estimateValue] of controls) {
      const input = byId(id);
      if (estimateValue < Number(input.min) || estimateValue > Number(input.max)) {
        throw new Error("The solution is outside the exercise controls.");
      }
    }
    for (const [id, estimateValue] of controls) byId(id).value = (Math.round(estimateValue * 10) / 10).toFixed(1);
    drawRanging();
    const distance = Math.hypot(estimate.x - RANGE_TRUTH.x, estimate.y - RANGE_TRUTH.y);
    const correction = byId("range-errors").checked
      ? byId("range-correct").checked
        ? "Here the exact simulated delays were subtracted from the observations before solving, so the position returns to the simulated truth."
        : "The per-beacon delays remain in the ranges. Three ranges solve the common clock bias and two coordinates, but cannot independently identify each atmospheric delay; a close fit can still be wrong. Enable the known-delay correction and reveal again to see the effect."
      : "No additional atmospheric delays were applied.";
    byId("range-answer").textContent = `Fit: east ${estimate.x.toFixed(2)} m, north ${estimate.y.toFixed(2)} m, clock bias ${clockMetresToNanoseconds(estimate.clock).toFixed(2)} ns (${estimate.clock.toFixed(2)} m). Simulated truth: east ${RANGE_TRUTH.x} m, north ${RANGE_TRUTH.y} m, clock bias ${clockMetresToNanoseconds(RANGE_TRUTH.clock).toFixed(2)} ns (${RANGE_TRUTH.clock} m); horizontal position error ${distance.toFixed(2)} m. Each observation is geometric distance + common receiver clock bias expressed as a distance + that beacon's delay. Clock bias in nanoseconds is multiplied by 0.299792458 m/ns (the speed of light) to obtain the equivalent range error. The solver iteratively adjusts the two coordinates and the common clock bias until predicted ranges fit. The sliders are rounded to 0.1, while the fit above is shown to two decimal places. ${correction} Real receivers estimate or mitigate delays using methods such as dual-frequency ionosphere corrections, atmospheric models and differential corrections; these are not perfectly known.`;
  } catch (error) {
    byId("range-answer").textContent = `Could not solve the ranges: ${error.message}`;
  }
});
byId("range-reset").addEventListener("click", () => {
  byId("range-x").value = 20;
  byId("range-y").value = 20;
  byId("range-clock").value = 0;
  byId("range-answer").textContent = "";
  drawRanging();
});

function drawCorrelation() {
  const delay = value("signal-delay"), noise = value("signal-noise"), phase = value("signal-phase");
  const method = byId("search-method").value;
  const doppler = value("signal-doppler"), localDoppler = value("local-doppler");
  const result = correlationSearch(delay, noise, method === "serial" ? "serial" : "fft", value("signal-prn"), doppler, localDoppler);
  byId("signal-delay-value").textContent = `${delay} chips`;
  byId("signal-noise-value").textContent = `${noise.toFixed(1)}×`;
  byId("signal-phase-value").textContent = `${phase} chips`;
  byId("signal-doppler-value").textContent = `${doppler} Hz`;
  byId("local-doppler-value").textContent = `${localDoppler} Hz`;
  const current = result.scores[phase];
  const alignment = codeAlignment(delay, phase, value("signal-prn"));
  const offset = alignment.offset === 0 ? "aligned with the simulated delay" : `${alignment.offset > 0 ? "+" : ""}${alignment.offset} ${Math.abs(alignment.offset) === 1 ? "chip" : "chips"} from the simulated delay (local minus incoming, wrapped)`;
  byId("signal-alignment").textContent = `Local phase ${phase} is ${offset}. First 32 clean chips: ${alignment.matches} match, ${alignment.chips.length - alignment.matches} differ. These code phases repeat every 1,023 chips.`;
  byId("signal-result").textContent = method === "manual"
    ? `Selected local phase ${phase}: correlation magnitude ${current.toFixed(3)}. Move the local phase and look for a strong peak; match Doppler first. The blue simulated-delay marker is provided for teaching, not measured by the receiver.`
    : `Selected local phase ${phase}: correlation magnitude ${current.toFixed(3)}. ${method === "serial" ? "Serial search checks phases one by one" : "FFT search correlates all phases together"} at ${localDoppler} Hz: strongest candidate ${result.best}, correlation ${result.scores[result.best].toFixed(3)}. ${result.best === delay ? "It matches the known simulated delay." : "It does not match the known simulated delay."} The local-phase slider has not moved.`;

  const canvas = byId("correlation-canvas"), ctx = canvas.getContext("2d");
  const left = 35, top = 20, width = 585, height = 225;
  const max = Math.max(1, ...result.scores.map(Math.abs));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0b1831"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const zero = top + height;
  ctx.strokeStyle = "#6d7f9b"; ctx.beginPath(); ctx.moveTo(left, zero); ctx.lineTo(left + width, zero); ctx.stroke();
  const barWidth = width / result.scores.length;
  result.scores.forEach((score, index) => {
    const barHeight = score / max * (height - 5);
    ctx.fillStyle = "#657da5";
    ctx.fillRect(left + index * barWidth, zero - barHeight, Math.max(0.5, barWidth), barHeight);
  });
  const marker = (index, color, lineWidth, dash) => {
    const x = left + (index + 0.5) * barWidth;
    ctx.strokeStyle = color; ctx.lineWidth = lineWidth; ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, zero); ctx.stroke();
    ctx.setLineDash([]);
  };
  marker(delay, "#8aacff", 5, [3, 5]);
  if (method !== "manual") marker(result.best, "#ffcb77", 3, [8, 3]);
  marker(phase, "#5de1b6", 1.5, []);
  ctx.fillStyle = "#c8d6ea"; ctx.font = "13px Segoe UI";
  ctx.fillText(max.toFixed(1), 2, top + 5); ctx.fillText("0", 18, zero + 4);
  ctx.fillText("0", left, 270); ctx.fillText("Code phase (chips)", 260, 270); ctx.fillText("1022", 588, 270);

  const zoomCanvas = byId("correlation-zoom"), zoom = zoomCanvas.getContext("2d");
  zoom.clearRect(0, 0, zoomCanvas.width, zoomCanvas.height);
  zoom.fillStyle = "#0b1831"; zoom.fillRect(0, 0, zoomCanvas.width, zoomCanvas.height);
  const zoomLeft = 36, zoomWidth = 570, zoomTop = 18, zoomBottom = 130, columnWidth = zoomWidth / 11;
  zoom.strokeStyle = "#6d7f9b"; zoom.beginPath(); zoom.moveTo(zoomLeft, zoomBottom); zoom.lineTo(zoomLeft + zoomWidth, zoomBottom); zoom.stroke();
  for (let offset = -5; offset <= 5; offset++) {
    const index = (phase + offset + result.scores.length) % result.scores.length;
    const x = zoomLeft + (offset + 5 + 0.5) * columnWidth;
    const barHeight = result.scores[index] / max * (zoomBottom - zoomTop);
    zoom.fillStyle = offset === 0 ? "#5de1b6" : "#657da5";
    zoom.fillRect(x - 10, zoomBottom - barHeight, 20, barHeight);
    if (offset === 0) { zoom.strokeStyle = "#5de1b6"; zoom.strokeRect(x - 13, zoomTop, 26, zoomBottom - zoomTop); }
    if (index === delay) { zoom.fillStyle = "#8aacff"; zoom.fillRect(x - 10, zoomTop - 7, 9, 5); }
    if (method !== "manual" && index === result.best) { zoom.fillStyle = "#ffcb77"; zoom.fillRect(x + 1, zoomTop - 7, 9, 5); }
    zoom.fillStyle = "#c8d6ea"; zoom.font = "12px Segoe UI"; zoom.textAlign = "center"; zoom.fillText(String(index), x, 150);
  }
  zoom.textAlign = "left"; zoom.fillText(max.toFixed(1), 2, zoomTop + 4); zoom.fillText("0", 18, zoomBottom + 4);

  const alignmentCanvas = byId("alignment-canvas"), alignmentCtx = alignmentCanvas.getContext("2d");
  alignmentCtx.clearRect(0, 0, alignmentCanvas.width, alignmentCanvas.height);
  alignmentCtx.fillStyle = "#0b1831"; alignmentCtx.fillRect(0, 0, alignmentCanvas.width, alignmentCanvas.height);
  const chipLeft = 120, chipWidth = 490 / alignment.chips.length;
  for (const [key, label, y, color] of [["incoming", "Incoming", 38, "#8aacff"], ["local", "Local", 99, "#5de1b6"]]) {
    alignmentCtx.fillStyle = color; alignmentCtx.font = "14px Segoe UI"; alignmentCtx.fillText(label, 14, y + 5);
    alignmentCtx.strokeStyle = color; alignmentCtx.lineWidth = 2; alignmentCtx.beginPath();
    alignment.chips.forEach((chip, index) => {
      const x = chipLeft + index * chipWidth, level = y - chip[key] * 13;
      if (index === 0) alignmentCtx.moveTo(x, level); else alignmentCtx.lineTo(x, level);
      alignmentCtx.lineTo(x + chipWidth, level);
    });
    alignmentCtx.stroke();
  }
  alignmentCtx.fillStyle = "#f38fb1";
  alignment.chips.forEach((chip, index) => {
    if (chip.incoming !== chip.local) alignmentCtx.fillRect(chipLeft + index * chipWidth, 67, chipWidth - 1, 5);
  });
  alignmentCtx.fillStyle = "#c8d6ea"; alignmentCtx.font = "12px Segoe UI";
  alignmentCtx.fillText("First 32 received chip positions", 230, 136);
}

for (const id of ["signal-prn", "signal-delay", "signal-noise", "signal-doppler", "local-doppler", "signal-phase", "search-method"]) {
  byId(id).addEventListener("input", () => {
    if (id === "signal-phase") {
      byId("signal-phase-entry").value = byId(id).value;
      byId("signal-phase-error").textContent = "";
    }
    drawCorrelation();
  });
}
byId("signal-phase-entry").addEventListener("input", () => {
  const input = byId("signal-phase-entry");
  if (!input.checkValidity()) {
    byId("signal-phase-error").textContent = "Enter a whole number from 0 to 1022 chips.";
    return;
  }
  byId("signal-phase-error").textContent = "";
  byId("signal-phase").value = input.value;
  drawCorrelation();
});

let trackingState = {truth: 0, local: 0, error: 0, locked: true, early: 0, late: 0};
let trackingHistory = [{truth: 0, local: 0}];

function drawTracking() {
  const drift = value("tracking-drift");
  byId("tracking-drift-value").textContent = `${drift.toFixed(2)} chips/step`;
  byId("tracking-result").textContent = trackingState.locked
    ? `Step ${trackingHistory.length - 1}: signal phase ${trackingState.truth.toFixed(2)} chips, local phase ${trackingState.local.toFixed(2)} chips; remaining error ${trackingState.error.toFixed(2)} chips. Early ${trackingState.early.toFixed(2)}, late ${trackingState.late.toFixed(2)}.`
    : `Lost lock at step ${trackingHistory.length - 1}: the signal moved outside this toy loop's pull-in region. Reset to simulate reacquisition.`;
  byId("tracking-step").disabled = !trackingState.locked;
  const canvas = byId("tracking-canvas"), ctx = canvas.getContext("2d");
  const left = 60, top = 20, width = 550, height = 190;
  const data = trackingHistory.slice(-30);
  const values = data.flatMap((item) => [item.truth, item.local]);
  const min = Math.min(...values, -0.5), max = Math.max(...values, 0.5);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0b1831"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#536988"; ctx.strokeRect(left, top, width, height);
  for (const [key, color] of [["truth", "#8aacff"], ["local", "#5de1b6"]]) {
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
    data.forEach((point, index) => {
      const x = left + index / Math.max(data.length - 1, 1) * width;
      const y = top + height - (point[key] - min) / (max - min) * height;
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  ctx.font = "13px Segoe UI"; ctx.fillStyle = "#8aacff"; ctx.fillText("Signal phase", 65, 238);
  ctx.fillStyle = "#5de1b6"; ctx.fillText("Receiver local phase", 190, 238);
  ctx.fillStyle = "#c8d6ea"; ctx.fillText(max.toFixed(1), 8, 30); ctx.fillText(min.toFixed(1), 8, 210);
}

byId("tracking-drift").addEventListener("input", drawTracking);
byId("tracking-step").addEventListener("click", () => {
  if (!trackingState.locked) return;
  trackingState = trackingStep(trackingState, value("tracking-drift"));
  trackingHistory.push({truth: trackingState.truth, local: trackingState.local});
  drawTracking();
});
byId("tracking-reset").addEventListener("click", () => {
  trackingState = {truth: 0, local: 0, error: 0, locked: true, early: 0, late: 0};
  trackingHistory = [{truth: 0, local: 0}];
  drawTracking();
});

function drawOrbit() {
  const time = value("orbit-time"), plane = value("orbit-plane"), slot = value("orbit-slot");
  byId("orbit-time-value").textContent = `${time.toFixed(1)} h`;
  byId("orbit-plane-value").textContent = `${plane}°`;
  const current = orbitPoint(time, plane, slot);
  byId("orbit-result").textContent = `Sub-satellite point: ${current.latitude.toFixed(1)}° latitude, ${current.longitude.toFixed(1)}° longitude. The idealized orbit takes about 11 h 58 min; Earth rotates underneath it.`;
  const canvas = byId("orbit-canvas"), ctx = canvas.getContext("2d");
  const left = 40, top = 25, width = 640, height = 300;
  const pixel = (point) => [left + (point.longitude + 180) / 360 * width, top + (90 - point.latitude) / 180 * height];
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0b1831"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#30415c"; ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 60) {
    const [x] = pixel({longitude: lon, latitude: 0}); ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + height); ctx.stroke();
  }
  for (let lat = -90; lat <= 90; lat += 30) {
    const [, y] = pixel({longitude: 0, latitude: lat}); ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + width, y); ctx.stroke();
  }
  ctx.strokeStyle = "#8aacff"; ctx.lineWidth = 2; ctx.beginPath();
  let previous = null;
  for (let step = 0; step <= 288; step++) {
    const point = orbitPoint(step / 12, plane, slot), [x, y] = pixel(point);
    if (!previous || Math.abs(point.longitude - previous.longitude) > 180) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    previous = point;
  }
  ctx.stroke();
  const [x, y] = pixel(current);
  ctx.fillStyle = "#5de1b6"; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#c8d6ea"; ctx.font = "12px Segoe UI";
  ctx.fillText("180° W", left, 346); ctx.fillText("0°", left + width / 2 - 5, 346); ctx.fillText("180° E", left + width - 43, 346);
}

for (const id of ["orbit-time", "orbit-plane", "orbit-slot"]) byId(id).addEventListener("input", drawOrbit);

const referenceGroups = [
  {
    input: "system-segment", output: "segment-explanation", entries: {
      space: "Satellites broadcast ranging signals and navigation data from orbit. The signals allow receivers to estimate distances and satellite positions.",
      control: "Ground monitoring and control stations monitor satellites and upload updated clock, orbit and other information.",
      user: "A receiver listens to satellite signals, measures their timing and combines the measurements to estimate position and clock bias. It does not normally transmit to the satellites.",
    },
  },
  {
    input: "signal-band", output: "band-explanation", entries: {
      l1: "1575.42 MHz. Legacy civil C/A ranging code and restricted P(Y) are examples. C/A repeats every millisecond; ranging code and navigation data have different jobs.",
      l2: "1227.60 MHz. Includes restricted P(Y) and, on supported satellites, the open modern civil L2C signal. Two-frequency measurements help estimate first-order ionospheric delay.",
      l5: "1176.45 MHz. A modern civil signal intended for demanding safety-of-life applications. Availability depends on satellite and receiver support.",
    },
  },
  {
    input: "receiver-start", output: "start-explanation", entries: {
      cold: "Little useful time, position or orbital information is retained. The receiver searches more broadly and must collect the information needed for a fix.",
      warm: "Some information, such as approximate time, position and almanac, is usable, but current ephemerides are typically needed.",
      hot: "Recent, still-valid time, position and ephemerides are available. Reacquisition can often be faster, subject to signal conditions. Exact definitions vary by receiver.",
    },
  },
  {
    input: "message-part", output: "message-explanation", entries: {
      1: "Clock corrections and satellite health. The receiver needs clock information to interpret ranging measurements.",
      2: "First part of the satellite ephemeris: the detailed orbit information used to calculate satellite position.",
      3: "Second part of the satellite ephemeris. Subframes 2 and 3 together describe the orbit for positioning.",
      4: "Almanac and other system information. Almanac is a less precise overview useful for finding satellites.",
      5: "Almanac and other system information. Legacy LNAV has five 6-second subframes in a 30-second frame, with ten 30-bit words per subframe.",
    },
  },
];
for (const group of referenceGroups) {
  const update = () => { byId(group.output).textContent = group.entries[byId(group.input).value]; };
  byId(group.input).addEventListener("change", update);
  update();
}
const receiverAnswers = [
  {id: "job-ranging", answer: "code", explanation: "The receiver correlates a local ranging code with the signal to estimate code delay."},
  {id: "job-ephemeris", answer: "data", explanation: "Ephemeris in the navigation message describes the satellite orbit."},
  {id: "job-clock", answer: "data", explanation: "Satellite clock corrections are carried in the navigation message."},
  {id: "job-start", answer: "hot", explanation: "A hot start typically has still-valid time, position and ephemerides; exact definitions vary."},
];
byId("check-receiver-exercise").addEventListener("click", () => {
  const unanswered = receiverAnswers.filter((item) => !byId(item.id).value);
  if (unanswered.length) {
    byId("receiver-exercise-result").textContent = `Choose an answer for each item; ${unanswered.length} remaining.`;
    return;
  }
  const correct = receiverAnswers.filter((item) => byId(item.id).value === item.answer).length;
  byId("receiver-exercise-result").textContent = `${correct} of ${receiverAnswers.length} correct. ${receiverAnswers.map((item) => `${byId(item.id).value === item.answer ? "Correct" : "Review"}: ${item.explanation}`).join(" ")}`;
});
byId("reset-receiver-exercise").addEventListener("click", () => {
  for (const item of receiverAnswers) byId(item.id).value = "";
  byId("receiver-exercise-result").textContent = "Make a choice in each box, then check your answers.";
});
drawRanging();
drawCorrelation();
drawTracking();
drawOrbit();
