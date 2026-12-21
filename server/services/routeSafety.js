import { analyzeCrimeNearRoute } from "./crimeAnalysis.js"
import { analyzeRoute } from "./hazardAnalysis.js"
import { calculateRouteScore } from "../scoring.js"
import { calculateRouteSafetyMetrics } from "./routeSafetyScoring.js"


const DEFAULT_CRIME_WEIGHT = 0.6
const DEFAULT_HAZARD_WEIGHT = 0.4

const DEFAULT_CORRIDOR_METERS = 200
const DEFAULT_LOOKBACK_DAYS = 730
const DEFAULT_HAZARD_RADIUS = 200


/* ==================================================
   HELPERS
================================================== */

function clamp(value, min, max) {
  return Math.min(
    Math.max(value, min),
    max
  )
}


function getWeight(value, fallback) {
  const number = Number(value)

  return Number.isFinite(number) &&
    number >= 0
    ? number
    : fallback
}


function normalizeRouteGeometry(routeGeometry) {
  if (
    routeGeometry &&
    routeGeometry.type === "LineString" &&
    Array.isArray(routeGeometry.coordinates)
  ) {
    if (routeGeometry.coordinates.length < 2) {
      throw new Error(
        "Route GeoJSON contains fewer than two coordinates."
      )
    }

    return routeGeometry
  }

  if (
    Array.isArray(routeGeometry) &&
    routeGeometry.length >= 2
  ) {
    return routeGeometry
  }

  if (
    routeGeometry &&
    Array.isArray(routeGeometry.coordinates) &&
    routeGeometry.coordinates.length >= 2
  ) {
    return routeGeometry.coordinates
  }

  const type =
    routeGeometry === null
      ? "null"
      : Array.isArray(routeGeometry)
        ? "array"
        : typeof routeGeometry

  throw new Error(
    `Unsupported route geometry format: ${type}.`
  )
}


/* ==================================================
   RISK NORMALIZATION
================================================== */

function normalizeCrimeRisk(rawRisk) {
  const risk = Number(rawRisk)

  if (!Number.isFinite(risk)) {
    return 0
  }

  return clamp(
    risk * 2.5,
    0,
    100
  )
}


/*
 * Convert the existing hazard scoring result
 * into the same 0-100 risk scale used by
 * route safety.
 */
function normalizeHazardRisk(hazardResult) {
  if (!hazardResult) {
    return 0
  }

  const hazardScore =
    Number(hazardResult.score)

  if (!Number.isFinite(hazardScore)) {
    return 0
  }

  return clamp(
    100 - hazardScore,
    0,
    100
  )
}


/* ==================================================
   CLASSIFICATION
================================================== */

function getClassification(safetyScore) {
  if (
    !Number.isFinite(
      Number(safetyScore)
    )
  ) {
    return "unknown"
  }

  if (safetyScore < 40) {
    return "red"
  }

  if (safetyScore < 65) {
    return "orange"
  }

  if (safetyScore < 80) {
    return "yellow"
  }

  return "green"
}


/* ==================================================
   ROUTE SAFETY
================================================== */

export async function analyzeRouteSafety(
  routeGeometry,
  options = {}
) {
  const geometry = normalizeRouteGeometry(routeGeometry);

  const crimeWeight = getWeight(
    options.crimeWeight,
    DEFAULT_CRIME_WEIGHT
  );

  const hazardWeight = getWeight(
    options.hazardWeight,
    DEFAULT_HAZARD_WEIGHT
  );

  const corridorMeters = Number.isFinite(Number(options.corridorMeters))
    ? Number(options.corridorMeters)
    : DEFAULT_CORRIDOR_METERS;

  const lookbackDays = Number.isFinite(Number(options.lookbackDays))
    ? Number(options.lookbackDays)
    : DEFAULT_LOOKBACK_DAYS;

  const hazardRadius = Number.isFinite(Number(options.hazardRadius))
    ? Number(options.hazardRadius)
    : DEFAULT_HAZARD_RADIUS;

  let crimeResult = null;
  let hazardRows = null;
  let crimeAvailable = true;
  let hazardsAvailable = true;

  try {
    crimeResult = await analyzeCrimeNearRoute(
      geometry,
      { corridorMeters, lookbackDays }
    );
  } catch (error) {
    crimeAvailable = false;
    console.error("Route crime analysis failed:", error);
  }

  try {
    hazardRows = await analyzeRoute(geometry, hazardRadius);
  } catch (error) {
    hazardsAvailable = false;
    console.error("Route hazard analysis failed:", error);
  }

  const hazardResult = hazardsAvailable
    ? calculateRouteScore(hazardRows)
    : null;

  const metrics = calculateRouteSafetyMetrics({
    crimeResult,
    hazardRows,
    hazardResult,
    crimeAvailable,
    hazardsAvailable,
    crimeWeight,
    hazardWeight,
  });

  return {
    ...metrics,

    crime: {
      incidentCount: crimeAvailable
        ? Number(crimeResult?.incidentCount) || 0
        : null,

      riskScore: crimeAvailable
        ? Number(crimeResult?.riskScore) || 0
        : null,

      normalizedRisk: crimeAvailable
        ? metrics.crimeRisk
        : null,

      corridorMeters,
      lookbackDays,

      incidents: crimeAvailable &&
        Array.isArray(crimeResult?.incidents)
        ? crimeResult.incidents
        : [],
    },

    hazards: {
      count: hazardsAvailable
        ? Number(hazardResult?.hazardCount) || 0
        : null,

      riskScore: hazardsAvailable
        ? metrics.hazardRisk
        : null,

      details: hazardsAvailable && Array.isArray(hazardRows)
        ? hazardRows
        : [],
    },

    weights: {
      crime: crimeWeight,
      hazards: hazardWeight,
    },
  };
}
/* ==================================================
   SEGMENT SAFETY
================================================== */

