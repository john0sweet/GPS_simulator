"use strict";

const fields = ["latitude_deg", "longitude_deg", "altitude_m", "satellite_count", "noise_scale", "clock_bias_m", "seed", "environment", "correction"];
const numericFields = new Set(fields.filter((name) => !["environment", "correction"].includes(name)));
let lastResult = null;
let lessons = [];
let selectedLesson = 0;
let requestNumber = 0;
let timer;

const byId = (id) => document.getElementById(id);
const number = (value, digits = 1) => Number(value).toLocaleString(undefined, {maximumFractionDigits: digits, minimumFractionDigits: digits});

function configFromForm() {
  const config = {};
  for (const name of fields) {
    const element = byId(name);
    if (!element.checkValidity()) throw new Error(`Please enter a valid value for ${element.previousElementSibling.textContent.trim()}.`);
    if (numericFields.has(name) && element.value.trim() === "") throw new Error(`Please enter a value for ${name}.`);
    config[name] = numericFields.has(name) ? Number(element.value) : element.value;
  }
  return config;
}

function feedback(message, error = false) {
  byId("feedback").textContent = message;
  byId("feedback").classList.toggle("error", error);
}

async function simulate() {
  const request = ++requestNumber;
  let config;
  try {
    config = configFromForm();
    const response = await fetch("/api/simulate", {
      method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(config)
    });
    const result = await response.json();
    if (request !== requestNumber) return;
    if (!response.ok) throw new Error(result.error || `Simulation failed (${response.status}).`);
    lastResult = result;
    renderResult(result);
  } catch (error) {
    if (request !== requestNumber) return;
    lastResult = null;
    byId("export").disabled = true;
    byId("metric-error").textContent = "—";
    byId("metric-sats").textContent = "—";
    byId("metric-clock").textContent = "—";
    byId("position-detail").textContent = "Estimated position unavailable.";
    byId("satellite-rows").replaceChildren();
    const canvas = byId("space");
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    feedback(error.message, true);
  }
}

function scheduleSimulation() {
  ++requestNumber;
  clearTimeout(timer);
  lastResult = null;
  byId("export").disabled = true;
  feedback("Updating simulation…");
  timer = setTimeout(simulate, 300);
  byId("satellite_count_value").textContent = byId("satellite_count").value;
  byId("noise_scale_value").textContent = `${Number(byId("noise_scale").value).toFixed(1)}×`;
}

function renderResult(result) {
  const solution = result.solution;
  byId("metric-error").textContent = solution ? `${number(solution.position_error_m)} m` : "No fix";
  byId("metric-sats").textContent = String(result.satellites.length);
  byId("metric-clock").textContent = solution ? `${number(solution.clock_bias_m)} m` : "—";
  byId("position-detail").textContent = solution
    ? `Estimated position: ${number(solution.latitude_deg, 6)}°, ${number(solution.longitude_deg, 6)}° · altitude ${number(solution.altitude_m)} m`
    : "Estimated position unavailable.";
  byId("export").disabled = false;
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
  drawSpace(result);
}

function drawSpace(result) {
  const canvas = byId("space");
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height, cx = w / 2, cy = h / 2, earthRadius = 92;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0b1831"; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 80; i++) {
    const x = (i * 193 + 37) % w, y = (i * 113 + 19) % h;
    ctx.fillStyle = i % 4 ? "#30415c" : "#6e80a0"; ctx.fillRect(x, y, 2, 2);
  }
  ctx.strokeStyle = "#263c5c"; ctx.lineWidth = 1;
  for (const radius of [150, 210, 270]) {
    ctx.beginPath(); ctx.ellipse(cx, cy, radius * 1.6, radius * .72, 0, 0, 2 * Math.PI); ctx.stroke();
  }
  const globe = ctx.createRadialGradient(cx - 30, cy - 35, 5, cx, cy, earthRadius);
  globe.addColorStop(0, "#326b93"); globe.addColorStop(1, "#163456");
  ctx.fillStyle = globe; ctx.beginPath(); ctx.arc(cx, cy, earthRadius, 0, 2 * Math.PI); ctx.fill();
  ctx.strokeStyle = "#5686a1"; ctx.lineWidth = 1;
  for (const r of [0.4, 0.7]) {
    ctx.beginPath(); ctx.ellipse(cx, cy, earthRadius * r, earthRadius, 0, 0, 2 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, cy, earthRadius, earthRadius * r, 0, 0, 2 * Math.PI); ctx.stroke();
  }
  // The receiver-centred azimuth/elevation projection is schematic, not an orbit plot.
  for (const sat of result.satellites) {
    const az = sat.azimuth_deg * Math.PI / 180;
    const distance = 115 + (90 - sat.elevation_deg) / 90 * 170;
    const x = cx + Math.sin(az) * distance * 1.35, y = cy - Math.cos(az) * distance * .72;
    ctx.strokeStyle = "rgba(110,225,199,.45)"; ctx.setLineDash([5, 6]); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = "#8aacff"; ctx.beginPath(); ctx.arc(x, y, 6, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = "#b8c8e3"; ctx.font = "13px Segoe UI, sans-serif"; ctx.fillText(String(sat.id), x + 10, y - 7);
  }
  ctx.fillStyle = "#5de1b6"; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#c8f7e9"; ctx.font = "13px Segoe UI, sans-serif"; ctx.fillText("Receiver", cx + 12, cy + 18);
  ctx.fillStyle = "#8195b4"; ctx.font = "12px Segoe UI, sans-serif"; ctx.fillText("RECEIVER-CENTRED SCHEMATIC · NOT TO SCALE", 24, h - 22);
}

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
    if (saved.version !== 1 || !saved.config || typeof saved.config !== "object" || Array.isArray(saved.config) || fields.some((name) => !(name in saved.config))) throw new Error("Invalid scenario file or unsupported version.");
    if (typeof saved.config.noise_scale !== "number" || Math.abs(saved.config.noise_scale * 10 - Math.round(saved.config.noise_scale * 10)) > 1e-8) throw new Error("Error strength must use increments of 0.1.");
    const response = await fetch("/api/simulate", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(saved.config)});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Invalid scenario.");
    for (const name of fields) byId(name).value = saved.config[name];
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
for (const name of fields) byId(name).addEventListener("input", scheduleSimulation);

for (const button of document.querySelectorAll(".nav-button")) {
  button.addEventListener("click", () => {
    for (const tab of document.querySelectorAll(".nav-button")) {
      const active = tab === button;
      tab.classList.toggle("active", active);
      if (active) tab.setAttribute("aria-current", "page"); else tab.removeAttribute("aria-current");
    }
    for (const page of document.querySelectorAll(".page")) page.hidden = page.id !== button.dataset.tab;
  });
}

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
    const response = await fetch("/api/lessons");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    lessons = await response.json();
    if (!Array.isArray(lessons) || !lessons.length) throw new Error("No lessons available.");
    renderLesson();
  } catch (error) { byId("lesson-content").textContent = `Unable to load lessons: ${error.message}`; }
}

loadLessons();
simulate();
