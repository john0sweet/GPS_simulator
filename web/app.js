import {simulate as simulateScenario} from "./simulator.js";
import {clockNanosecondsToMetres, clockMetresToNanoseconds, positionErrorComponents} from "./experiments.js";
import {bindDemonstrationPause, createGlobe, createReceiverLink} from "./globe.js";
import "./labs.js";
import {createLesson} from "./lesson.js";

"use strict";

const fields = ["latitude_deg", "longitude_deg", "altitude_m", "satellite_count", "noise_scale", "clock_bias_m", "seed", "environment", "correction", "weather", "averaging", "geometry_mode", "orbit_time_h"];
const numericFields = new Set(fields.filter((name) => !["environment", "correction", "weather", "averaging", "geometry_mode"].includes(name)));
let lastResult = null;
let lessons = [];
let selectedLesson = 0;
let requestNumber = 0;
let timer;
let satelliteOverrides = {};
let baseline = null;
let constellationFailed = false;

const byId = (id) => document.getElementById(id);
const number = (value, digits = 1) => Number(value).toLocaleString(undefined, {maximumFractionDigits: digits, minimumFractionDigits: digits});
const fieldElement = (name) => byId(name === "clock_bias_m" ? "clock_bias_ns" : name);

function setFieldValue(name, value) {
  fieldElement(name).value = name === "clock_bias_m" ? clockMetresToNanoseconds(value) : value;
}

byId("clock_bias_ns").min = clockMetresToNanoseconds(-100000);
byId("clock_bias_ns").max = clockMetresToNanoseconds(100000);
setFieldValue("clock_bias_m", 120);

function configFromForm() {
  const config = {};
  for (const name of fields) {
    const element = fieldElement(name);
    if (!element.checkValidity()) throw new Error(`Please enter a valid value for ${element.previousElementSibling.textContent.trim()}.`);
    if (numericFields.has(name) && element.value.trim() === "") throw new Error(`Please enter a value for ${name}.`);
    const input = numericFields.has(name) ? Number(element.value) : element.value;
    config[name] = name === "clock_bias_m" ? clockNanosecondsToMetres(input) : input;
  }
  config.satellite_overrides = structuredClone(satelliteOverrides);
  return config;
}

function feedback(message, error = false) {
  byId("feedback").textContent = message;
  byId("feedback").classList.toggle("error", error);
}

function runScenario(config) {
  if (config.geometry_mode !== "celestrak") return simulateScenario(config);
  const constellation = globe.constellation();
  if (!constellation && !constellationFailed) {
    const error = new Error("Loading CelesTrak satellites for the simulation…");
    error.pending = true;
    throw error;
  }
  return simulateScenario(config, {constellation});
}

function simulate() {
  const request = ++requestNumber;
  let config;
  try {
    config = configFromForm();
    const result = runScenario(config);
    if (request !== requestNumber) return;
    lastResult = result;
    globe.setFixSatellites(
      result.config.geometry_mode === "celestrak" ? result.satellites.map((satellite) => satellite.id) : null,
      result.satellite_catalog.filter((satellite) => !satellite.enabled).map((satellite) => satellite.id),
    );
    renderResult(result);
  } catch (error) {
    if (request !== requestNumber) return;
    lastResult = null;
    globe.setFixSatellites(config?.geometry_mode === "celestrak" ? [] : null);
    byId("export").disabled = true;
    byId("metric-error").textContent = "—";
    byId("metric-sats").textContent = "—";
    byId("metric-sats-detail").textContent = "in this solution";
    byId("metric-sats").closest(".metric").classList.remove("metric-excluded");
    byId("metric-clock").textContent = "—";
    byId("position-detail").textContent = "Estimated position unavailable.";
    byId("satellite-rows").replaceChildren();
    byId("result-explanation").textContent = "Correct the scenario inputs to see an explanation.";
    byId("capture-baseline").disabled = true;
    byId("comparison").textContent = "The current result is unavailable.";
    const positionCanvas = byId("position-canvas");
    positionCanvas.getContext("2d").clearRect(0, 0, positionCanvas.width, positionCanvas.height);
    const skyCanvas = byId("sky-canvas");
    skyCanvas.getContext("2d").clearRect(0, 0, skyCanvas.width, skyCanvas.height);
    byId("position-components").textContent = "Position comparison unavailable.";
    feedback(error.message, !error.pending);
  }
}

