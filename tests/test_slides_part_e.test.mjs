import test from 'node:test';
import assert from 'node:assert/strict';
import {widgets, trackState, syntheticCells, cellStats, SCENARIOS, classifyScenario, threatEffect,
  denialRadiusKm, radioHorizonKm, affectedReach, protectionEffect, interferenceState, insCoast} from '../web/slides/part-e.js';

const SLIDES = [122, 124, 125, 126, 127, 128, 132, 135, 136];
function fixture(widget) {
  const state = Object.fromEntries(widget.controls.filter(c => c.type !== 'button').map(c => [c.id, c.value]));
  const ctx = new Proxy({measureText: s => ({width: String(s).length * 7})}, {
    get: (target, key) => key in target ? target[key] : () => ({addColorStop() {}, width: 10}),
    set: (target, key, value) => { target[key] = value; return true; },
  });
  const api = {width: widget.canvas.width, height: widget.canvas.height, state, t: 1, dt: 0.016,
    set(id, value) { state[id] = value; }, redraw() {}, restart() {}, canvas: {}};
  widget.init?.(state, api);
  const draw = () => {
    const result = widget.draw(ctx, state, api);
    assert.equal(typeof (typeof result === 'string' ? result : result?.text), 'string');
  };
  return {state, api, draw};
}

test('assigned slides are complete, ordered and have unique controls', () => {
  assert.deepEqual(widgets.map(w => w.slide), SLIDES);
  for (const w of widgets) {
    assert.ok(w.title && w.objective && w.notes);
    assert.ok(w.prompts.length >= 2 && w.prompts.length <= 4);
    assert.equal(typeof w.draw, 'function');
    assert.equal(new Set(w.controls.map(c => c.id)).size, w.controls.length);
  }
});

test('every widget draws, including all select options, buttons and control extremes', () => {
  for (const w of widgets) {
    const f = fixture(w);
    assert.doesNotThrow(f.draw, `slide ${w.slide} defaults`);
    for (const c of w.controls) {
      if (c.type === 'button') { c.action(f.state, f.api); assert.doesNotThrow(f.draw); }
      else {
        const values = c.type === 'select' ? c.options.map(([v]) => v) : c.type === 'checkbox' ? [false, true] : [c.min, c.max];
        for (const v of values) { f.api.set(c.id, v); c.onChange?.(f.state, f.api); assert.doesNotThrow(f.draw, `${w.slide}/${c.id}/${v}`); }
        f.api.set(c.id, c.value);
      }
    }
    // Sweep cross-combinations of limits, categories and protection toggles.
    const controls = w.controls.filter(c => c.type !== 'button');
    const sweep = i => {
      if (i === controls.length) { f.draw(); return; }
      const c = controls[i], values = c.type === 'select' ? c.options.map(([v]) => v) : c.type === 'checkbox' ? [false, true] : [c.min, c.max];
      for (const v of values) { f.api.set(c.id, v); sweep(i + 1); }
    };
    assert.doesNotThrow(() => sweep(0), `slide ${w.slide} combinations`);
    for (const type of ['down', 'move', 'up']) for (const [x, y] of [[0, 0], [200, 105], [720, 420], [24, 78]]) {
      w.onPointer?.({type, x, y, buttons: 1}, f.state, f.api); f.draw();
    }
    f.state.playing = true;
    for (let i = 0; i < 20; i++) f.draw();
  }
});

test('truth continues while spoofing separates and jamming coasts without a fix', () => {
  const normal = trackState('none', 40), spoof = trackState('spoofing', 40), jam = trackState('jamming', 40);
  assert.deepEqual(normal.truth, spoof.truth);
  assert.deepEqual(jam.truth, normal.truth);
  assert.equal(normal.errorKm, 0);
  assert.ok(spoof.errorKm > 1);
  assert.equal(jam.available, false);
  assert.ok(jam.uncertaintyKm > trackState('jamming', 15).uncertaintyKm);
  assert.equal(trackState('jamming', 10).available, true);
});

test('synthetic map is reproducible and sparse cells remain unknown', () => {
  const cells = syntheticCells();
  assert.deepEqual(cells, syntheticCells());
  assert.notDeepEqual(cells, syntheticCells(125));
  assert.equal(cellStats({total: 0, degraded: 0}).percent, null);
  assert.equal(cellStats({total: 80, degraded: 50}, 0).band, 'unknown');
  assert.equal(cellStats({total: 4, degraded: 0}).band, 'unknown');
  assert.equal(cellStats({total: 100, degraded: 19}).band, 'green');
  assert.equal(cellStats({total: 100, degraded: 20}).band, 'amber');
  assert.equal(cellStats({total: 100, degraded: 40}).band, 'red');
  assert.equal(cellStats({total: 100, degraded: 40}, 100, 30).band, 'amber');
  for (const c of cells) for (const density of [0, 5, 50, 100]) {
    const s = cellStats(c, density);
    assert.ok(s.degraded >= 0 && s.degraded <= s.total);
  }
});

