import test from "node:test";
import assert from "node:assert/strict";
import { getNavigationMetrics } from "../src/utils/navigation.js";

const route = {
  distance: 0.222,
  duration: 2,
  geometry: {
    type: "LineString",
    coordinates: [
      [0, 0],
      [0.001, 0],
      [0.002, 0],
    ],
  },
  steps: [
    {
      instruction: "Turn right",
      maneuver: {
        type: "turn",
        modifier: "right",
        location: [0.001, 0],
      },
    },
    {
      instruction: "Arrive at destination",
      maneuver: {
        type: "arrive",
        location: [0.002, 0],
      },
    },
  ],
};

test("returns null for missing or invalid GPS coordinates", () => {
  assert.equal(getNavigationMetrics(null, route), null);
  assert.equal(getNavigationMetrics({ latitude: "invalid", longitude: 0 }, route), null);
});

test("calculates remaining distance and ETA", () => {
  const metrics = getNavigationMetrics(
    { latitude: 0, longitude: 0.0005 },
    route
  );

  assert.ok(metrics);
  assert.ok(metrics.remainingDistanceKm > 0);
  assert.ok(metrics.remainingDistanceKm < route.distance);
  assert.ok(metrics.etaMinutes > 0);
  assert.equal(metrics.offRoute, false);
});

test("identifies the next OSRM maneuver and its distance", () => {
  const metrics = getNavigationMetrics(
    { latitude: 0, longitude: 0.0005 },
    route
  );

  assert.equal(metrics.nextInstruction, "Turn right");
  assert.ok(metrics.distanceToTurn > 40);
  assert.ok(metrics.distanceToTurn < 70);
});

test("detects a position more than 100 metres from the route", () => {
  const metrics = getNavigationMetrics(
    { latitude: 0.002, longitude: 0.001 },
    route
  );

  assert.equal(metrics.offRoute, true);
});

test("returns null when route geometry is insufficient", () => {
  assert.equal(
    getNavigationMetrics(
      { latitude: 0, longitude: 0 },
      { geometry: { type: "LineString", coordinates: [[0, 0]] } }
    ),
    null
  );
});
