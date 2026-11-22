import assert from "node:assert/strict";
import test from "node:test";

import {simulate} from "../web/simulator.js";
import {orbitPoint} from "../web/experiments.js";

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
    {satellite_overrides: {G01: {enabled: "false"}}},
    {satellite_overrides: {G01: {azimuth_deg: 360}}},
    {satellite_overrides: {G01: {elevation_deg: 4}}},
    {satellite_overrides: {G01: {attenuation_db: 31}}},
    {satellite_overrides: {G33: {enabled: false}}},
    {weather: "rain"},
    {averaging: "average0"},
    {geometry_mode: "invalid"},
    {orbit_time_h: 25},
  ]) {
    assert.throws(() => simulate(config));
  }
});

test("individual satellite settings affect geometry, signal and availability", () => {
  const baseline = simulate({seed: 42, satellite_count: 4});
  const modified = simulate({
    seed: 42, satellite_count: 4,
    satellite_overrides: {G01: {azimuth_deg: 120, elevation_deg: 45, attenuation_db: 20}},
  });
  assert.equal(modified.satellites[0].azimuth_deg, 120);
  assert.equal(modified.satellites[0].elevation_deg, 45);
  assert.ok(Math.abs(modified.satellites[0].errors_m.receiver_noise - baseline.satellites[0].errors_m.receiver_noise * 10) < 1e-12);
  assert.notDeepEqual(modified.satellites[0].position_ecef_m, baseline.satellites[0].position_ecef_m);
  assert.deepEqual(modified.satellites[1], baseline.satellites[1]);
  const disabled = simulate({seed: 42, satellite_count: 4, satellite_overrides: {G01: {enabled: false}}});
  assert.equal(disabled.satellites.length, 3);
  assert.equal(disabled.satellite_catalog[0].enabled, false);
  assert.equal(disabled.solution, null);
});

test("coincident satellite directions report unsuitable geometry", () => {
  const satellite_overrides = Object.fromEntries(
    ["G01", "G02", "G03", "G04"].map((id) => [id, {azimuth_deg: 90, elevation_deg: 45}]),
  );
  const result = simulate({satellite_count: 4, satellite_overrides});
  assert.equal(result.solution, null);
  assert.match(result.error, /singular/i);
});

test("synthetic azimuths are normalized even when initial jitter is negative", () => {
  const result = simulate({seed: 1});
  assert.ok(result.satellites.every((satellite) => satellite.azimuth_deg >= 0 && satellite.azimuth_deg < 360));
});

test("weather and averaging adjust only their stated measurement contributions", () => {
  const normal = simulate({seed: 42});
  const wet = simulate({seed: 42, weather: "wet"});
  const averaged = simulate({seed: 42, averaging: "average10"});
  for (let i = 0; i < normal.satellites.length; i++) {
    const original = normal.satellites[i].errors_m;
    assert.ok(Math.abs(wet.satellites[i].errors_m.troposphere - original.troposphere * 1.5) < 1e-12);
    assert.ok(Math.abs(averaged.satellites[i].errors_m.receiver_noise - original.receiver_noise / Math.sqrt(10)) < 1e-12);
    assert.equal(averaged.satellites[i].errors_m.multipath, original.multipath);
  }
});

test("CelesTrak geometry uses the supplied satellite positions above the mask", async () => {
  const {satellitePosition, parseElements} = await import("../web/constellation.js");
  const time = Date.parse("2026-01-01T00:00:00Z");
  const records = parseElements(Array.from({length: 24}, (_, index) => ({
    OBJECT_NAME: `GPS TEST (PRN ${String(index + 1).padStart(2, "0")})`, EPOCH: "2026-01-01T00:00:00.000000",
    MEAN_MOTION: 2.005, ECCENTRICITY: 0, INCLINATION: 55, RA_OF_ASC_NODE: Math.floor(index / 4) * 60,
    ARG_OF_PERICENTER: 0, MEAN_ANOMALY: (index % 4) * 90 + Math.floor(index / 4) * 15,
  })));
  const constellation = {time_ms: time, satellites: records.map((record, index) => ({
    id: `G${String(index + 1).padStart(2, "0")}`,
    position_ecef_m: satellitePosition(record, time).map((value) => value * 6371000),
  }))};
  const config = {geometry_mode: "celestrak", satellite_count: 12, noise_scale: 0, latitude_deg: 10, longitude_deg: 20};
  const result = simulate(config, {constellation});
  assert.ok(result.satellites.length >= 4);
  assert.ok(result.solution.position_error_m < 0.001, "real positions are used without errors");
  const elevations = result.satellite_catalog.map((satellite) => satellite.elevation_deg);
  assert.ok(elevations.every((elevation) => elevation >= 5));
  assert.deepEqual(elevations, [...elevations].sort((a, b) => b - a));
  const byId = Object.fromEntries(constellation.satellites.map((satellite) => [satellite.id, satellite.position_ecef_m]));
  for (const satellite of result.satellites) assert.deepEqual(satellite.position_ecef_m, byId[satellite.id]);
  assert.match(result.model_notes.join(" "), /CelesTrak constellation at 2026-01-01 00:00:00 UTC/);
  const limited = simulate({...config, satellite_count: 4}, {constellation});
  assert.deepEqual(limited.satellite_catalog.map((satellite) => satellite.id), result.satellite_catalog.slice(0, 4).map((satellite) => satellite.id));
  assert.throws(() => simulate(config), /CelesTrak satellite positions are not available/);
});

test("moving constellation changes visible positions with time", () => {
  const start = simulate({geometry_mode: "orbit", orbit_time_h: 0, satellite_count: 12, noise_scale: 0});
  const later = simulate({geometry_mode: "orbit", orbit_time_h: 4, satellite_count: 12, noise_scale: 0});
  assert.ok(start.satellites.length >= 4);
  assert.ok(start.solution.position_error_m < 0.001);
  assert.ok(start.satellites.every((satellite) => satellite.elevation_deg >= 5));
  assert.notDeepEqual(start.satellite_catalog, later.satellite_catalog);
  assert.equal(new Set(start.satellite_catalog.map((satellite) => satellite.id)).size, start.satellite_catalog.length);
  for (const [result, time] of [[start, 0], [later, 4]]) {
    for (const satellite of result.satellites) {
      const index = Number(satellite.id.slice(1)) - 1;
      const track = orbitPoint(time, Math.floor(index / 4) * 60, index % 4);
      const [x, y, z] = satellite.position_ecef_m;
      const latitude = Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI;
      const longitude = Math.atan2(y, x) * 180 / Math.PI;
      assert.ok(Math.abs(track.latitude - latitude) < 1e-8);
      assert.ok(Math.abs(track.longitude - longitude) < 1e-8);
    }
  }
});