test('scenario scoring reflects intent and scores each card only once', () => {
  assert.equal(SCENARIOS.length, 9);
  for (const [i, s] of SCENARIOS.entries()) {
    assert.equal(classifyScenario(i, s.category).correct, true);
    assert.equal(classifyScenario(i, 'not a category').correct, false);
  }
  assert.equal(SCENARIOS[5].category, 'deliberate');
  const w = widgets.find(w => w.slide === 125), f = fixture(w);
  const submit = w.controls.find(c => c.id === 'submit');
  f.state.answer = 'accidental'; submit.action(f.state, f.api);
  f.state.answer = 'deliberate'; submit.action(f.state, f.api);
  assert.equal(f.state.answers[0].correct, true);
  assert.equal(Object.keys(f.state.answers).length, 1);
  w.controls.find(c => c.id === 'reset').action(f.state, f.api);
  assert.deepEqual(f.state.answers, {});
});

test('threat matrix emphasises direct user reception effects without implying spacecraft damage', () => {
  assert.equal(threatEffect('Jamming', 'User').commonUser, true);
  assert.equal(threatEffect('Spoofing', 'User').commonUser, true);
  assert.equal(threatEffect('Cyber', 'User').commonUser, false);
  assert.match(threatEffect('Jamming', 'Space').effect, /Not a direct/);
  assert.match(threatEffect('Spoofing', 'User').effect, /wrong position/);
});

test('inverse-square radius and rule-of-ten protection scale consistently', () => {
  const r = denialRadiusKm(1, 40);
  assert.ok(r > 10 && r < 20);
  assert.equal(denialRadiusKm(0), 0);
  assert.ok(Math.abs(denialRadiusKm(10, 40) / r - Math.sqrt(10)) < 1e-10);
  assert.ok(Math.abs(denialRadiusKm(1, 50) / r - 1 / Math.sqrt(10)) < 1e-10);
  const p = protectionEffect(1, 40, 20);
  assert.ok(Math.abs(p.protectedRadius / p.baseline - 0.1) < 1e-10);
  assert.equal(p.areaFactor, 100);
  assert.ok(Math.abs(protectionEffect(1, 40, 10).radiusFactor - Math.sqrt(10)) < 1e-10);
});

test('airborne visibility increases, but slant range and horizon both bound reach', () => {
  assert.ok(radioHorizonKm(10000) > 350);
  assert.ok(radioHorizonKm(10000) > radioHorizonKm(2) * 20);
  const ground = affectedReach(10, 2), air = affectedReach(10, 10000);
  assert.ok(air.areaKm2 > ground.areaKm2 * 10);
  for (const power of [1, 10, 100]) for (const altitude of [0, 2, 10000, 12000]) {
    const m = affectedReach(power, altitude);
    assert.ok(m.reach <= m.horizon && m.reach <= m.radius);
    assert.ok(Number.isFinite(m.areaKm2) && m.areaKm2 >= 0);
  }
  assert.equal(affectedReach(0, 10000).reach, 0);
});

test('ramp loses weak satellites, warns before fix loss and enters holdover', () => {
  const clean = interferenceState(0), warning = interferenceState(34), lost = interferenceState(100);
  assert.equal(clean.tracked, 8);
  assert.equal(clean.alert, false);
  assert.equal(warning.alert, true);
  assert.equal(warning.fix, true);
  assert.ok(warning.dop > clean.dop);
  assert.equal(lost.fix, false);
  assert.equal(lost.dop, null);
  assert.match(lost.timing, /HOLDOVER/);
  assert.match(lost.adsb, /UNAVAILABLE/);
  let previous = 8;
  for (let i = 0; i <= 100; i++) { const m = interferenceState(i); assert.ok(m.tracked <= previous); previous = m.tracked; }
});

test('INS drift depends on grade and age, and cannot restore a GPS fix', () => {
  assert.equal(insCoast(0, 2).driftNm, 0);
  assert.equal(insCoast(1, 0.1).unableRnp, false);
  assert.equal(insCoast(1, 0.5).unableRnp, true);
  assert.equal(insCoast(2, 2).driftNm, 4);
  assert.ok(insCoast(2, 2).uncertaintyNm > insCoast(1, 2).uncertaintyNm);
  const w = widgets.find(w => w.slide === 132), f = fixture(w);
  const without = w.draw(new Proxy({}, {get: () => () => ({width: 10})}), f.state, f.api);
  f.state.ins = true;
  const withIns = w.draw(new Proxy({}, {get: () => () => ({width: 10})}), f.state, f.api);
  assert.match(without, /0 dB/);
  assert.match(withIns, /0 dB/);
  assert.match(withIns, /not the GPS signal/);
});

