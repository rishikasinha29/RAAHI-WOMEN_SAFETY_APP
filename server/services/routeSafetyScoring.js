function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function normalizeCrimeRisk(rawRisk) {
  const risk = Number(rawRisk);

  if (!Number.isFinite(risk)) return 0;

  return clamp(risk * 2.5, 0, 100);
}

function normalizeHazardRisk(hazardResult) {
  const score = Number(hazardResult?.score);

  if (!Number.isFinite(score)) return 0;

  return clamp(100 - score, 0, 100);
}

function getClassification(score) {
  if (!Number.isFinite(score)) return "unknown";
  if (score < 40) return "red";
  if (score < 65) return "orange";
  if (score < 80) return "yellow";
  return "green";
}

export function calculateRouteSafetyMetrics({
  crimeResult,
  hazardRows,
  hazardResult,
  crimeAvailable = true,
  hazardsAvailable = true,
  crimeWeight = 0.6,
  hazardWeight = 0.4,
}) {
  const crimeCount = Number(crimeResult?.incidentCount) || 0;
  const hazardCount = Array.isArray(hazardRows)
    ? hazardRows.length
    : 0;

  const crimeStatus = !crimeAvailable
    ? "unavailable"
    : crimeCount > 0
      ? "available"
      : "no_reports";

  const hazardStatus = !hazardsAvailable
    ? "unavailable"
    : hazardCount > 0
      ? "available"
      : "no_reports";

  const crimeRisk = normalizeCrimeRisk(crimeResult?.riskScore);
  const hazardRisk = normalizeHazardRisk(hazardResult);

  const base = {
    crimeStatus,
    hazardStatus,
    crimeRisk: Number(crimeRisk.toFixed(1)),
    hazardRisk: Number(hazardRisk.toFixed(1)),
    crimeCount,
    hazardCount,
  };

  if (!crimeAvailable || !hazardsAvailable) {
    return {
      ...base,
      dataAvailability: "unavailable",
      safetyScore: null,
      riskScore: null,
      classification: "unknown",
    };
  }

  const hasCrime = crimeCount > 0;
  const hasHazards = hazardCount > 0;

  if (!hasCrime && !hasHazards) {
    return {
      ...base,
      dataAvailability: "insufficient",
      safetyScore: null,
      riskScore: null,
      classification: "unknown",
    };
  }

  let totalRisk;

  if (hasCrime && hasHazards) {
    totalRisk = crimeRisk * crimeWeight + hazardRisk * hazardWeight;
  } else if (hasCrime) {
    totalRisk = crimeRisk;
  } else {
    totalRisk = hazardRisk;
  }

  totalRisk = clamp(totalRisk, 0, 100);

  const safetyScore = Number((100 - totalRisk).toFixed(1));

  return {
    ...base,
    dataAvailability: hasCrime && hasHazards ? "complete" : "partial",
    safetyScore,
    riskScore: Number(totalRisk.toFixed(1)),
    classification: getClassification(safetyScore),
  };
}
