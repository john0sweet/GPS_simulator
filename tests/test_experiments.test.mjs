import assert from "node:assert/strict";
import test from "node:test";
import {clockNanosecondsToMetres, clockMetresToNanoseconds, rangingExercise, solveRanging, codeAlignment, correlationSearch, caCode, orbitPoint, positionErrorComponents, trackingStep} from "../web/experiments.js";

test("clock time converts to and from equivalent range bias", () => {
  assert.equal(clockNanosecondsToMetres(1), 0.299792458);
  for (const metres of [-100000, -12, 0, 12, 120, 100000]) {
    assert.ok(Math.abs(clockNanosecondsToMetres(clockMetresToNanoseconds(metres)) - metres) < 1e-10);
  }
  assert.ok(rangingExercise(62, 45, clockNanosecondsToMetres(clockMetresToNanoseconds(12))).rms < 1e-10);
});

test("ranging exercise solves both position and common clock bias", () => {
  assert.ok(rangingExercise(62, 45, 12).rms < 1e-10);
  assert.ok(rangingExercise(62, 45, 0).rms > 10);
  assert.ok(rangingExercise(20, 20, 12).rms > 10);
});

test("per-beacon delays bias the fitted position unless corrected", () => {
  const cases = [[2, 5, 3]];
  for (const first of [2, 5]) {
    for (const second of [2, 5]) {
      for (const third of [2, 5]) cases.push([first, second, third]);
    }
  }
  for (const delays of cases) {
    const observed = rangingExercise(62, 45, 12, delays);
    assert.deepEqual(observed.residuals.map((value) => Math.round(value * 1e9) / 1e9), delays);
    const estimate = solveRanging(observed.measurements);
    assert.ok(rangingExercise(estimate.x, estimate.y, estimate.clock, delays).rms < 1e-8);
    assert.ok(estimate.x >= 0 && estimate.x <= 100 && estimate.y >= 0 && estimate.y <= 100);
    assert.ok(estimate.clock >= -40 && estimate.clock <= 40);
    if (new Set(delays).size > 1) assert.ok(Math.hypot(estimate.x - 62, estimate.y - 45) > 0.1);
    const correctedReadings = rangingExercise(62, 45, 12, delays, true);
    assert.deepEqual(correctedReadings.observations, observed.observations);
    assert.ok(correctedReadings.rms < 1e-8);
    const corrected = solveRanging(correctedReadings.measurements);
    assert.ok(Math.hypot(corrected.x - 62, corrected.y - 45) < 1e-8);
    assert.ok(Math.abs(corrected.clock - 12) < 1e-8);
  }
});

test("FFT and serial searches compute the same phase correlation", () => {
  for (const delay of [0, 1, 300, 1022]) {
    for (const noise of [0, 0.5]) {
      const serial = correlationSearch(delay, noise, "serial", 1);
      const fft = correlationSearch(delay, noise, "fft", 1);
      assert.equal(serial.best, fft.best);
      serial.scores.forEach((score, index) => assert.ok(Math.abs(score - fft.scores[index]) < 1e-10));
      if (noise === 0) assert.equal(serial.best, delay);
    }
  }
});

test("code alignment compares the selected phases and wraps around the code period", () => {
  for (const prn of [1, 5]) {
    const aligned = codeAlignment(300, 300, prn);
    assert.equal(aligned.offset, 0);
    assert.equal(aligned.chips.length, 32);
    assert.equal(aligned.matches, 32);
    const displaced = codeAlignment(0, 1022, prn);
    assert.equal(displaced.offset, -1);
    assert.ok(displaced.matches < 32);
    const code = caCode(prn);
    assert.equal(displaced.chips[0].incoming, code[0]);
    assert.equal(displaced.chips[0].local, code[1]);
    assert.equal(codeAlignment(1022, 0, prn).offset, 1);
  }
});

test("matching the Doppler hypothesis restores the coherent acquisition peak", () => {
  const mismatched = correlationSearch(300, 0, "fft", 1, 1000, 0);
  const matched = correlationSearch(300, 0, "fft", 1, 1000, 1000);
  const serial = correlationSearch(300, 0, "serial", 1, 1000, 0);
  assert.ok(mismatched.scores[300] < 0.01);
  assert.ok(matched.scores[300] > 0.99);
  mismatched.scores.forEach((score, index) => assert.ok(Math.abs(score - serial.scores[index]) < 1e-10));
});

test("PRN 1 C/A code has the published first ten chips", () => {
  const code = caCode(1);
  assert.equal(code.length, 1023);
  assert.equal(code.slice(0, 10).map((chip) => chip === 1 ? "1" : "0").join(""), "1100100000");
  assert.notDeepEqual(code, caCode(2));
});

test("idealized ground track changes over time and stays within geographic limits", () => {
  assert.deepEqual(orbitPoint(0, 0), {latitude: 0, longitude: 0});
  const point = orbitPoint(3, 0);
  assert.ok(point.latitude > 54 && point.latitude <= 55);
  assert.ok(point.longitude >= -180 && point.longitude < 180);
  assert.notDeepEqual(orbitPoint(12, 0), orbitPoint(0, 0));
});

test("position differences are projected into local east, north and up", () => {
  assert.deepEqual(positionErrorComponents([0, 0, 0], [3, 4, 5], 0, 0), {east: 4, north: 5, up: 3});
});

test("tracking follows slow drift but reports loss of lock for fast drift", () => {
  const initial = {truth: 0, local: 0, error: 0, locked: true};
  let slow = initial;
  for (let i = 0; i < 20; i++) slow = trackingStep(slow, 0.15);
  assert.equal(slow.locked, true);
  assert.ok(Math.abs(slow.error) < 0.5);
  let fast = initial;
  for (let i = 0; i < 20 && fast.locked; i++) fast = trackingStep(fast, 0.6);
  assert.equal(fast.locked, false);
});
