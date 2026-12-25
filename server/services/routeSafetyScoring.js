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

function getRiskLevel(classification) {
  const levels = {
    red: "Critical",
    orange: "High",
    yellow: "Moderate",
    green: "Low",
  };

  return levels[classification] ?? "Unknown";
}

function getTimeContext(assessmentTime = new Date()) {
  const date = new Date(assessmentTime);

  if (Number.isNaN(date.getTime())) {
    return { period: "unknown", timezone: "Asia/Kolkata", assessedAt: null };
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const hour = Number(parts.find((part) => part.type === "hour")?.value);

  let period = "night";
  if (hour >= 6 && hour < 18) period = "day";
  else if (hour >= 18 && hour < 21) period = "evening";

  return {
    period,
    timezone: "Asia/Kolkata",
    assessedAt: date.toISOString(),
  };
}
export function calculateRouteSafetyMetrics({
  crimeResult,
  hazardRows,
  hazardResult,
  crimeAvailable = true,
  hazardsAvailable = true,
  crimeWeight = 0.6,
  hazardWeight = 0.4,
  assessmentTime = new Date(),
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
    timeContext: getTimeContext(assessmentTime),
  };

  const unknownResult = {
    ...base,
    dataAvailability: "unavailable",
    safetyScore: null,
    riskScore: null,
    classification: "unknown",
    riskLevel: "Unknown",
    riskFactors: [],
  };

  if (!crimeAvailable || !hazardsAvailable) {
    return unknownResult;
  }

  const hasCrime = crimeCount > 0;
  const hasHazards = hazardCount > 0;

  if (!hasCrime && !hasHazards) {
    return {
      ...unknownResult,
      dataAvailability: "insufficient",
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
  const classification = getClassification(safetyScore);

  const riskFactors = [];

  if (hasCrime) {
    riskFactors.push({
      factor: "Reported crime incidents",
      count: crimeCount,
      riskScore: Number(crimeRisk.toFixed(1)),
      weight: hasHazards ? crimeWeight : 1,
      status: "included",
    });
  }

  if (hasHazards) {
    riskFactors.push({
      factor: "Community-reported hazards",
      count: hazardCount,
      riskScore: Number(hazardRisk.toFixed(1)),
      weight: hasCrime ? hazardWeight : 1,
      status: "included",
    });
  }

  return {
    ...base,
    dataAvailability: hasCrime && hasHazards ? "complete" : "partial",
    safetyScore,
    riskScore: Number(totalRisk.toFixed(1)),
    classification,
    riskLevel: getRiskLevel(classification),
    riskFactors,
  };
}

