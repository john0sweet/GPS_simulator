import assert from "node:assert/strict";
import test from "node:test";
import {earthRotation, elevationAngle, footprintAngle, footprintPoints, parseElements, satellitePosition} from "../web/constellation.js";
import {bindDemonstrationPause, createGlobe, createReceiverLink, globeCoordinates, satelliteId, visibleCapOutline} from "../web/globe.js";
import {simulate} from "../web/simulator.js";

const record = {
  OBJECT_NAME: "GPS TEST (PRN 01)", EPOCH: "2026-01-01T00:00:00.000000",
  MEAN_MOTION: 2, ECCENTRICITY: 0, INCLINATION: 55, RA_OF_ASC_NODE: 0,
  ARG_OF_PERICENTER: 0, MEAN_ANOMALY: 0,
};

test("mean elements produce a moving GPS-altitude orbit and Earth-fixed positions", () => {
  const [satellite] = parseElements([record]);
  const start = satellitePosition(satellite, satellite.epoch);
  const later = satellitePosition(satellite, satellite.epoch + 3 * 3600000);
  assert.ok(Math.abs(Math.hypot(...start) * 6371 - 26610) < 30);
  assert.ok(Math.hypot(...start.map((value, i) => value - later[i])) > 3);
  assert.ok(Math.abs(earthRotation(Date.UTC(2000, 0, 1, 12)) / Math.PI * 180 - 280.46061837) < 1e-8);
});

test("ground footprint describes a 5 degree elevation boundary", () => {
  const position = [4.17, 0, 0];
  const points = footprintPoints(position);
  const expectedAngle = footprintAngle(4.17);
  for (const point of points) {
    assert.ok(Math.abs(Math.hypot(...point) - 1) < 1e-12);
    assert.ok(Math.abs(Math.acos(point[0]) - expectedAngle) < 1e-12);
    const lineOfSight = position.map((value, i) => value - point[i]);
    const elevation = Math.asin(lineOfSight.reduce((sum, value, i) => sum + value * point[i], 0) / Math.hypot(...lineOfSight));
    assert.ok(Math.abs(elevation * 180 / Math.PI - 5) < 1e-10);
    assert.ok(Math.abs(elevationAngle(point, position) - 5) < 1e-10);
  }
  assert.ok(Math.abs(elevationAngle([1, 0, 0], position) - 90) < 1e-10);
  assert.ok(elevationAngle([-1, 0, 0], position) < 0);
});

test("selected footprint shading covers only the visible part of the satellite's coverage", () => {
  const view = (direction) => direction.map((value) => value / Math.hypot(...direction) * 4.17);
  const containsOrigin = (polygon) => polygon.reduce((inside, [x1, y1], i) => {
    const [x2, y2] = polygon[(i + 1) % polygon.length];
    return (y1 > 0) !== (y2 > 0) && 0 < x1 + (0 - y1) * (x2 - x1) / (y2 - y1) ? !inside : inside;
  }, false);
  const behind = view([0, .6, -1]);
  const outline = visibleCapOutline(footprintPoints(behind));
  const unit = behind.map((value) => value / 4.17);
  assert.ok(outline.length > 3, "a cap rising over the limb is partly shaded");
  for (const [east, north] of outline) {
    const depth = Math.sqrt(Math.max(0, 1 - east * east - north * north));
    assert.ok(east * unit[0] + north * unit[1] + depth * unit[2] >= Math.cos(footprintAngle(4.17)) - 1e-9);
  }
  assert.equal(containsOrigin(outline), false, "the Earth's near-side centre facing away from the satellite is not shaded");
  assert.equal(containsOrigin(visibleCapOutline(footprintPoints(view([.2, .1, 1])))), true);
  assert.deepEqual(visibleCapOutline(footprintPoints(view([0, 0, -1]))), []);
});

