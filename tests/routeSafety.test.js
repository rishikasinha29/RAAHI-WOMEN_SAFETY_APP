import test from "node:test";
import assert from "node:assert/strict";
import { calculateRouteSafetyMetrics } from "../server/services/routeSafetyScoring.js";

const crimeResult = {
  incidentCount: 2,
  riskScore: 20,
};

const hazardRows = [{ id: 1 }];
const hazardResult = { score: 60 };

test("both sources with reports use the existing 60:40 weighting", () => {
  const result = calculateRouteSafetyMetrics({
    crimeResult,
    hazardRows,
    hazardResult,
  });

  assert.equal(result.dataAvailability, "complete");
  assert.equal(result.crimeStatus, "available");
  assert.equal(result.hazardStatus, "available");
  assert.equal(result.safetyScore, 54);
  assert.equal(result.riskScore, 46);
});

test("crime-only evidence is reweighted to 100 percent", () => {
  const result = calculateRouteSafetyMetrics({
    crimeResult,
    hazardRows: [],
    hazardResult: { score: 100, hazardCount: 0 },
  });

  assert.equal(result.dataAvailability, "partial");
  assert.equal(result.crimeStatus, "available");
  assert.equal(result.hazardStatus, "no_reports");
  assert.equal(result.safetyScore, 50);
  assert.equal(result.riskScore, 50);
});

test("hazard-only evidence is reweighted to 100 percent", () => {
  const result = calculateRouteSafetyMetrics({
    crimeResult: { incidentCount: 0, riskScore: 0 },
    hazardRows,
    hazardResult,
  });

  assert.equal(result.dataAvailability, "partial");
  assert.equal(result.crimeStatus, "no_reports");
  assert.equal(result.hazardStatus, "available");
  assert.equal(result.safetyScore, 60);
  assert.equal(result.riskScore, 40);
});

test("no reports from either source produces an unknown score", () => {
  const result = calculateRouteSafetyMetrics({
    crimeResult: { incidentCount: 0, riskScore: 0 },
    hazardRows: [],
    hazardResult: { score: 100, hazardCount: 0 },
  });

  assert.equal(result.dataAvailability, "insufficient");
  assert.equal(result.safetyScore, null);
  assert.equal(result.riskScore, null);
  assert.equal(result.classification, "unknown");
});

test("crime analysis failure produces an unknown score", () => {
  const result = calculateRouteSafetyMetrics({
    crimeResult: { incidentCount: 0, riskScore: 0 },
    hazardRows,
    hazardResult,
    crimeAvailable: false,
  });

  assert.equal(result.dataAvailability, "unavailable");
  assert.equal(result.crimeStatus, "unavailable");
  assert.equal(result.safetyScore, null);
  assert.equal(result.riskScore, null);
  assert.equal(result.classification, "unknown");
});

test("hazard analysis failure produces an unknown score", () => {
  const result = calculateRouteSafetyMetrics({
    crimeResult,
    hazardRows: [],
    hazardResult: { score: 100 },
    hazardsAvailable: false,
  });

  assert.equal(result.dataAvailability, "unavailable");
  assert.equal(result.hazardStatus, "unavailable");
  assert.equal(result.safetyScore, null);
  assert.equal(result.riskScore, null);
  assert.equal(result.classification, "unknown");
});



test("time context identifies daytime in India Standard Time", () => {
  const result = calculateRouteSafetyMetrics({
    crimeResult,
    hazardRows,
    hazardResult,
    assessmentTime: "2026-12-25T00:30:00.000Z",
  });

  assert.equal(result.timeContext.period, "day");
  assert.equal(result.timeContext.timezone, "Asia/Kolkata");
});

test("time context identifies evening in India Standard Time", () => {
  const result = calculateRouteSafetyMetrics({
    crimeResult,
    hazardRows,
    hazardResult,
    assessmentTime: "2026-12-25T13:00:00.000Z",
  });

  assert.equal(result.timeContext.period, "evening");
});

test("time context identifies night in India Standard Time", () => {
  const result = calculateRouteSafetyMetrics({
    crimeResult,
    hazardRows,
    hazardResult,
    assessmentTime: "2026-12-25T16:00:00.000Z",
  });

  assert.equal(result.timeContext.period, "night");
});

test("invalid assessment time returns unknown time context", () => {
  const result = calculateRouteSafetyMetrics({
    crimeResult,
    hazardRows,
    hazardResult,
    assessmentTime: "invalid-date",
  });

  assert.equal(result.timeContext.period, "unknown");
  assert.equal(result.timeContext.assessedAt, null);
});

