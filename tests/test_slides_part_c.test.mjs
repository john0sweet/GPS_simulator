import test from 'node:test';
import assert from 'node:assert/strict';
import {widgets, classifyStart, powerBudget, correlationOutput, acquisitionCell, searchProgress, replicaCorrelation, reducedSearch, motionSamples} from '../web/slides/part-c.js';

const assigned = [16, 17, 18, 21, 22, 23, 24, 25];
const mockContext = () => new Proxy({}, {
  get: (target, key) => key in target ? target[key] : key === 'measureText' ? () => ({width: 10}) : () => ({addColorStop() {}, width: 10}),
  set: (target, key, value) => (target[key] = value, true),
});
function fixture(widget) {
  const state = Object.fromEntries(widget.controls.filter(c => c.type !== 'button').map(c => [c.id, c.value]));
  const api = {width: widget.canvas.width, height: widget.canvas.height, t: 1, dt: 0.016, canvas: {}, state, set(id, value) {state[id] = value;}, redraw() {}, restart() {this.t = 0;}};
  return {state, api, ctx: mockContext()};
}
function draw(widget, f) {
  const result = widget.draw(f.ctx, f.state, f.api);
  assert.ok(typeof result === 'string' || (result && typeof result.text === 'string'));
}

test('assigned slides have complete, unique definitions', () => {
  assert.deepEqual(widgets.map(w => w.slide), assigned);
  for (const w of widgets) {
    assert.ok(w.title && w.objective && w.notes && w.prompts.length >= 2 && typeof w.draw === 'function');
    const ids = w.controls.map(c => c.id);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test('all widgets initialise and draw through controls, options and extremes', () => {
  for (const w of widgets) {
    const f = fixture(w);
    w.init?.(f.state, f.api);
    draw(w, f);
    for (const c of w.controls) {
      if (c.type === 'button') { c.action(f.state, f.api); draw(w, f); }
      else {
        const values = c.type === 'select' ? c.options.map(option => option[0]) : c.type === 'checkbox' ? [false, true] : [c.min, c.max];
        for (const value of values) { f.state[c.id] = value; c.onChange?.(f.state, f.api); draw(w, f); }
        f.state[c.id] = c.value; c.onChange?.(f.state, f.api);
      }
    }
    // Also cover all-low and all-high control combinations.
    for (const high of [false, true]) {
      for (const c of w.controls) {
        if (c.type === 'range') f.state[c.id] = high ? c.max : c.min;
        if (c.type === 'checkbox') f.state[c.id] = high;
      }
      draw(w, f);
    }
  }
});

test('start classifications account for stale almanac, ephemeris and context', () => {
  const base = {almanac: true, almanacAge: 1, ephemeris: true, positionTime: true, offHours: 1};
  assert.equal(classifyStart(base), 'hot');
  assert.equal(classifyStart({...base, offHours: 4}), 'warm');
  assert.equal(classifyStart({...base, ephemeris: false}), 'warm');
  assert.equal(classifyStart({...base, almanacAge: 14}), 'cold');
  assert.equal(classifyStart({...base, almanacAge: 13, offHours: 24}), 'cold');
  assert.equal(classifyStart({...base, positionTime: false}), 'cold');
});

test('power budget follows noise bandwidth and coherent integration', () => {
  const a = powerBudget(-130, 1), b = powerBudget(-130, 10);
  assert.ok(Math.abs(a.noiseDbm - (-110.99)) < 0.02);
  assert.equal(a.cn0, 44);
  assert.ok(Math.abs(a.outputSnr - 14) < 1e-10);
  assert.ok(Math.abs(a.processingGain - 33.01) < 0.02);
  assert.ok(Math.abs(b.outputSnr - a.outputSnr - 10) < 1e-10);
  assert.ok(Math.abs(a.inputSnr + a.processingGain - a.outputSnr) < 1e-10);
});

test('phase correlation peak rises with integration and power against the same noise', () => {
  const weak = correlationOutput(-145, 1, 417);
  const normal = correlationOutput(-130, 1, 417);
  const integrated = correlationOutput(-130, 20, 417);
  const strong = correlationOutput(-120, 20, 417);
  const i = weak.truePhase;
  assert.equal(weak.powers.length, 200);
  assert.ok(weak.powers[i] < weak.thresholdDb);
  assert.ok(integrated.powers[i] > integrated.thresholdDb);
  assert.ok(weak.powers[i] < normal.powers[i] && normal.powers[i] < integrated.powers[i] && integrated.powers[i] < strong.powers[i]);
  assert.ok(Math.max(...weak.powers.filter((_, n) => n !== i)) > weak.powers[i]);
  for (let n = 0; n < weak.powers.length; n++) if (n !== i) assert.equal(weak.powers[n], strong.powers[n]);
  assert.deepEqual(correlationOutput(-130, 1, 417), normal);
});

test('serial sweep reveals the peak only for the matching PRN after its cell', () => {
  const before = searchProgress((12 * 1023 + 412) / 1000, 1, '3');
  assert.equal(before.found, false);
  assert.equal(searchProgress((12 * 1023 + 413) / 1000, 1, '3').found, true);
  assert.equal(searchProgress(100, 1, '2').found, false);
  assert.equal(searchProgress(100, 1, '3').searched, 1023 * 21);
  assert.equal(acquisitionCell('3', 412, 12, 0).peak, true);
  assert.equal(acquisitionCell('2', 412, 12, 0).peak, false);
});

test('sweep retains elapsed work when the dwell changes and resets for a new PRN', () => {
  const widget = widgets.find(w => w.slide === 18), f = fixture(widget);
  widget.init(f.state, f.api);
  f.api.dt = 0.01; draw(widget, f);
  assert.equal(f.state.searched, 1000);
  assert.equal(f.state.spentMs, 1000);
  f.state.dwell = 10; draw(widget, f);
  assert.equal(f.state.searched, 1100);
  assert.equal(f.state.spentMs, 2000);
  f.state.prn = '2'; widget.controls.find(c => c.id === 'prn').onChange(f.state, f.api);
  assert.equal(f.state.searched, 0);
  assert.equal(f.state.spentMs, 0);
});

test('replica presets and quarter-chip interpolation match the acquisition story', () => {
  const first = replicaCorrelation(-2), second = replicaCorrelation(-1), aligned = replicaCorrelation(0), half = replicaCorrelation(-0.5);
  assert.ok(first.magnitude > 0.05 && first.magnitude < 0.1);
  assert.ok(second.magnitude < 0.002);
  assert.equal(aligned.signed, 1);
  assert.ok(Math.abs(half.signed - (second.signed + aligned.signed) / 2) < 1e-10);
  assert.ok(aligned.products.every(p => p.product === 1));
});

test('retained information reduces the assumed search and scales with dwell', () => {
  const cold = reducedSearch({almanac: false, positionTime: false, ephemeris: false, dwellMs: 1});
  const warm = reducedSearch({almanac: true, positionTime: true, ephemeris: false, dwellMs: 1});
  const hot = reducedSearch({almanac: true, positionTime: true, ephemeris: true, dwellMs: 2});
  assert.equal(cold.cells, 32 * 21 * 1023);
  assert.equal(warm.cells, 8 * 5 * 1023);
  assert.equal(hot.cells, 8 * 5 * 32);
  assert.equal(hot.searchSeconds, hot.cells * 0.002);
  assert.ok(hot.cells < warm.cells && warm.cells < cold.cells);
  assert.equal(reducedSearch({almanac: true, positionTime: false, ephemeris: true, dwellMs: 1}).cells, cold.cells);
});

test('motion is repeatable and averaging trades noise for lag', () => {
  const raw = motionSamples(1), averaged = motionSamples(10);
  assert.deepEqual(motionSamples(10), averaged);
  assert.equal(raw[30].truth, 60);
  assert.equal(raw[30].average, raw[30].fix);
  assert.ok(averaged[35].average < averaged[35].truth - 10);
  const sd = key => Math.sqrt(raw.slice(1).reduce((s, p, i) => s + (p[key] - (p.truth - raw[i].truth)) ** 2, 0) / 60);
  assert.ok(sd('difference') > sd('doppler') * 5);
});
