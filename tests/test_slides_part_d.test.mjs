import test from "node:test";
import assert from "node:assert/strict";
import {widgets, calculateDop, ionosphereDelayM, ionosphereFreeResidualM, ephemerisErrorM, multipathErrorM, countVisibleConstellations, augmentationErrors, augmentationAccuracy, sbasCoverageAt, signalsForBlock} from "../web/slides/part-d.js";

const ASSIGNED = [26, 27, 28, 73, 85, 86, 87, 97];

test("assigned slide widgets have complete definitions and unique control ids", () => {
  assert.deepEqual(widgets.map((widget) => widget.slide), ASSIGNED);
  for (const widget of widgets) {
    assert.ok(widget.title && widget.objective && widget.prompts.length && typeof widget.draw === "function");
    const ids = widget.controls.map((control) => control.id);
    assert.equal(new Set(ids).size, ids.length, `duplicate control id on slide ${widget.slide}`);
  }
});

test("every widget draws with defaults and all control options/actions", () => {
  for (const widget of widgets) {
    const state = Object.fromEntries(widget.controls.filter((c) => c.type !== "button").map((c) => [c.id, c.value]));
    const api = {width: widget.canvas.width, height: widget.canvas.height, t: 1, dt: 0.016, canvas: {}, set(id, value) { state[id] = value; }, redraw() {}, restart() {}};
    const ctx = new Proxy({}, {get: (target, key) => key in target ? target[key] : () => ({addColorStop() {}, width: 10}), set: (target, key, value) => (target[key] = value, true)});
    widget.init?.(state, api);
    const check = () => {
      const output = widget.draw(ctx, state, api);
      assert.ok(typeof output === "string" || (output && typeof output.text === "string"), `slide ${widget.slide} returned no readout`);
    };
    check();
    for (const control of widget.controls) {
      if (control.type === "select") for (const [value] of control.options) { state[control.id] = value; check(); }
      if (control.type === "range") for (const value of [control.min, control.max]) { state[control.id] = value; check(); }
      if (control.type === "checkbox") { state[control.id] = !control.value; check(); state[control.id] = control.value; check(); }
      if (control.type === "button") { control.action(state, api); check(); }
    }
  }
});

test("DOP uses a full four-unknown geometry solution and rejects singular inputs", () => {
  const sats = [[0, 20], [90, 35], [180, 45], [270, 30], [45, 70], [225, 15]].map(([azimuth, elevation]) => ({azimuth, elevation}));
  const dop = calculateDop(sats);
  assert.ok(dop && dop.gdop >= dop.pdop && dop.pdop >= dop.hdop && dop.gdop > 0);
  assert.ok(Math.abs(dop.hdop ** 2 - (dop.covariance[0][0] + dop.covariance[1][1])) < 1e-8);
  assert.equal(calculateDop(sats.slice(0, 3)), null);
  assert.equal(calculateDop(Array(4).fill({azimuth: 0, elevation: 45})), null);
});

test("ionosphere delay scales with TEC, frequency, and low elevation", () => {
  const zenith = ionosphereDelayM(10, 1575.42e6, 90);
  assert.ok(zenith > 1.5 && zenith < 1.8);
  assert.ok(ionosphereDelayM(20, 1575.42e6, 90) > 1.99 * zenith);
  assert.ok(ionosphereDelayM(10, 1227.6e6, 90) > zenith);
  assert.ok(ionosphereDelayM(10, 1575.42e6, 10) > ionosphereDelayM(10, 1575.42e6, 90));
  assert.ok(Math.abs(ionosphereFreeResidualM(30, 20)) < 1e-10);
});

test("range error models have sensible direction and augmentation decays with distance", () => {
  assert.ok(ephemerisErrorM(6) > ephemerisErrorM(1));
  assert.ok(Math.abs(ephemerisErrorM(2) - 2.5) < 0.1);
  assert.ok(multipathErrorM(40) < multipathErrorM(0));
  assert.ok(augmentationErrors(100).withCorrections > augmentationErrors(10).withCorrections);
  assert.ok(augmentationAccuracy(5).gbas < augmentationAccuracy(5).sbas);
});

test("constellation counts honour enabled systems and mask changes", () => {
  const all = countVisibleConstellations(51, 0, 12, 10);
  const gps = countVisibleConstellations(51, 0, 12, 10, {galileo: false, glonass: false, beidou: false, navic: false, qzss: false});
  const higherMask = countVisibleConstellations(51, 0, 12, 35);
  assert.ok(all.gps > 0 && Object.values(all).reduce((a, b) => a + b, 0) >= gps.gps);
  assert.equal(gps.galileo, 0);
  assert.ok(Object.values(higherMask).reduce((a, b) => a + b, 0) <= Object.values(all).reduce((a, b) => a + b, 0));
});

test("SBAS map regions and signal matrix respond to selection", () => {
  assert.ok(sbasCoverageAt(38, -100).includes("WAAS"));
  assert.ok(!sbasCoverageAt(38, -100, {waas: false}).includes("WAAS"));
  assert.ok(signalsForBlock("iir").includes(0));
  assert.ok(!signalsForBlock("iir").includes(7));
  assert.ok(signalsForBlock("iii").includes(7));
});



test("pointer interactions drag sky satellites and select mapped coverage", () => {
  const dopWidget = widgets.find((widget) => widget.slide === 26), dopState = {count: 6, uere: 3};
  dopWidget.init(dopState, {});
  const before = [...dopState.positions[0]];
  assert.equal(dopWidget.onPointer({type: "down", x: 248, y: 125}, dopState, {}), true);
  assert.equal(dopWidget.onPointer({type: "move", x: 290, y: 170, buttons: 1}, dopState, {}), true);
  dopWidget.onPointer({type: "up", x: 290, y: 170}, dopState, {});
  assert.notDeepEqual(dopState.positions[0], before);
  const mapWidget = widgets.find((widget) => widget.slide === 87), mapState = Object.fromEntries(mapWidget.controls.map((control) => [control.id, control.value]));
  mapWidget.init(mapState, {});
  assert.equal(mapWidget.onPointer({type: "down", x: 15 + 80 / 360 * 690, y: 50 + 52 / 180 * 325}, mapState, {}), true);
  assert.ok(sbasCoverageAt(mapState.selected[1], mapState.selected[0]).includes("WAAS"));
});
