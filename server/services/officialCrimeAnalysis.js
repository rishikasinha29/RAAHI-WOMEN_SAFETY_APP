import { query } from "../db.js";

const CRIME_CATEGORY = "Crime Against Women (IPC+SLL)";
const HISTORICAL_YEARS = [2021, 2022, 2023];
const CURRENT_DATA_YEARS = [2021, 2022, 2023, 2024];

/*
 * Convert PostgreSQL numeric values safely.
 * NULL remains null instead of becoming zero.
 */
function toNumber(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
}

/*
 * Calculate a trend only when the values are valid.
 */
function calculatePercentageChange(first, last) {
  if (
    !Number.isFinite(first) ||
    !Number.isFinite(last) ||
    first <= 0
  ) {
    return null;
  }

  return Number(
    (((last - first) / first) * 100).toFixed(2)
  );
}

/*
 * Retrieve official annual crime statistics for cities.
 *
 * These are NCRB city-level statistics.
 * They are NOT locality-level incident counts.
 */
export async function getOfficialCrimeCityStats(options = {}) {
  const year = options.year
    ? Number(options.year)
    : null;

  const cityId = options.cityId || null;
  const stateCode = options.stateCode
    ? Number(options.stateCode)
    : null;

  if (
    year !== null &&
    (
      !Number.isInteger(year) ||
      !CURRENT_DATA_YEARS.includes(year)
    )
  ) {
    throw new Error(
      "Unsupported crime data year. Available years: 2021–2024."
    );
  }

  if (
    stateCode !== null &&
    !Number.isInteger(stateCode)
  ) {
    throw new Error("Invalid state code.");
  }

  const result = await query(
    `
    SELECT
      o.id,
      o.source_agency,
      o.source_dataset,
      o.source_year,
      o.area_level,
      o.area_name,
      o.crime_category,
      o.crime_count,
      o.population,
      o.crime_rate,
      o.intensity_score,
      o.chargesheeting_rate,
      o.source_url,

      o.city_id,
      c.city_name,

      o.state_code,
      s.state_name_english AS state_name

    FROM official_crime_areas o

    LEFT JOIN locations_city c
      ON c.city_id = o.city_id

    LEFT JOIN states s
      ON s.state_code = o.state_code

    WHERE
      o.area_level = 'city'
      AND o.crime_category = $1
      AND ($2::integer IS NULL OR o.source_year = $2)
      AND ($3::text IS NULL OR o.city_id = $3)
      AND ($4::integer IS NULL OR o.state_code = $4)

    ORDER BY
      o.source_year,
      c.city_name
    `,
    [
      CRIME_CATEGORY,
      year,
      cityId,
      stateCode,
    ]
  );

  const records = result.rows.map((row) => ({
    id: row.id,

    cityId: row.city_id,
    cityName: row.city_name || row.area_name,

    stateCode: row.state_code,
    stateName: row.state_name,

    year: row.source_year,
    crimeCategory: row.crime_category,
    crimeCount: toNumber(row.crime_count),

    population: toNumber(row.population),
    populationReference: "2011 Census",

    crimeRate: toNumber(row.crime_rate),

    intensityScore: toNumber(row.intensity_score),

    chargesheetingRate: toNumber(
      row.chargesheeting_rate
    ),

    source: {
      agency: row.source_agency,
      dataset: row.source_dataset,
      url: row.source_url,
    },

    geographyLevel: "city",

    limitations: [
      "Statistics represent the entire city, not individual localities.",
      "Population values use the 2011 Census reference.",
      "Crime rates and intensity scores are unavailable for some years.",
    ],
  }));

  return {
    recordCount: records.length,
    filters: {
      year,
      cityId,
      stateCode,
      crimeCategory: CRIME_CATEGORY,
    },
    records,
  };
}

/*
 * Retrieve historical statistics for one city.
 *
 * A 2021–2023 trend is calculated only when all three
 * historical years are available.
 *
 * 2024 remains a separate observation because the
 * current dataset does not provide matching 2021–2024
 * coverage for the same cities.
 */
