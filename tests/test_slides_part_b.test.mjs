import test from "node:test";
import assert from "node:assert/strict";
import {widgets, clockErrorRanges, intersectionSpread, trilaterationRanges, circleIntersections, trilaterationCandidates, legacySpectrum, modulationSamples, codeCorrelation, shiftedCorrelation, delayedCodeCorrelation, navMessageState, timeToEphemeris, pCodeSearchSpace} from "../web/slides/part-b.js";
import {caCode} from "../web/experiments.js";

const assigned = [8, 9, 11, 12, 13, 14, 15];

test("assigned slide widgets have complete metadata and unique controls", () => {
  assert.deepEqual(widgets.map((widget) => widget.slide), assigned);
  for (const widget of widgets) {
    assert.ok(widget.title && widget.objective && widget.prompts.length && typeof widget.draw === "function");
    const ids = widget.controls.map((control) => control.id);
    assert.equal(new Set(ids).size, ids.length, `duplicate control on slide ${widget.slide}`);
  }
});

test("every widget draws with defaults, select options and button actions", () => {
  const context = new Proxy({}, {
    get(target, key) { return key in target ? target[key] : () => ({addColorStop() {}, width: 10}); },
    set(target, key, value) { target[key] = value; return true; },
  });
  for (const widget of widgets) {
    const state = Object.fromEntries(widget.controls.filter((c) => c.type !== "button").map((c) => [c.id, c.value]));
    const api = {width: widget.canvas.width, height: widget.canvas.height, t: 1, dt: 0.016, canvas: {}, state, set(id, value) { state[id] = value; }, redraw() {}, restart() {}};
    widget.init?.(state, api);
    const draw = () => {
      const result = widget.draw(context, state, api);
      assert.ok(typeof result === "string" || (result && typeof result.text === "string"), `invalid draw result on slide ${widget.slide}`);
    };
    draw();
    for (const control of widget.controls) {
      if (control.type === "select") {
        for (const [value] of control.options) { state[control.id] = value; draw(); }
      } else if (control.type === "button") {
        control.action?.(state, api); draw();
      }
    }
  }
});

test("clock error adds the same c times delta-t bias to every range", () => {
  const sats = [[3, 4], [-3, 4]], receiver = [0, 0];
  assert.deepEqual(clockErrorRanges(sats, receiver, 0), [5, 5]);
  const biased = clockErrorRanges(sats, receiver, 1);
  assert.ok(Math.abs((biased[0] - 5) - 299.792458) < 1e-9);
  assert.ok(Math.abs((biased[1] - biased[0])) < 1e-12);
});

test("intersection spread reports candidate points and zero spread for coincident intersections", () => {
  const sats = [[-1, 0], [1, 0], [0, 2]], ranges = [Math.sqrt(2), Math.sqrt(2), 1];
  const result = intersectionSpread(sats, ranges, [0, 1]);
  assert.ok(result.points.length >= 2);
  assert.ok(Number.isFinite(result.spread));
  assert.deepEqual(intersectionSpread([[0, 0]], [1], [0, 0]), {points: [], spread: Infinity});
});

test("trilateration ranges, intersections and candidate filtering use geometry", () => {
  assert.deepEqual(trilaterationRanges([[3, 4]], [0, 0]), [5]);
  const points = circleIntersections([0, 0], 5, [6, 0], 5);
  assert.equal(points.length, 2);
  assert.ok(points.every(([x, y]) => Math.abs(Math.hypot(x, y) - 5) < 1e-9 && Math.abs(Math.hypot(x - 6, y) - 5) < 1e-9));
  assert.equal(circleIntersections([0, 0], 1, [4, 0], 1).length, 0);
  assert.ok(trilaterationCandidates([[170, 105], [535, 112], [145, 280], [575, 285]], 3).length >= 2);
});

test("legacy spectrum is strongest at carrier and wider code has narrower peak", () => {
  assert.ok(legacySpectrum(0, 1.023, 4).densityDb > legacySpectrum(2, 1.023, 4).densityDb);
  assert.ok(legacySpectrum(1, 10.23, 4).densityDb > legacySpectrum(1, 1.023, 4).densityDb);
  assert.ok(legacySpectrum(0, 1.023, 4).snrDb < 0);
});

test("modulation samples and shared C/A PRN codes have expected properties", () => {
  assert.equal(caCode(1).length, 1023);
  assert.equal(new Set(caCode(1)).size, 2);
  const samples = modulationSamples(1, 16, 40);
  assert.equal(samples.length, 40);
  assert.ok(samples.every((sample) => sample.combined === sample.nav * sample.ca && Math.abs(sample.bpsk) <= 1));
});

