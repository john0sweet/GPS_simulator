import assert from "node:assert/strict";
import test from "node:test";

import {simulate} from "../web/simulator.js";

test("seeded simulation preserves the current Python model output", () => {
  const result = simulate({seed: 42});
  assert.equal(result.satellites.length, 8);
  assert.equal(result.satellites[0].azimuth_deg, 1.3942679845788373);
  assert.equal(result.satellites[0].errors_m.satellite_clock, 0.5471980131167662);
  assert.ok(Math.abs(result.solution.position_error_m - 16.285034411885604) < 1e-6);
  assert.ok(Math.abs(result.solution.residual_rms_m - 2.766191955333443) < 1e-6);
  assert.deepEqual(result, simulate({seed: 42}));
});

test("noise-free simulation recovers receiver position and clock bias", () => {
  const result = simulate({
    latitude_deg: 51.5,
    longitude_deg: -0.1,
    altitude_m: 0,
    noise_scale: 0,
    clock_bias_m: 1234,
    satellite_count: 4,
  });
  assert.ok(result.solution);
  assert.ok(result.solution.position_error_m < 0.001);
  assert.ok(Math.abs(result.solution.clock_bias_m - 1234) < 0.001);
  assert.ok(Math.abs(result.solution.altitude_m) < 0.001);
});

test("obstruction can prevent a four-satellite fix", () => {
  const result = simulate({environment: "urban", satellite_count: 4, seed: 1});
  assert.equal(result.solution, null);
  assert.match(result.error, /four/i);
});

test("corrections reduce selected errors without changing the generated geometry", () => {
  const baseline = simulate({seed: 12, environment: "open"});
  const corrected = simulate({seed: 12, environment: "open", correction: "dgps"});
  for (let index = 0; index < baseline.satellites.length; index++) {
    const before = baseline.satellites[index];
    const after = corrected.satellites[index];
    assert.deepEqual(after.position_ecef_m, before.position_ecef_m);
    assert.ok(Math.abs(after.errors_m.ionosphere - before.errors_m.ionosphere * 0.3) < 1e-12);
    assert.equal(after.errors_m.multipath, before.errors_m.multipath);
  }
});

test("invalid scenarios are rejected", () => {
  for (const config of [
    {latitude_deg: 91},
    {seed: true},
    {seed: 1.5},
    {satellite_count: 4.5},
    {noise_scale: Number.NaN},
    {environment: []},
    {extra: 1},
  ]) {
    assert.throws(() => simulate(config));
  }
});