export async function getOfficialCrimeCityTrend(cityId) {
  if (
    typeof cityId !== "string" ||
    cityId.trim().length === 0
  ) {
    throw new Error("A valid city ID is required.");
  }

  const result = await query(
    `
    SELECT
      o.source_year,
      o.area_name,
      o.crime_category,
      o.crime_count,
      o.population,
      o.crime_rate,
      o.intensity_score,
      o.chargesheeting_rate,
      o.source_agency,
      o.source_dataset,
      o.source_url,

      c.city_id,
      c.city_name,

      s.state_code,
      s.state_name_english AS state_name

    FROM official_crime_areas o

    JOIN locations_city c
      ON c.city_id = o.city_id

    LEFT JOIN states s
      ON s.state_code = o.state_code

    WHERE
      o.city_id = $1
      AND o.area_level = 'city'
      AND o.crime_category = $2
      AND o.source_year BETWEEN 2021 AND 2024

    ORDER BY o.source_year
    `,
    [cityId.trim(), CRIME_CATEGORY]
  );

  if (result.rows.length === 0) {
    return {
      cityId: cityId.trim(),
      available: false,
      message: "No official crime records are available for this city.",
      records: [],
    };
  }

  const rows = result.rows;

  const records = rows.map((row) => ({
    year: row.source_year,
    crimeCount: toNumber(row.crime_count),
    population: toNumber(row.population),
    crimeRate: toNumber(row.crime_rate),
    intensityScore: toNumber(row.intensity_score),
    chargesheetingRate: toNumber(
      row.chargesheeting_rate
    ),

    source: {
      agency: row.source_agency,
      dataset: row.source_dataset,
      url: row.source_url,
    },
  }));

  const historicalRecords = records.filter(
    (record) =>
      HISTORICAL_YEARS.includes(record.year)
  );

  const hasCompleteHistoricalCoverage =
    HISTORICAL_YEARS.every((year) =>
      historicalRecords.some(
        (record) => record.year === year
      )
    );

  let historicalTrend = null;

  if (hasCompleteHistoricalCoverage) {
    const first = historicalRecords[0];
    const last = historicalRecords[
      historicalRecords.length - 1
    ];

    historicalTrend = {
      period: "2021–2023",
      coverageComplete: true,

      firstYear: first.year,
      lastYear: last.year,

      crimeCountChange: calculatePercentageChange(
        first.crimeCount,
        last.crimeCount
      ),

      crimeRateChange: calculatePercentageChange(
        first.crimeRate,
        last.crimeRate
      ),

      note:
        "Percentage changes compare the first and last available observations. Crime rates are source-reported and may be unavailable.",
    };
  }

  const record2024 = records.find(
    (record) => record.year === 2024
  );

  return {
    available: true,

    city: {
      cityId: rows[0].city_id,
      cityName: rows[0].city_name,
      stateCode: rows[0].state_code,
      stateName: rows[0].state_name,
    },

    crimeCategory: CRIME_CATEGORY,

    historicalTrend,

    currentYearObservation: record2024 || null,

    records,

    coverage: {
      availableYears: records.map(
        (record) => record.year
      ),

      historical2021To2023:
        hasCompleteHistoricalCoverage,

      fourYearTrendAvailable: false,
    },

    limitations: [
      "Official statistics are city-level, not locality-level.",
      "The current 2024 dataset has different city coverage from 2021–2023.",
      "A four-year trend cannot currently be established.",
      "Population uses a 2011 Census reference.",
      "Intensity scores are normalized separately within each source year.",
      "A missing record does not indicate low crime risk.",
    ],
  };
}

/*
 * Report the available NCRB dataset coverage.
 */

/*
 * Report the available NCRB dataset coverage.
 *
 * Complete historical coverage means a city has records
 * for every year from 2021 through 2023.
 */
export async function getOfficialCrimeCoverage() {
  const result = await query(
    `
    SELECT
      source_year,
      area_level,
      crime_category,

      COUNT(*) AS total_records,

      COUNT(DISTINCT city_id) AS mapped_cities,

      COUNT(DISTINCT state_code) AS mapped_states,

      COUNT(crime_rate) AS records_with_crime_rate,

      COUNT(intensity_score) AS records_with_intensity_score,

      COUNT(source_url) AS records_with_source_url

    FROM official_crime_areas

    WHERE
      area_level = 'city'
      AND crime_category = $1
      AND source_year BETWEEN 2021 AND 2024

    GROUP BY
      source_year,
      area_level,
      crime_category

    ORDER BY source_year
    `,
    [CRIME_CATEGORY]
  );

  const historicalCoverageResult = await query(
    `
    SELECT COUNT(*) AS complete_city_count
    FROM (
      SELECT city_id

      FROM official_crime_areas

      WHERE
        area_level = 'city'
        AND crime_category = $1
        AND source_year = ANY($2::integer[])

      GROUP BY city_id

      HAVING COUNT(DISTINCT source_year) = $3
    ) AS complete_historical_cities
    `,
    [
      CRIME_CATEGORY,
      HISTORICAL_YEARS,
      HISTORICAL_YEARS.length,
    ]
  );

  const years = result.rows.map((row) => ({
    year: row.source_year,

    totalRecords: Number(row.total_records),

    mappedCities: Number(row.mapped_cities),

    mappedStates: Number(row.mapped_states),

    recordsWithCrimeRate: Number(
      row.records_with_crime_rate
    ),

    recordsWithIntensityScore: Number(
      row.records_with_intensity_score
    ),

    recordsWithSourceUrl: Number(
      row.records_with_source_url
    ),
  }));

  return {
    sourceAgency: "National Crime Records Bureau (NCRB)",

    crimeCategory: CRIME_CATEGORY,

    geographyLevel: "city",

    years,

    historicalCoverage: {
      years: HISTORICAL_YEARS,

      completeCityCount: Number(
        historicalCoverageResult.rows[0].complete_city_count
      ),
    },

    limitations: [
      "Coverage is limited to the cities present in the source datasets.",
      "2024 contains fewer cities than 2021–2023.",
      "Only Crime Against Women (IPC+SLL) is currently represented.",
      "These records must not be interpreted as locality-level crime data.",
    ],
  };
}