test("C/A correlation produces unit autocorrelation and a low cross-correlation", () => {
  assert.equal(codeCorrelation(1, 1).length, 1023);
  assert.equal(shiftedCorrelation(1, 1, 0), 1);
  assert.ok(Math.abs(shiftedCorrelation(1, 2, 0)) < 0.2);
  assert.equal(shiftedCorrelation(1, 1, 1023), 1);
});


test("delayed correlation matches the received sequence at the tested shift", () => {
  const local = caCode(1), received = caCode(2), n = local.length;
  for (const [shift, delay] of [[0, 0], [17, 100], [100, 17], [1022, 1]]) {
    const expected = local.reduce((sum, _, i) => sum + local[(i - shift + n) % n] * received[(i - delay + n) % n], 0) / n;
    assert.equal(delayedCodeCorrelation(1, 2, shift, delay), expected);
  }
  assert.equal(delayedCodeCorrelation(1, 1, 101, 101), 1);
  assert.notEqual(delayedCodeCorrelation(1, 1, 0, 101), 1);
  assert.equal(delayedCodeCorrelation(1, 1, 0, 1023), 1);
});

test("slide 13 searches, reveals and resets a hidden delay", () => {
  const widget = widgets.find((item) => item.slide === 13);
  const state = Object.fromEntries(widget.controls.filter((c) => c.type !== "button").map((c) => [c.id, c.value]));
  const labels = [];
  const ctx = new Proxy({}, {get(target, key) { if (key === "fillText") return (value) => labels.push(String(value)); return key in target ? target[key] : () => ({}); }, set(target, key, value) { target[key] = value; return true; }});
  const api = {width: 720, height: 420, state, set(id, value) { state[id] = value; }};
  widget.init(state, api);
  assert.ok(state.delay >= 0 && state.delay <= 1022);
  state.delay = 100;
  let result = widget.draw(ctx, state, api);
  assert.match(result, /hidden delay/);
  assert.ok(!labels.some((label) => label.includes("Received delay:")));
  assert.deepEqual([...state.visited], [0]);
  state.shift = 50; widget.draw(ctx, state, api);
  assert.deepEqual([...state.visited], [0, 50]);
  state.revealDelay = true; labels.length = 0; widget.draw(ctx, state, api);
  assert.ok(labels.some((label) => label.includes("Received delay: 100 chips")));
  state.fullSearch = true; widget.draw(ctx, state, api);
  state.shift = 100.5; result = widget.draw(ctx, state, api);
  assert.equal(result.tone, "ok");
  assert.match(result.text, /100 chips = 97\.75 \u00b5s \u2248 29\.31 km/);
  assert.match(result.text, /modulo 1 ms/);
  state.shift = 100.51; assert.equal(typeof widget.draw(ctx, state, api), "string");
  state.shift = 100; state.local = "2";
  widget.controls.find((c) => c.id === "local").onChange(state, api);
  assert.equal(state.visited.size, 0);
  assert.match(widget.draw(ctx, state, api), /Cross-correlation/);
  const previous = state.delay;
  widget.controls.find((c) => c.id === "newDelay").action(state, api);
  assert.notEqual(state.delay, previous);
  assert.equal(state.visited.size, 0);
  assert.equal(state.revealDelay, false);
  assert.equal(state.fullSearch, false);
  widget.draw(ctx, state, api);
});

test("navigation frame timing and ephemeris wait wrap at frame boundary", () => {
  assert.deepEqual(navMessageState(0), {elapsed: 0, frame: 1, withinFrame: 0, subframe: 1, word: 1, ephemerisComplete: false, almanacPages: 0});
  assert.equal(navMessageState(18).ephemerisComplete, true);
  assert.equal(navMessageState(30).frame, 2);
  assert.equal(navMessageState(30).almanacPages, 2);
  assert.equal(timeToEphemeris(7), 11);
  assert.equal(timeToEphemeris(20), 28);
  assert.equal(timeToEphemeris(30), 18);
});

test("P-code search grows with time uncertainty and parallel correlators reduce time", () => {
  const short = pCodeSearchSpace(1e-6, 1), long = pCodeSearchSpace(86400, 1), parallel = pCodeSearchSpace(86400, 10);
  assert.equal(short.caCells, 2046);
  assert.ok(long.pCells > short.pCells);
  assert.equal(parallel.pCells, long.pCells);
  assert.equal(parallel.pTimeSeconds, long.pTimeSeconds / 10);
});