export async function analyzeRouteSegmentsSafety(
  segments,
  options = {}
) {
  if (!Array.isArray(segments)) {
    return [];
  }

  const crimeWeight = getWeight(
    options.crimeWeight,
    DEFAULT_CRIME_WEIGHT
  );

  const hazardWeight = getWeight(
    options.hazardWeight,
    DEFAULT_HAZARD_WEIGHT
  );

  const corridorMeters = Number.isFinite(Number(options.corridorMeters))
    ? Number(options.corridorMeters)
    : DEFAULT_CORRIDOR_METERS;

  const lookbackDays = Number.isFinite(Number(options.lookbackDays))
    ? Number(options.lookbackDays)
    : DEFAULT_LOOKBACK_DAYS;

  const hazardRadius = Number.isFinite(Number(options.hazardRadius))
    ? Number(options.hazardRadius)
    : DEFAULT_HAZARD_RADIUS;

  return Promise.all(
    segments.map(async (segment, index) => {
      const base = {
        index: segment?.index ?? index,
        name: segment?.name || "",
        distance: Number(segment?.distance) || 0,
        duration: Number(segment?.duration) || 0,
        geometry: segment?.geometry || null,
      };

      try {
        const geometry = normalizeRouteGeometry(segment?.geometry);

        let crime = null;
        let hazardRows = null;
        let crimeAvailable = true;
        let hazardsAvailable = true;
        let crimeError = null;
        let hazardError = null;

        try {
          crime = await analyzeCrimeNearRoute(
            geometry,
            { corridorMeters, lookbackDays }
          );
        } catch (error) {
          crimeAvailable = false;
          crimeError = error;
          console.error(`Segment ${index} crime analysis failed:`, error);
        }

        try {
          hazardRows = await analyzeRoute(geometry, hazardRadius);
        } catch (error) {
          hazardsAvailable = false;
          hazardError = error;
          console.error(`Segment ${index} hazard analysis failed:`, error);
        }

        const hazardResult = hazardsAvailable
          ? calculateRouteScore(hazardRows)
          : null;

        const metrics = calculateRouteSafetyMetrics({
          crimeResult: crime,
          hazardRows,
          hazardResult,
          crimeAvailable,
          hazardsAvailable,
          crimeWeight,
          hazardWeight,
        });

        return {
          ...base,
          ...metrics,

          crime: {
            incidentCount: crimeAvailable
              ? Number(crime?.incidentCount) || 0
              : null,

            riskScore: crimeAvailable
              ? Number(crime?.riskScore) || 0
              : null,

            normalizedRisk: crimeAvailable
              ? metrics.crimeRisk
              : null,

            corridorMeters,
            lookbackDays,

            incidents: crimeAvailable && Array.isArray(crime?.incidents)
              ? crime.incidents
              : [],
          },

          hazards: {
            count: hazardsAvailable
              ? Number(hazardResult?.hazardCount) || 0
              : null,

            riskScore: hazardsAvailable
              ? metrics.hazardRisk
              : null,

            details: hazardsAvailable && Array.isArray(hazardRows)
              ? hazardRows
              : [],
          },

          analysisError: !crimeAvailable || !hazardsAvailable,

          ...(crimeError || hazardError
            ? {
                analysisErrorMessage: [
                  crimeError ? "Crime analysis failed." : null,
                  hazardError ? "Hazard analysis failed." : null,
                ].filter(Boolean).join(" "),
              }
            : {}),
        };
      } catch (error) {
        console.error(`Segment ${index} safety analysis failed:`, error);

        return {
          ...base,
          crimeStatus: "unavailable",
          hazardStatus: "unavailable",
          dataAvailability: "unavailable",
          crimeRisk: null,
          hazardRisk: null,
          crimeCount: null,
          hazardCount: null,
          safetyScore: null,
          riskScore: null,
          classification: "unknown",

          crime: {
            incidentCount: null,
            riskScore: null,
            normalizedRisk: null,
            corridorMeters,
            lookbackDays,
            incidents: [],
          },

          hazards: {
            count: null,
            riskScore: null,
            details: [],
          },

          analysisError: true,
          analysisErrorMessage: error?.message || "Safety analysis failed.",
        };
      }
    })
  );
}