test("invalid or empty orbital data is reported", () => {
  assert.throws(() => parseElements([]), /empty/);
  assert.throws(() => parseElements([{...record, MEAN_MOTION: "2"}]), /invalid/);
  assert.throws(() => parseElements([{...record, ECCENTRICITY: 1}]), /invalid/);
});

test("globe picking converts screen position to coordinates and rejects points outside", () => {
  const center = [500, 255];
  const middle = globeCoordinates(500, 255, center, 188, -25, 22);
  assert.ok(Math.abs(middle.latitude_deg - 22) < 1e-10);
  assert.ok(Math.abs(middle.longitude_deg + 25) < 1e-10);
  const east = globeCoordinates(594, 255, center, 188, 0, 0);
  assert.ok(Math.abs(east.latitude_deg) < 1e-10);
  assert.ok(Math.abs(east.longitude_deg - 30) < 1e-10);
  assert.equal(globeCoordinates(689, 255, center, 188, 0, 0), null);
});

async function mountGlobe(makeRecords) {
  const old = {document: globalThis.document, Image: globalThis.Image, fetch: globalThis.fetch, requestAnimationFrame: globalThis.requestAnimationFrame};
  const oldNow = Date.now;
  const epoch = Date.parse("2026-01-01T00:00:00Z");
  Date.now = () => epoch;
  const listeners = {};
  const arcs = [];
  const strokes = [];
  const fills = [];
  const context = {
    fillRect() {}, beginPath() { this.path = []; }, arc(...args) { arcs.push([...args, this.fillStyle]); },
    fill() { fills.push({color: this.fillStyle, path: (this.path || []).slice()}); },
    save() {}, restore() {}, clip() {}, closePath() {},
    moveTo(x, y) { this.path.push([x, y]); }, lineTo(x, y) { this.path.push([x, y]); },
    stroke() { strokes.push({color: this.strokeStyle, width: this.lineWidth, dash: this.dash || [], path: this.path.slice()}); }, setLineDash(dash) { this.dash = dash; },
    drawImage() { this.imageDrawn = true; },
    createRadialGradient() { return {addColorStop() {}}; },
  };
  const elements = Object.fromEntries(["space", "constellation-status", "constellation-list", "constellation-clock", "constellation-speed", "constellation-toggle", "earth-image-status", "globe-left", "globe-right", "globe-zoom", "globe-zoom-value", "constellation-pause-reason", "globe-satellite", "globe-satellite-status"].map((id) => [id, {
    textContent: "", value: id === "constellation-speed" ? "600" : id === "globe-zoom" ? "1" : "",
    addEventListener(name, callback) { listeners[`${id}:${name}`] = callback; },
    setAttribute() {},
  }]));
  elements.space.width = 1000; elements.space.height = 510;
  elements["globe-satellite"].replaceChildren = function () { this.options = []; this.value = ""; };
  elements["globe-satellite"].append = function (option) { this.options.push(option); };
  elements.space.getContext = () => context;
  elements.space.setPointerCapture = () => {};
  elements.space.getBoundingClientRect = () => ({left: 10, top: 20, width: 500, height: 255});
  let nextFrame;
  globalThis.document = {
    hidden: false, getElementById: (id) => elements[id], addEventListener() {},
    createElement: (tag) => tag === "option" ? {} : ({getContext: () => ({
      drawImage() {}, getImageData: () => ({width: 2, height: 1, data: new Uint8ClampedArray([40, 100, 150, 255, 50, 110, 160, 255])}),
      createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}), putImageData() {},
    })}),
  };
  globalThis.Image = class {
    naturalWidth = 2;
    naturalHeight = 1;
    set src(value) { this.onload(); }
  };
  globalThis.fetch = async () => ({ok: true, json: async () => makeRecords(epoch)});
  globalThis.requestAnimationFrame = (callback) => { nextFrame = callback; };
  const selected = [];
  const globe = createGlobe({onSelect: (position) => selected.push(position)});
  await new Promise((resolve) => setImmediate(resolve));
  return {
    globe, selected, elements, listeners, arcs, strokes, fills, context,
    nextFrame: (time) => nextFrame(time),
    restore() { Object.assign(globalThis, old); Date.now = oldNow; },
  };
}