function scheduleSimulation() {
  receiverLink.sync();
  ++requestNumber;
  clearTimeout(timer);
  lastResult = null;
  byId("export").disabled = true;
  byId("capture-baseline").disabled = true;
  byId("comparison").textContent = "Updating the current result…";
  byId("orbit_time_h").disabled = byId("geometry_mode").value !== "orbit";
  feedback("Updating simulation…");
  timer = setTimeout(simulate, 300);
  byId("satellite_count_value").textContent = byId("satellite_count").value;
  byId("noise_scale_value").textContent = `${Number(byId("noise_scale").value).toFixed(1)}×`;
  byId("orbit_time_value").textContent = `${Number(byId("orbit_time_h").value).toFixed(1)} h`;
}

function renderResult(result) {
  const solution = result.solution;
  byId("orbit_time_h").disabled = result.config.geometry_mode !== "orbit";
  byId("metric-error").textContent = solution ? `${number(solution.position_error_m)} m` : "No fix";
  const disabledCount = result.satellite_catalog.filter((satellite) => !satellite.enabled).length;
  const blockedCount = result.satellite_catalog.filter((satellite) => satellite.enabled && satellite.blocked).length;
  byId("metric-sats").textContent = `${result.satellites.length} of ${result.satellite_catalog.length}`;
  byId("metric-sats-detail").textContent = [
    disabledCount ? `${disabledCount} manually excluded` : "",
    blockedCount ? `${blockedCount} blocked` : "",
  ].filter(Boolean).join(" · ") || "all satellites in view used";
  byId("metric-sats").closest(".metric").classList.toggle("metric-excluded", disabledCount > 0);
  byId("metric-clock").textContent = solution ? `${number(clockMetresToNanoseconds(solution.clock_bias_m))} ns` : "—";
  byId("position-detail").textContent = solution
    ? `Estimated position: ${number(solution.latitude_deg, 6)}°, ${number(solution.longitude_deg, 6)}° · altitude ${number(solution.altitude_m)} m`
    : "Estimated position unavailable.";
  byId("export").disabled = false;
  byId("capture-baseline").disabled = false;
  feedback(solution
    ? `Fix calculated. Residual RMS: ${number(solution.residual_rms_m)} m. ${result.model_notes.join(" ")}`
    : `No position fix: ${result.error || "insufficient or unsuitable satellite geometry."} ${result.model_notes.join(" ")}`, !solution);
  const rows = byId("satellite-rows");
  rows.replaceChildren();
  for (const sat of result.satellites) {
    const row = document.createElement("tr");
    const values = [sat.id, `${number(sat.elevation_deg)}°`, `${number(sat.azimuth_deg)}°`, `${number(sat.signal_dbhz)} dB-Hz`, `${number(sat.pseudorange_m)} m`, Object.entries(sat.errors_m).map(([key, value]) => `${key.replaceAll("_", " ")}: ${number(value)} m`).join(" · ")];
    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    rows.append(row);
  }
  drawSky(result);
  drawPositionError(result);
  renderExplanation(result);
  renderComparison(result);
  renderSatelliteControls(result);
}

function skyPoint(satellite) {
  const azimuth = satellite.azimuth_deg * Math.PI / 180;
  const radius = (90 - satellite.elevation_deg) / 90 * 205;
  return {x: 300 + Math.sin(azimuth) * radius, y: 250 - Math.cos(azimuth) * radius};
}

