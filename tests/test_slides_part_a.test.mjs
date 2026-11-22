import {test} from "node:test";
import assert from "node:assert/strict";
import {widgets, guessError, beaconRanges, classifyTopic, outageImpacts, timelineSnapshot, constellationPositions, skyAt, visibilitySeries, passDuration, propagationTimeMs} from "../web/slides/part-a.js";

function fixture(widget) {
  const state = Object.fromEntries(widget.controls.filter((c) => c.type !== "button").map((c) => [c.id, c.value]));
  const ctx = new Proxy({}, {get: (target, key) => key in target ? target[key] : () => ({addColorStop() {}, width: 10}), set: (target, key, value) => (target[key] = value, true)});
  const api = {width: widget.canvas.width, height: widget.canvas.height, t: 1, dt: 0.016, state, canvas: {}, set(id, v) { state[id] = v; }, redraw() {}, restart() {}};
  widget.init?.(state, api);
  return {state, ctx, api};
}
function readout(widget, f) {
  const result = widget.draw(f.ctx, f.state, f.api);
  assert.ok(typeof result === "string" || typeof result?.text === "string");
  return typeof result === "string" ? result : result.text;
}

test("assigned widgets have required metadata and unique controls", () => {
  assert.deepEqual(widgets.map((w) => w.slide), [1, 2, 3, 4, 5, 6, 7]);
  for (const w of widgets) {
    assert.ok(w.title && w.objective && w.notes && w.prompts.length >= 2);
    assert.equal(typeof w.draw, "function");
    const ids = w.controls.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test("widgets draw defaults, every select option, buttons and range extremes", () => {
  for (const widget of widgets) {
    const f = fixture(widget);
    readout(widget, f);
    for (const control of widget.controls) {
      if (control.type === "button") control.action(f.state, f.api);
      else {
        const values = control.type === "select" ? control.options.map(([value]) => value) : control.type === "range" ? [control.min, control.max] : [false, true];
        for (const value of values) { f.api.set(control.id, value); control.onChange?.(f.state, f.api); readout(widget, f); }
      }
      readout(widget, f);
    }
  }
});

test("map guess is scored only after ranges, with reset and bounds", () => {
  const w = widgets[0], f = fixture(w);
  assert.equal(w.onPointer({type: "down", x: 10, y: 10}, f.state, f.api), false);
  assert.equal(w.onPointer({type: "down", x: 345, y: 210}, f.state, f.api), true);
  const reveal = w.controls.find((c) => c.id === "reveal");
  reveal.action(f.state, f.api); assert.match(readout(w, f), /1 of 4/);
  reveal.action(f.state, f.api); reveal.action(f.state, f.api);
  assert.match(readout(w, f), /Guess error: 0\.0 km/);
  assert.equal(w.onPointer({type: "down", x: 200, y: 200}, f.state, f.api), false);
  w.controls.find((c) => c.id === "new").action(f.state, f.api);
  assert.equal(f.state.guess, null); assert.equal(f.state.revealed, 0);
  assert.equal(guessError([0, 0], [3, 4]), 5);
  assert.equal(beaconRanges([125, 115])[0], 0);
});

test("scope sorter follows deck including later-slide pointers", () => {
  assert.deepEqual(classifyTopic(0, true), {correct: true, covered: true, pointer: "slides 8–9"});
  assert.deepEqual(classifyTopic(6, true), {correct: false, covered: false, pointer: "later material, slides 26–28"});
  assert.equal(classifyTopic(10, false).correct, true);
  assert.equal(classifyTopic(99, true), null);
  const w = widgets[1], f = fixture(w);
  w.onPointer({type: "down", x: 50, y: 65 + 3 * 48 + 10}, f.state, f.api);
  w.controls.find((c) => c.id === "covered").action(f.state, f.api);
  assert.match(readout(w, f), /Not quite.*out of scope.*26–28/);
  assert.equal(Object.keys(f.state.answers).length, 0);
  w.controls.find((c) => c.id === "outside").action(f.state, f.api);
  assert.match(readout(w, f), /Correct/);
  assert.equal(f.state.answers[6], false);
});

test("illustrative outage thresholds and historic milestones", () => {
  assert.ok(outageImpacts(48, false).every((item) => !item.degraded));
  assert.ok(outageImpacts(0, true).every((item) => !item.degraded));
  assert.equal(outageImpacts(4, true).find((item) => item.name === "Telecom timing").degraded, true);
  assert.equal(outageImpacts(4, true).find((item) => item.name === "Power-grid sync").degraded, false);
  assert.equal(timelineSnapshot(1994)[0], 1993);
  assert.match(timelineSnapshot(1995)[2], /Full operational/);
  assert.match(timelineSnapshot(2000)[2], /Selective Availability/);
});

test("27 orbiting satellites, visibility and sampled pass are consistent", () => {
  const positions = constellationPositions(0);
  assert.equal(positions.length, 27);
  for (const pos of positions) assert.ok(Math.abs(Math.hypot(...pos) / 1000 - 26551) < 0.01);
  const sats = skyAt(50, 6, 10), selected = sats.find((sat) => sat.visible);
  assert.ok(selected);
  const series = visibilitySeries(50, 10);
  assert.equal(series.length, 97);
  assert.equal(series[24].count, sats.filter((sat) => sat.visible).length);
  const duration = passDuration(50, 6, 10, selected.index);
  assert.ok(duration > 0 && duration < 12);
  const hidden = sats.find((sat) => !sat.visible);
  assert.equal(passDuration(50, 6, 10, hidden.index), null);
  assert.ok(skyAt(50, 6, 40).filter((sat) => sat.visible).length <= sats.filter((sat) => sat.visible).length);
});

test("pulse timings use c and fourth fix waits for arrival", () => {
  assert.ok(Math.abs(propagationTimeMs(299792.458) - 1000) < 1e-9);
  const w = widgets[6], f = fixture(w);
  w.controls.find((c) => c.id === "play").action(f.state, f.api);
  f.api.dt = 0.1;
  for (let i = 0; i < 73; i++) readout(w, f);
  assert.equal(f.state.step, 4);
  assert.match(readout(w, f), /3 of 4 signals received/);
  for (let i = 0; i < 30; i++) readout(w, f);
  assert.equal(f.state.playing, false);
  assert.match(readout(w, f), /Four suitably placed/);
  w.controls.find((c) => c.id === "step2").action(f.state, f.api);
  assert.equal(f.state.step, 2); assert.equal(f.state.playing, false);
});