test("globe plays, zooms and selects a receiver without selecting on drag", async () => {
  const {globe, selected, elements, listeners, arcs, strokes, fills, context, nextFrame, restore} = await mountGlobe((epoch) => [
    record, {...record, OBJECT_NAME: "GPS TEST 2"},
    {...record, OBJECT_NAME: "GPS FAR SIDE", INCLINATION: 0, RA_OF_ASC_NODE: (earthRotation(epoch) * 180 / Math.PI - 25 + 180) % 360},
  ]);
  try {
    assert.match(elements["constellation-status"].textContent, /3 CelesTrak/);
    assert.match(elements["constellation-list"].textContent, /GPS TEST 2/);
    assert.deepEqual(elements["globe-satellite"].options.map((option) => option.textContent), ["None", record.OBJECT_NAME, "GPS TEST 2", "GPS FAR SIDE"]);
    nextFrame(100);
    assert.equal(context.imageDrawn, true);
    assert.ok(!strokes.some((stroke) => stroke.color === "rgba(105,235,195,.34)"), "unselected satellite footprints are not drawn");
    assert.equal(arcs.filter((args) => args[2] === 4).length, 2, "satellites hidden behind Earth are not drawn");
    elements["globe-satellite"].value = "2";
    listeners["globe-satellite:change"]();
    assert.match(elements["globe-satellite-status"].textContent, /GPS FAR SIDE/);
    const dot = arcs.find((args) => args[2] === 4 && args[0] >= 0 && args[0] <= 1000 && args[1] >= 0 && args[1] <= 510);
    assert.ok(dot, "a visible satellite marker is drawn");
    const dotEvent = {button: 0, pointerId: 1, clientX: 10 + dot[0] / 2, clientY: 20 + dot[1] / 2};
    listeners["space:pointerdown"](dotEvent); listeners["space:pointerup"](dotEvent);
    assert.equal(elements["globe-satellite"].value, "1");
    assert.match(elements["globe-satellite-status"].textContent, /GPS TEST 2/);
    assert.equal(selected.length, 0);
    nextFrame(200);
    assert.ok(strokes.some((stroke) => stroke.color === "#ffad63" && stroke.width === 3));
    const shading = fills.filter((fill) => fill.color === "rgba(255,173,99,.2)").at(-1);
    assert.ok(shading && shading.path.length > 2, "the selected footprint area is lightly shaded");
    assert.ok(shading.path.every(([x, y]) => Math.hypot(x - 500, y - 255) <= 94 + 1e-6), "shading stays on the Earth disc");
    assert.ok(arcs.some((args) => args[2] === 7));
    const firstFootprint = strokes.filter((stroke) => stroke.color === "#ffad63").at(-1).path;
    nextFrame(300);
    const nextFootprint = strokes.filter((stroke) => stroke.color === "#ffad63").at(-1).path;
    assert.ok(firstFootprint.length > 0);
    assert.notDeepEqual(firstFootprint, nextFootprint, "the selected footprint follows the moving satellite");
    elements["globe-satellite"].value = "0";
    listeners["globe-satellite:change"]();
    assert.match(elements["globe-satellite-status"].textContent, /PRN 01/);
    elements["globe-satellite"].value = "";
    listeners["globe-satellite:change"]();
    assert.equal(elements["globe-satellite-status"].textContent, "No satellite selected.");
    nextFrame(400);
    const first = Date.parse(elements["constellation-clock"].textContent.slice(15, 34).replace(" ", "T") + "Z");
    nextFrame(1100);
    const second = Date.parse(elements["constellation-clock"].textContent.slice(15, 34).replace(" ", "T") + "Z");
    assert.equal(second - first, 420000);
    listeners["constellation-toggle:click"]();
    nextFrame(2100); nextFrame(3100);
    const paused = Date.parse(elements["constellation-clock"].textContent.slice(15, 34).replace(" ", "T") + "Z");
    assert.equal(paused, second);
    elements["constellation-speed"].value = "60";
    listeners["constellation-toggle:click"]();
    nextFrame(4000); nextFrame(5000);
    const resumed = Date.parse(elements["constellation-clock"].textContent.slice(15, 34).replace(" ", "T") + "Z");
    assert.equal(resumed - paused, 60000);
    globe.pauseForDemonstration();
    assert.equal(elements["constellation-toggle"].textContent, "Play");
    assert.match(elements["constellation-pause-reason"].textContent, /demonstration/);
    nextFrame(6000); nextFrame(7000);
    assert.equal(Date.parse(elements["constellation-clock"].textContent.slice(15, 34).replace(" ", "T") + "Z"), resumed);
    elements["globe-zoom"].value = "2";
    listeners["globe-zoom:input"]();
    assert.equal(elements["globe-zoom-value"].textContent, "2.00×");
    const event = {button: 0, pointerId: 1, clientX: 260, clientY: 147.5};
    listeners["space:pointerdown"](event); listeners["space:pointerup"](event);
    assert.equal(selected.length, 1);
    assert.ok(Math.abs(selected[0].latitude_deg - 22) < 1e-8);
    assert.ok(Math.abs(selected[0].longitude_deg + 25) < 1e-8);
    const outside = {...event, clientX: 500};
    listeners["space:pointerdown"](outside); listeners["space:pointerup"](outside);
    assert.equal(selected.length, 1);
    listeners["space:pointerdown"](event);
    listeners["space:pointermove"]({...event, clientX: 280});
    listeners["space:pointerup"]({...event, clientX: 280});
    assert.equal(selected.length, 1);
    globe.setReceiver(selected[0]);
    nextFrame(8000);
    assert.ok(arcs.some((args) => args[2] === 6));
  } finally {
    restore();
  }
});