const SKY_USED_COLOR = "#ff4d4f", SKY_EXCLUDED_COLOR = "#ff9fd0";

function drawSky(result) {
  const canvas = byId("sky-canvas"), ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0b1831"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#536988"; ctx.lineWidth = 1;
  for (const elevation of [0, 30, 60]) {
    ctx.beginPath(); ctx.arc(300, 250, (90 - elevation) / 90 * 205, 0, 2 * Math.PI); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(95, 250); ctx.lineTo(505, 250); ctx.moveTo(300, 45); ctx.lineTo(300, 455); ctx.stroke();
  ctx.font = "14px Segoe UI"; ctx.fillStyle = "#c8d6ea";
  ctx.fillText("N", 295, 30); ctx.fillText("E", 520, 255);
  ctx.fillText("S", 295, 480); ctx.fillText("W", 69, 255);
  ctx.fillText("30°", 307, 116); ctx.fillText("60°", 307, 185);
  for (const satellite of result.satellite_catalog) {
    const point = skyPoint(satellite);
    ctx.fillStyle = !satellite.enabled ? SKY_EXCLUDED_COLOR : satellite.blocked ? "#ffcb77" : SKY_USED_COLOR;
    ctx.beginPath(); ctx.arc(point.x, point.y, 6, 0, 2 * Math.PI); ctx.fill();
    if (!satellite.enabled) {
      ctx.strokeStyle = SKY_USED_COLOR; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(point.x, point.y, 9, 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.font = "12px Segoe UI"; ctx.fillText(satellite.id, point.x + 8, point.y - 7);
  }
}

byId("sky-canvas").addEventListener("click", (event) => {
  if (!lastResult) return;
  const canvas = event.currentTarget, bounds = canvas.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * canvas.width / bounds.width;
  const y = (event.clientY - bounds.top) * canvas.height / bounds.height;
  let nearest = null, distance = 15;
  for (const satellite of lastResult.satellite_catalog) {
    const point = skyPoint(satellite), next = Math.hypot(point.x - x, point.y - y);
    if (next < distance) { nearest = satellite; distance = next; }
  }
  if (nearest) {
    byId("satellite-select").value = nearest.id;
    byId("satellite-select").dispatchEvent(new Event("change", {bubbles: true}));
    byId("tuning-title").scrollIntoView({behavior: "smooth", block: "start"});
  }
});

function drawPositionError(result) {
  const canvas = byId("position-canvas"), ctx = canvas.getContext("2d");
  const width = canvas.width, height = canvas.height, cx = width / 2, cy = height / 2;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#0b1831"; ctx.fillRect(0, 0, width, height);
  if (!result.solution) {
    ctx.fillStyle = "#c8d6ea"; ctx.font = "18px Segoe UI";
    ctx.fillText("No position estimate to compare", 30, 45);
    byId("position-components").textContent = "No fix: the estimated position is unavailable.";
    return;
  }
  const error = positionErrorComponents(result.true_position_ecef_m, result.solution.position_ecef_m,
    result.config.latitude_deg, result.config.longitude_deg);
  const extent = Math.max(1, Math.abs(error.east) * 1.5, Math.abs(error.north) * 1.5);
  const scale = 110 / extent;
  ctx.strokeStyle = "#536988"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx - 145, cy); ctx.lineTo(cx + 145, cy); ctx.moveTo(cx, cy - 120); ctx.lineTo(cx, cy + 120); ctx.stroke();
  const ex = cx + error.east * scale, ey = cy - error.north * scale;
  ctx.strokeStyle = "#ffcb77"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.fillStyle = "#5de1b6"; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffcb77"; ctx.beginPath(); ctx.arc(ex, ey, 6, 0, Math.PI * 2); ctx.fill();
  ctx.font = "15px Segoe UI"; ctx.fillStyle = "#c8d6ea";
  ctx.fillText("True", cx + 9, cy - 10); ctx.fillText("Estimated", ex + 9, ey + 19);
  ctx.fillText("N ↑", 25, 30); ctx.fillText("E →", width - 58, height - 20);
  byId("position-components").textContent = `Estimate relative to truth: east ${number(error.east)} m, north ${number(error.north)} m, up ${number(error.up)} m. Horizontal axes auto-scale; the vertical error is stated separately.`;
}

function renderExplanation(result) {
  const content = byId("result-explanation");
  content.replaceChildren();
  const solution = result.solution;
  const fix = solution
    ? `The receiver solved for three coordinates and clock bias using ${result.satellites.length} measurements. Its clock input was ${number(clockMetresToNanoseconds(result.config.clock_bias_m))} ns and its estimate is ${number(clockMetresToNanoseconds(solution.clock_bias_m))} ns (equivalent range bias ${number(solution.clock_bias_m)} m).`
    : `No fix: ${result.error} Three position coordinates and one clock bias are four unknowns, so at least four suitable measurements are normally needed.`;
  content.append(textElement("p", fix));
  if (solution) {
    content.append(textElement("p", `Position error (${number(solution.position_error_m)} m) compares the estimate with the known simulated truth. Residual RMS (${number(solution.residual_rms_m)} m) measures how well the solution fits the measurements; a good fit does not prove a correct position.`));
  }
  if (result.satellites.length) {
    const names = Object.keys(result.satellites[0].errors_m);
    const largest = names.map((name) => ({
      name, average: result.satellites.reduce((sum, sat) => sum + Math.abs(sat.errors_m[name]), 0) / result.satellites.length,
    })).sort((a, b) => b.average - a.average)[0];
    content.append(textElement("p", largest.average === 0
      ? "All simulated measurement error contributions are zero."
      : `Largest average absolute measurement contribution: ${largest.name.replaceAll("_", " ")} (${number(largest.average)} m). Contributions can cancel; this is not the position error.`));
  }
}

function renderComparison(result) {
  const content = byId("comparison");
  if (!baseline) {
    content.textContent = "Save a result, change one setting, and compare what happened.";
    return;
  }
  const changed = Object.keys(result.config).filter((key) =>
    JSON.stringify(result.config[key]) !== JSON.stringify(baseline.config[key]));
  const metric = (item) => item.solution ? `${number(item.solution.position_error_m)} m` : "no fix";
  const delta = baseline.solution && result.solution
    ? ` Change: ${number(result.solution.position_error_m - baseline.solution.position_error_m)} m.`
    : " A numerical error change is unavailable when either result has no fix.";
  content.textContent = `Changed: ${changed.length ? changed.map((name) => name.replaceAll("_", " ")).join(", ") : "nothing"}. Position error: ${metric(baseline)} → ${metric(result)}.${delta} Satellites used: ${baseline.satellites.length} → ${result.satellites.length}. Comparisons are illustrative; keep the seed fixed to isolate changes.`;
}

function renderSatelliteControls(result) {
  const select = byId("satellite-select");
  const selected = select.value;
  select.replaceChildren();
  for (const satellite of result.satellite_catalog) {
    const option = document.createElement("option");
    option.value = satellite.id;
    option.textContent = `${satellite.id}${!satellite.enabled ? " (disabled)" : satellite.blocked ? " (blocked)" : ""}`;
    select.append(option);
  }
  byId("apply-satellite").disabled = !result.satellite_catalog.length;
  byId("reset-satellite").disabled = !result.satellite_catalog.length;
  byId("follow-satellite").disabled = !result.satellite_catalog.length || result.config.geometry_mode !== "orbit";
  byId("follow-status").textContent = "";
  if (result.satellite_catalog.some((satellite) => satellite.id === selected)) select.value = selected;
  if (!result.satellite_catalog.length) byId("sat-status").textContent = "No satellites are above the elevation mask.";
  showSelectedSatellite(result);
}

function showSelectedSatellite(result) {
  const satellite = result.satellite_catalog.find((item) => item.id === byId("satellite-select").value);
  if (!satellite) return;
  byId("sat-azimuth").value = satellite.azimuth_deg;
  byId("sat-elevation").value = satellite.elevation_deg;
  byId("sat-attenuation").value = satellite.attenuation_db;
  byId("sat-enabled").checked = satellite.enabled;
  byId("sat-status").textContent = `${satellite.id}: ${!satellite.enabled ? "manually disabled" : satellite.blocked ? "blocked by the environment" : "received"}; illustrative signal ${number(satellite.signal_dbhz)} dB-Hz.`;
}

byId("satellite-select").addEventListener("change", () => {
  byId("follow-status").textContent = "";
  if (lastResult) showSelectedSatellite(lastResult);
});
byId("apply-satellite").addEventListener("click", () => {
  if (!lastResult) return;
  const inputs = ["sat-azimuth", "sat-elevation", "sat-attenuation"].map(byId);
  if (inputs.some((input) => !input.value.trim() || !input.checkValidity()) || Number(byId("sat-azimuth").value) >= 360) {
    byId("sat-status").textContent = "Enter valid azimuth, elevation and attenuation values.";
    return;
  }
  const id = byId("satellite-select").value;
  const current = lastResult.satellite_catalog.find((satellite) => satellite.id === id);
  const previous = satelliteOverrides[id] || {};
  const override = {attenuation_db: Number(byId("sat-attenuation").value), enabled: byId("sat-enabled").checked};
  // Keep live geometry moving unless the learner actually moved the satellite.
  for (const [field, input] of [["azimuth_deg", "sat-azimuth"], ["elevation_deg", "sat-elevation"]]) {
    const value = Number(byId(input).value);
    if (previous[field] !== undefined || !current || Math.abs(value - current[field]) > 1e-9) override[field] = value;
  }
  satelliteOverrides[id] = override;
  scheduleSimulation();
});
byId("reset-satellite").addEventListener("click", () => {
  delete satelliteOverrides[byId("satellite-select").value];
  scheduleSimulation();
});
byId("reset-all-satellites").addEventListener("click", () => {
  satelliteOverrides = {};
  scheduleSimulation();
});
byId("follow-satellite").addEventListener("click", () => {
  if (!lastResult || lastResult.config.geometry_mode !== "orbit") return;
  const id = byId("satellite-select").value;
  const index = Number(id.slice(1)) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= 24) return;
  byId("orbit-plane").value = Math.floor(index / 4) * 60;
  byId("orbit-slot").value = index % 4;
  byId("orbit-time").value = lastResult.config.orbit_time_h;
  byId("orbit-time").dispatchEvent(new Event("input", {bubbles: true}));
  const settings = lastResult.config.satellite_overrides[id] || {};
  byId("follow-status").textContent = Object.hasOwn(settings, "azimuth_deg") || Object.hasOwn(settings, "elevation_deg")
    ? `${id}'s ground track shows its unmodified ideal orbit; manual direction overrides are not orbital changes.`
    : `Ground track set to ${id} at the current constellation time.`;
  byId("orbit-title").scrollIntoView({behavior: "smooth", block: "start"});
});
byId("capture-baseline").addEventListener("click", () => {
  if (!lastResult) return;
  globe.pauseForDemonstration();
  baseline = structuredClone(lastResult);
  byId("clear-baseline").disabled = false;
  renderComparison(lastResult);
});
byId("clear-baseline").addEventListener("click", () => {
  baseline = null;
  byId("clear-baseline").disabled = true;
  if (lastResult) renderComparison(lastResult);
});

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const link = document.createElement("a");
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

byId("save").addEventListener("click", () => {
  try { download("gps-scenario.json", JSON.stringify({version: 1, config: configFromForm()}, null, 2), "application/json"); }
  catch (error) { feedback(error.message, true); }
});
byId("load").addEventListener("click", () => byId("scenario-file").click());
byId("scenario-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 65536) throw new Error("Scenario file is too large.");
    const saved = JSON.parse(await file.text());
    if (saved.version !== 1 || !saved.config || typeof saved.config !== "object" || Array.isArray(saved.config) || fields.filter((name) => !["weather", "averaging", "geometry_mode", "orbit_time_h"].includes(name)).some((name) => !(name in saved.config))) throw new Error("Invalid scenario file or unsupported version.");
    if (typeof saved.config.noise_scale !== "number" || Math.abs(saved.config.noise_scale * 10 - Math.round(saved.config.noise_scale * 10)) > 1e-8) throw new Error("Error strength must use increments of 0.1.");
    // Validate the file even before CelesTrak data has arrived.
    if (saved.config.geometry_mode === "celestrak" && !globe.constellation()) simulateScenario({...saved.config, geometry_mode: "synthetic"});
    else runScenario(saved.config);
    satelliteOverrides = structuredClone(saved.config.satellite_overrides ?? {});
    // Scenario files saved before CelesTrak geometry existed used the synthetic sky.
    for (const name of fields) setFieldValue(name, saved.config[name] ?? (name === "geometry_mode" ? "synthetic" : initialScenario[name]));
    scheduleSimulation();
  } catch (error) { feedback(`Could not load scenario: ${error.message}`, true); }
  finally { event.target.value = ""; }
});
byId("export").addEventListener("click", () => {
  if (!lastResult) return;
  const errorNames = [...new Set(lastResult.satellites.flatMap((sat) => Object.keys(sat.errors_m)))];
  const rows = [["satellite", "x_ecef_m", "y_ecef_m", "z_ecef_m", "elevation_deg", "azimuth_deg", "signal_dbhz", "pseudorange_m", ...errorNames.map((name) => `${name}_m`)]];
  for (const sat of lastResult.satellites) rows.push([sat.id, ...sat.position_ecef_m, sat.elevation_deg, sat.azimuth_deg, sat.signal_dbhz, sat.pseudorange_m, ...errorNames.map((name) => sat.errors_m[name] ?? "")]);
  download("gps-observations.csv", rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n", "text/csv");
});
byId("run").addEventListener("click", () => { clearTimeout(timer); simulate(); });
for (const name of fields) fieldElement(name).addEventListener("input", scheduleSimulation);

const investigations = [
  {
    name: "1 · Four unknowns",
    title: "Why does a receiver need four satellites?",
    setup: {satellite_count: 4, noise_scale: 0, clock_bias_m: 120, environment: "open"},
    question: "Predict what happens if one of the four measurements is lost. Save this result, then disable one satellite below the sky view.",
    answer: "With only three measurements the model cannot solve three position coordinates and receiver clock bias. Re-enable the satellite and change the clock bias: the receiver estimates it alongside position.",
  },
  {
    name: "2 · Clock error",
    title: "A receiver clock is another unknown",
    setup: {satellite_count: 8, noise_scale: 0, clock_bias_m: 120, environment: "open"},
    question: "Save this result. Increase receiver clock bias to 16,700 ns. Predict whether the solved clock bias or position error will change.",
    answer: "In this ideal, noise-free case the receiver solves the common clock bias as a fourth unknown, so the clock estimate changes while position stays very close to truth. Multiply the time error by the speed of light (about 0.30 m per ns) to obtain the equivalent range bias.",
  },
  {
    name: "3 · Obstructions",
    title: "Take the receiver into a city",
    setup: {satellite_count: 8, noise_scale: 1, environment: "open"},
    question: "Save the open-sky result, then select Urban canyon. Predict what happens to satellite availability and the error contributions.",
    answer: "The illustrative model can block satellites and adds stronger multipath in an urban canyon. The same seed preserves the random draws so you can make a fairer comparison; one particular position error need not always increase.",
  },
  {
    name: "4 · Corrections",
    title: "What can a correction remove?",
    setup: {satellite_count: 8, noise_scale: 1, environment: "urban"},
    question: "Save this urban result, then choose DGPS or SBAS. Compare ionosphere and multipath in the observation table. Predict which one changes.",
    answer: "These illustrative corrections reduce satellite clock, ephemeris, ionosphere and troposphere terms by fixed factors, but do not remove local multipath or receiver noise. This is not a real correction service.",
  },
  {
    name: "5 · Geometry",
    title: "More satellites are not the whole story",
    setup: {satellite_count: 8, noise_scale: 1, environment: "open"},
    question: "Save the result. Move several satellites to similar azimuths and elevations using the individual satellite controls. What happens to the position estimate?",
    answer: "Measurements from similar directions provide less independent geometric information. Poor geometry can amplify measurement errors or make the solution fail. The sky view is schematic rather than an orbit plot.",
  },
  {
    name: "6 · Signal strength",
    title: "What happens when a signal weakens?",
    setup: {satellite_count: 8, noise_scale: 1, environment: "open"},
    question: "Save the result. Select the first satellite in the list, add 20 dB attenuation, and compare its receiver-noise contribution and signal reading.",
    answer: "The teaching model increases that satellite's receiver-noise term when you add attenuation. The solver does not weight observations by signal strength, and the strength display does not model real acquisition or loss of lock.",
  },
  {
    name: "7 · Weather & averaging",
    title: "Atmospheric delay and receiver noise",
    setup: {satellite_count: 8, noise_scale: 1, environment: "open"},
    question: "Save the typical-atmosphere result. Select Wet atmosphere and inspect the troposphere contribution. Then select averaging and compare receiver noise.",
    answer: "The toy wet-atmosphere setting increases tropospheric delay; it is not a weather forecast or rain-fade model. Averaging represents ten independent receiver-noise samples and does not eliminate correlated multipath or atmospheric bias.",
  },
  {
    name: "8 · Satellites in motion",
    title: "Why does the sky change?",
    setup: {satellite_count: 8, noise_scale: 1, environment: "open", geometry_mode: "orbit"},
    question: "Save the current result. Move Constellation time several hours forward and compare the satellite names and sky directions. Why might a receiver see a different geometry later?",
    answer: "The idealized satellites move while Earth rotates, changing which are above the 5° elevation mask. This circular model is not a real GPS almanac or ephemeris; the seed's error draws are assigned in current elevation order, so this is not a controlled error comparison.",
  },
];

const initialScenario = {
  latitude_deg: 51.5, longitude_deg: -0.1, altitude_m: 0, satellite_count: 8,
  noise_scale: 1, clock_bias_m: 120, seed: 42, environment: "open", correction: "none", weather: "clear",   averaging: "single", geometry_mode: "celestrak", orbit_time_h: 0,
};

function chooseInvestigation(investigation, button) {
  globe.pauseForDemonstration();
  const config = {...initialScenario, ...investigation.setup};
  for (const name of fields) setFieldValue(name, config[name]);
  satelliteOverrides = {};
  for (const item of byId("investigation-buttons").children) {
    item.classList.toggle("active", item === button);
    item.setAttribute("aria-pressed", item === button ? "true" : "false");
  }
  const guide = byId("investigation-guide");
  guide.replaceChildren(
    textElement("h3", investigation.title),
    textElement("p", investigation.question),
  );
  const details = document.createElement("details");
  details.append(textElement("summary", "After experimenting: what should I notice?"), textElement("p", investigation.answer));
  guide.append(details);
  scheduleSimulation();
}

for (const investigation of investigations) {
  const button = textElement("button", investigation.name, "investigation-button");
  button.type = "button";
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => chooseInvestigation(investigation, button));
  byId("investigation-buttons").append(button);
}
byId("investigation-guide").textContent = "Choose an investigation to load its starting scenario and instructions.";

