import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateHazardRisk,
  calculateRouteScore,
} from "../server/scoring.js";

const recentHazard = (overrides = {}) => ({
  severity: 5,
  distance_m: 0,
  occurred_at: new Date().toISOString(),
  confidence: 1,
  ...overrides,
});

test("empty hazard list returns the current zero-reported-hazard baseline", () => {
  assert.deepEqual(calculateRouteScore([]), {
    score: 100,
    classification: "Green",
    risk: 0,
    hazardCount: 0,
  });
});

test("invalid hazard collection returns the baseline", () => {
  assert.equal(calculateRouteScore(null).score, 100);
  assert.equal(calculateRouteScore(undefined).classification, "Green");
});

test("one severe nearby recent hazard produces a reduced score", () => {
  const result = calculateRouteScore([recentHazard()]);

  assert.equal(result.score, 82);
  assert.equal(result.classification, "Green");
  assert.equal(result.hazardCount, 1);
  assert.equal(result.risk, 1);
});

test("two severe nearby recent hazards produce Yellow classification", () => {
  const result = calculateRouteScore([
    recentHazard(),
    recentHazard(),
  ]);

  assert.equal(result.score, 64);
  assert.equal(result.classification, "Yellow");
  assert.equal(result.hazardCount, 2);
});

test("four severe nearby recent hazards produce Red classification", () => {
  const result = calculateRouteScore([
    recentHazard(),
    recentHazard(),
    recentHazard(),
    recentHazard(),
  ]);

  assert.equal(result.score, 28);
  assert.equal(result.classification, "Red");
});

test("a hazard at the analysis radius contributes zero proximity risk", () => {
  const result = calculateRouteScore([
    recentHazard({ distance_m: 500 }),
  ]);

  assert.equal(result.score, 100);
  assert.equal(result.risk, 0);
});

test("hazard risk is reduced by lower severity and confidence", () => {
  const severe = calculateHazardRisk(recentHazard());
  const lowerConfidence = calculateHazardRisk(
    recentHazard({ confidence: 0.5 })
  );
  const lowerSeverity = calculateHazardRisk(
    recentHazard({ severity: 2 })
  );

  assert.ok(lowerConfidence < severe);
  assert.ok(lowerSeverity < severe);
});

test("risk score is bounded between zero and one hundred", () => {
  const result = calculateRouteScore(
    Array.from({ length: 20 }, () => recentHazard())
  );

  assert.ok(result.score >= 0);
  assert.ok(result.score <= 100);
});