test("satellites above the receiver's mask are red and joined to it, even when one is selected", async () => {
  const {globe, elements, listeners, arcs, strokes, nextFrame, restore} = await mountGlobe((epoch) => {
    const overhead = (earthRotation(epoch) * 180 / Math.PI - 25 + 360) % 360;
    return [
      {...record, OBJECT_NAME: "GPS OVERHEAD", INCLINATION: 0, RA_OF_ASC_NODE: overhead},
      {...record, OBJECT_NAME: "GPS NEARBY", INCLINATION: 0, RA_OF_ASC_NODE: overhead, MEAN_ANOMALY: 30},
      {...record, OBJECT_NAME: "GPS BELOW HORIZON", INCLINATION: 0, RA_OF_ASC_NODE: overhead, MEAN_ANOMALY: 180},
    ];
  });
  try {
    listeners["constellation-toggle:click"]();
    globe.setReceiver({latitude_deg: 0, longitude_deg: -25});
    nextFrame(100);
    assert.match(elements["constellation-clock"].textContent, /2 above 5° at receiver/);
    const fixLines = () => strokes.filter((stroke) => stroke.color === "#ff4d4f");
    const redMarkers = () => arcs.filter((args) => args[5] === "#ff4d4f");
    const [receiverX, receiverY] = arcs.find((args) => args[2] === 6);
    assert.equal(fixLines().length, 2);
    assert.ok(fixLines().every(({path}) => path[0][0] === receiverX && path[0][1] === receiverY), "lines start at the receiver");
    assert.equal(redMarkers().length, 2);
    elements["globe-satellite"].value = "0";
    listeners["globe-satellite:change"]();
    strokes.length = 0; arcs.length = 0;
    nextFrame(200);
    assert.equal(fixLines().length, 2, "the selected fix satellite keeps its red connecting line");
    assert.equal(redMarkers().length, 1);
    assert.ok(arcs.some((args) => args[2] === 7 && args[5] === "#ffad63"), "the selected satellite marker stays orange");
    const snapshot = globe.constellation();
    assert.deepEqual(snapshot.satellites.map((satellite) => satellite.id), ["S01", "S02", "S03"]);
    assert.ok(Math.abs(Math.hypot(...snapshot.satellites[0].position_ecef_m) / 6371000 - Math.hypot(...satellitePosition(parseElements([record])[0], snapshot.time_ms))) < 1e-9);
    globe.setFixSatellites(["S02"]);
    strokes.length = 0; arcs.length = 0;
    nextFrame(300);
    assert.equal(fixLines().length, 1, "only satellites in the simulator's fix are joined to the receiver");
    assert.match(elements["constellation-clock"].textContent, /1 used for the fix/);
    elements["globe-satellite"].value = "";
    listeners["globe-satellite:change"]();
    globe.setFixSatellites(["S02"], ["S01", "S03"]);
    strokes.length = 0; arcs.length = 0;
    nextFrame(400);
    assert.equal(fixLines().filter(({dash}) => dash.length === 0).length, 1, "the used satellite keeps a solid line");
    assert.equal(fixLines().filter(({dash}) => dash.length > 0).length, 1, "only the excluded satellite above the mask gets a dashed line");
    assert.equal(arcs.filter((args) => args[5] === "#ff9fd0").length, 1, "the excluded satellite marker is pink");
    assert.match(elements["constellation-clock"].textContent, /1 used for the fix, 1 excluded/);
    assert.equal(satelliteId({OBJECT_NAME: "GPS BIIR-2  (PRN 13)"}, 4), "G13");
    assert.equal(satelliteId({OBJECT_NAME: "GPS BIII-1  (PRN 04)"}, 4), "G04");
  } finally {
    restore();
  }
});