for (const button of document.querySelectorAll(".nav-button")) {
  button.addEventListener("click", () => {
    for (const tab of document.querySelectorAll(".nav-button")) {
      const active = tab === button;
      tab.classList.toggle("active", active);
      if (active) tab.setAttribute("aria-current", "page"); else tab.removeAttribute("aria-current");
    }
    for (const page of document.querySelectorAll(".page")) page.hidden = page.id !== button.dataset.tab;
    if (button.dataset.tab === "lesson") lesson.show(lesson.index);
  });
}
const lesson = createLesson();
if (lesson.fromHash() >= 0) document.querySelector('.nav-button[data-tab="lesson"]').click();

function textElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function renderLesson() {
  const lesson = lessons[selectedLesson], nav = byId("lesson-nav"), content = byId("lesson-content");
  nav.replaceChildren(); content.replaceChildren();
  lessons.forEach((item, index) => {
    const button = textElement("button", `${String(index + 1).padStart(2, "0")}  ${item.title}`, "lesson-button");
    if (index === selectedLesson) { button.classList.add("active"); button.setAttribute("aria-current", "true"); }
    button.addEventListener("click", () => { selectedLesson = index; renderLesson(); });
    nav.append(button);
  });
  content.append(textElement("p", `LESSON ${String(selectedLesson + 1).padStart(2, "0")}`, "eyebrow"), textElement("h2", lesson.title), textElement("p", lesson.summary));
  for (const section of lesson.sections) content.append(textElement("h3", section.heading), textElement("p", section.body));
  const exercise = document.createElement("div"); exercise.className = "exercise";
  exercise.append(textElement("p", "TRY IT YOURSELF", "eyebrow"), textElement("p", lesson.exercise)); content.append(exercise);
  const quiz = document.createElement("form"); quiz.className = "quiz";
  quiz.append(textElement("p", "CHECK YOUR UNDERSTANDING", "eyebrow"), textElement("h3", lesson.quiz.question));
  lesson.quiz.choices.forEach((choice, index) => {
    const label = document.createElement("label"), radio = document.createElement("input");
    radio.type = "radio"; radio.name = "answer"; radio.value = String(index);
    label.append(radio, document.createTextNode(` ${choice}`)); quiz.append(label);
  });
  const submit = textElement("button", "Check answer"); submit.type = "submit";
  const result = textElement("p", "", "quiz-feedback"); result.setAttribute("role", "status");
  quiz.append(submit, result);
  quiz.addEventListener("submit", (event) => {
    event.preventDefault();
    const answer = quiz.querySelector("input:checked");
    if (!answer) { result.textContent = "Choose an answer first."; result.className = "quiz-feedback incorrect"; return; }
    const correct = Number(answer.value) === lesson.quiz.answer;
    result.textContent = `${correct ? "Correct!" : "Not quite."} ${lesson.quiz.explanation}`;
    result.className = `quiz-feedback ${correct ? "correct" : "incorrect"}`;
  });
  content.append(quiz);
}

async function loadLessons() {
  try {
    const response = await fetch("./data/lessons.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    lessons = await response.json();
    if (!Array.isArray(lessons) || !lessons.length) throw new Error("No lessons available.");
    renderLesson();
  } catch (error) { byId("lesson-content").textContent = `Unable to load lessons: ${error.message}`; }
}

const globe = createGlobe({
  onSelect: (position) => receiverLink.select(position),
  onConstellation: (error) => {
    constellationFailed = Boolean(error);
    if (byId("geometry_mode").value === "celestrak") scheduleSimulation();
  },
});
const receiverLink = createReceiverLink(globe, byId("latitude_deg"), byId("longitude_deg"), byId("globe-location"), scheduleSimulation);

// While the globe plays, keep the CelesTrak fix in step with the moving satellites.
setInterval(() => {
  const editing = ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName);
  if (lastResult && !editing && !document.hidden && globe.isPlaying() && byId("geometry_mode").value === "celestrak") simulate();
}, 1000);

bindDemonstrationPause(globe);
receiverLink.sync();
loadLessons();
simulate();