test("using clock and teaching exercises pauses the globe", () => {
  const listeners = {};
  const elements = {};
  for (const id of ["ranging-title", "acquisition-title", "tracking-title", "clock_bias_ns", "correction", "averaging"]) {
    const element = {addEventListener: (event, callback) => { listeners[`${id}:${event}`] = callback; }};
    element.closest = () => element;
    elements[id] = element;
  }
  let pauses = 0;
  bindDemonstrationPause({pauseForDemonstration: () => { pauses++; }}, {getElementById: (id) => elements[id]});
  for (const id of ["ranging-title", "acquisition-title", "tracking-title"]) listeners[`${id}:pointerdown`]();
  for (const id of ["clock_bias_ns", "correction", "averaging"]) listeners[`${id}:input`]();
  assert.equal(pauses, 6);
});

test("globe selections update the simulated receiver and manual changes update the marker", () => {
  const lat = {value: "0", checkValidity() { return this.value >= -90 && this.value <= 90; }};
  const lon = {value: "0", checkValidity() { return this.value >= -180 && this.value <= 180; }};
  const status = {};
  let marker, result, link;
  const globe = {setReceiver: (position) => { marker = position; }};
  link = createReceiverLink(globe, lat, lon, status, () => {
    link.sync();
    result = simulate({latitude_deg: Number(lat.value), longitude_deg: Number(lon.value), noise_scale: 0});
  });
  link.select({latitude_deg: 48.8566, longitude_deg: 2.3522});
  assert.equal(result.config.latitude_deg, 48.8566);
  assert.equal(result.config.longitude_deg, 2.3522);
  assert.deepEqual(marker, {latitude_deg: 48.8566, longitude_deg: 2.3522});
  assert.ok(result.solution.position_error_m < 0.001);
  lat.value = "-33.9"; lon.value = "151.2";
  link.sync();
  assert.deepEqual(marker, {latitude_deg: -33.9, longitude_deg: 151.2});
  lon.value = "";
  link.sync();
  assert.equal(marker, null);
  assert.match(status.textContent, /valid/);
});
