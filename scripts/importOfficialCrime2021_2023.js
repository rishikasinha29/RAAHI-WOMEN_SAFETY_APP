
import "dotenv/config";
import fs from "fs";
import path from "path";
import XLSX from "xlsx";
import { fileURLToPath } from "url";
import { pool, closeDatabase } from "../server/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EXCEL_FILE = path.join(
  __dirname,
  "..",
  "data",
  "ncrb_crime_against_women_2021_2023.xlsx"
);

const NOMINATIM_URL = (
  process.env.NOMINATIM_URL ||
  "https://nominatim.openstreetmap.org"
).replace(/\/+$/, "");

const SOURCE_AGENCY =
  "National Crime Records Bureau (NCRB)";

const SOURCE_DATASET =
  "Crime in India 2023 - Table 3B.1";

const CRIME_CATEGORY =
  "Crime Against Women (IPC+SLL)";

const SOURCE_URL = null;

const YEARS = [2021, 2022, 2023];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanCityName(value) {
  return String(value ?? "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .trim();
}

function normalizeHeader(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseNumber(value, fieldName, city, allowNull = true) {
  if (
    value === null ||
    value === undefined ||
    String(value).trim() === ""
  ) {
    if (allowNull) return null;

    throw new Error(
      `Missing ${fieldName} for ${city}.`
    );
  }

  const parsed = Number(
    String(value).replace(/,/g, "").trim()
  );

  if (!Number.isFinite(parsed)) {
    throw new Error(
      `Invalid ${fieldName} for ${city}: ${value}`
    );
  }

  return parsed;
}

function calculateIntensityScore(rate, maxRate) {
  if (
    !Number.isFinite(rate) ||
    !Number.isFinite(maxRate) ||
    maxRate <= 0
  ) {
    return null;
  }

  return Number(
    ((rate / maxRate) * 100).toFixed(2)
  );
}

function findHeaderRow(rows) {
  return rows.findIndex((row) => {
    if (!Array.isArray(row)) return false;

    const headers = row.map(normalizeHeader);

    return (
      headers.includes("City") &&
      headers.includes("2021") &&
      headers.includes("2022") &&
      headers.includes("2023")
    );
  });
}

async function geocodeCity(cityName) {
  const geocodingNames = {
    "Durg-Bhilainagar":
      "Bhilai, Chhattisgarh, India",

    Vishakhapatnam:
      "Visakhapatnam, Andhra Pradesh, India"
  };

  const searchName =
    geocodingNames[cityName] ||
    `${cityName}, India`;

  const url =
    `${NOMINATIM_URL}/search` +
    `?format=jsonv2` +
    `&limit=1` +
    `&countrycodes=in` +
    `&q=${encodeURIComponent(searchName)}`;

  const response = await fetch(url, {
    headers: {
      "User-Agent": "ANZEN-Women-Safety-App/1.0"
    }
  });

  if (!response.ok) {
    throw new Error(
      `Geocoding failed for ${cityName}: HTTP ${response.status}`
    );
  }

  const results = await response.json();

  if (!Array.isArray(results) || results.length === 0) {
    throw new Error(
      `No geocoding result found for ${cityName}.`
    );
  }

  const latitude = Number(results[0].lat);
  const longitude = Number(results[0].lon);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error(
      `Invalid coordinates returned for ${cityName}.`
    );
  }

  return {
    latitude,
    longitude
  };
}

async function readSourceRecords() {
  if (!fs.existsSync(EXCEL_FILE)) {
    throw new Error(
      `Excel file not found: ${EXCEL_FILE}`
    );
  }

  console.log(`Reading: ${EXCEL_FILE}`);

  const workbook = XLSX.readFile(EXCEL_FILE);
  const sheetName = workbook.SheetNames[0];

  if (!sheetName) {
    throw new Error("No worksheet found in Excel file.");
  }

  console.log(`Using worksheet: ${sheetName}`);

  const sheet = workbook.Sheets[sheetName];

  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: null
  });

  const headerIndex = findHeaderRow(rows);

  if (headerIndex === -1) {
    throw new Error("Could not find the table header row.");
  }

  const header = rows[headerIndex].map(normalizeHeader);

  const indexes = {
    city: header.indexOf("City"),
    year2021: header.indexOf("2021"),
    year2022: header.indexOf("2022"),
    year2023: header.indexOf("2023"),

    population: header.findIndex((value) =>
      value.startsWith("Actual Population (in Lakhs)")
    ),

    rate: header.findIndex((value) =>
      value.includes(
        "Rate of Total Crime against Women (2023)"
      )
    ),

    chargesheeting: header.findIndex((value) =>
      value
        .replace(/\s+/g, "")
        .toLowerCase()
        .includes("chargesheetingrate(2023)")
    )
  };

  for (const [name, index] of Object.entries(indexes)) {
    if (index === -1) {
      throw new Error(
        `Required Excel column not found: ${name}`
      );
    }
  }

  console.log("Detected column indexes:", indexes);

  const records = [];

  for (
    let i = headerIndex + 1;
    i < rows.length;
    i++
  ) {
    const row = rows[i];

    if (!Array.isArray(row)) continue;

    const sourceCityName = String(
      row[indexes.city] ?? ""
    ).trim();

    if (!sourceCityName) continue;

    if (sourceCityName.toUpperCase().includes("TOTAL")) {
      continue;
    }

    if (/^\[\d+\]$/.test(sourceCityName)) {
      continue;
    }

    const city = cleanCityName(sourceCityName);

    if (!city) continue;

    const cases = {
      2021: parseNumber(
        row[indexes.year2021],
        "2021 crime count",
        city,
        false
      ),

      2022: parseNumber(
        row[indexes.year2022],
        "2022 crime count",
        city,
        false
      ),

      2023: parseNumber(
        row[indexes.year2023],
        "2023 crime count",
        city,
        false
      )
    };

    for (const year of YEARS) {
      if (
        !Number.isInteger(cases[year]) ||
        cases[year] < 0
      ) {
        throw new Error(
          `Invalid ${year} crime count for ${city}: ${cases[year]}`
        );
      }
    }

    const populationLakhs = parseNumber(
      row[indexes.population],
      "2011 population",
      city,
      false
    );

    if (populationLakhs <= 0) {
      throw new Error(
        `Invalid population for ${city}.`
      );
    }

    const crimeRate2023 = parseNumber(
      row[indexes.rate],
      "2023 crime rate",
      city
    );

    const chargesheetingRate2023 = parseNumber(
      row[indexes.chargesheeting],
      "2023 chargesheeting rate",
      city
    );

    if (
      crimeRate2023 !== null &&
      crimeRate2023 < 0
    ) {
      throw new Error(
        `Negative crime rate for ${city}.`
      );
    }

    if (
      chargesheetingRate2023 !== null &&
      (
        chargesheetingRate2023 < 0 ||
        chargesheetingRate2023 > 100
      )
    ) {
      throw new Error(
        `Invalid chargesheeting rate for ${city}.`
      );
    }

    records.push({
      city,
      sourceCityName,
      cases,
      population: populationLakhs * 100000,
      crimeRate2023,
      chargesheetingRate2023
    });
  }

  if (records.length === 0) {
    throw new Error("No city records found.");
  }

  const cityNames = records.map((record) => record.city);

  if (new Set(cityNames).size !== cityNames.length) {
    throw new Error(
      "Duplicate city names detected in the source workbook."
    );
  }

  console.log(`Found ${records.length} source cities.`);
  console.log(
    `Expected city-year records: ${records.length * YEARS.length}`
  );

  return records;
}

async function resolveCityMappings(records) {
  console.log("\nValidating city and state mappings...");

  const cityNames = records.map((record) =>
    record.city.toLowerCase()
  );

  const result = await pool.query(
    `
    SELECT
      c.city_id,
      c.city_name,
      c.state_code,
      s.state_name_english AS official_state
    FROM locations_city c
    JOIN states s
      ON s.state_code = c.state_code
    WHERE LOWER(TRIM(c.city_name)) = ANY($1::text[])
    `,
    [cityNames]
  );

  const mappingsByName = new Map();

  for (const row of result.rows) {
    const key = row.city_name.toLowerCase();

    if (!mappingsByName.has(key)) {
      mappingsByName.set(key, []);
    }

    mappingsByName.get(key).push(row);
  }

  const mappings = new Map();

  for (const record of records) {
    const matches = mappingsByName.get(
      record.city.toLowerCase()
    ) || [];

    if (matches.length !== 1) {
      throw new Error(
        `Expected exactly one city mapping for ${record.city}; found ${matches.length}.`
      );
    }

    const mapping = matches[0];

    if (!mapping.city_id || !mapping.state_code) {
      throw new Error(
        `Incomplete geography mapping for ${record.city}.`
      );
    }

    mappings.set(record.city, mapping);

    console.log(
      `  ${record.city} -> ${mapping.city_id}, ${mapping.official_state}`
    );
  }

  if (mappings.size !== records.length) {
    throw new Error(
      "Not all source cities have valid geography mappings."
    );
  }

  console.log("All city and state mappings validated.");

  return mappings;
}

async function loadExistingGeometries() {
  console.log("\nChecking existing city geometries...");

  const result = await pool.query(
    `
    SELECT DISTINCT ON (area_name)
      area_name,
      ST_AsEWKT(geom) AS geometry
    FROM official_crime_areas
    WHERE source_dataset = $1
      AND source_year BETWEEN 2021 AND 2023
      AND area_level = 'city'
      AND crime_category = $2
      AND geom IS NOT NULL
    ORDER BY area_name, source_year DESC
    `,
    [
      SOURCE_DATASET,
      CRIME_CATEGORY
    ]
  );

  const geometries = new Map();

  for (const row of result.rows) {
    geometries.set(row.area_name, row.geometry);
  }

  console.log(
    `Existing city geometries available: ${geometries.size}`
  );

  return geometries;
}

async function prepareGeometries(records, existingGeometries) {
  console.log("\nPreparing geometries...");

  const geometries = new Map();
  let preserved = 0;
  let geocoded = 0;

  for (const record of records) {
    const city = record.city;

    const existingGeometry =
      existingGeometries.get(city);

    if (existingGeometry) {
      geometries.set(city, existingGeometry);
      preserved++;

      console.log(
        `  Preserved existing geometry: ${city}`
      );

      continue;
    }

    console.log(
      `  No existing geometry for ${city}; geocoding...`
    );

    const coordinates = await geocodeCity(city);

    const geometry =
      `SRID=4326;POINT(${coordinates.longitude} ${coordinates.latitude})`;

    geometries.set(city, geometry);
    geocoded++;

    await sleep(1100);
  }

  console.log("\nGeometry preparation completed.");
  console.log(`Preserved geometries: ${preserved}`);
  console.log(`Newly geocoded cities: ${geocoded}`);

  return geometries;
}

async function importRecords(
  records,
  mappings,
  geometries
) {
  const client = await pool.connect();

  let inserted = 0;
  let updated = 0;
  let processed = 0;

  try {
    await client.query("BEGIN");

    console.log("\nDatabase transaction started.");

    const validRates = records
      .map((record) => record.crimeRate2023)
      .filter(Number.isFinite);

    const maxRate2023 =
      validRates.length > 0
        ? Math.max(...validRates)
        : null;

    for (const record of records) {
      const mapping = mappings.get(record.city);
      const geometry = geometries.get(record.city);

      if (!geometry) {
        throw new Error(
          `Geometry unavailable for ${record.city}.`
        );
      }

      const intensityScore = calculateIntensityScore(
        record.crimeRate2023,
        maxRate2023
      );

      const yearlyRecords = [
        {
          year: 2021,
          crimeCount: record.cases[2021],
          crimeRate: null,
          chargesheetingRate: null,
          intensityScore: null
        },
        {
          year: 2022,
          crimeCount: record.cases[2022],
          crimeRate: null,
          chargesheetingRate: null,
          intensityScore: null
        },
        {
          year: 2023,
          crimeCount: record.cases[2023],
          crimeRate: record.crimeRate2023,
          chargesheetingRate:
            record.chargesheetingRate2023,
          intensityScore
        }
      ];

      console.log(`\nProcessing ${record.city}...`);

      for (const yearly of yearlyRecords) {
        const result = await client.query(
          `
          INSERT INTO official_crime_areas (
            source_agency,
            source_dataset,
            source_year,
            area_level,
            area_name,
            state_name,
            crime_category,
            crime_count,
            population,
            crime_rate,
            intensity_score,
            source_url,
            geom,
            chargesheeting_rate,
            city_id,
            state_code,
            updated_at
          )
          VALUES (
            $1,
            $2,
            $3,
            'city',
            $4,
            NULL,
            $5,
            $6,
            $7,
            $8,
            $9,
            $10,
            ST_GeomFromEWKT($11),
            $12,
            $13,
            $14,
            NOW()
          )
          ON CONFLICT (
            source_dataset,
            source_year,
            area_level,
            area_name,
            crime_category
          )
          DO UPDATE SET
            crime_count =
              EXCLUDED.crime_count,

            population =
              COALESCE(
                EXCLUDED.population,
                official_crime_areas.population
              ),

            crime_rate =
              COALESCE(
                EXCLUDED.crime_rate,
                official_crime_areas.crime_rate
              ),

            intensity_score =
              COALESCE(
                EXCLUDED.intensity_score,
                official_crime_areas.intensity_score
              ),

            source_url =
              COALESCE(
                EXCLUDED.source_url,
                official_crime_areas.source_url
              ),

            geom =
              COALESCE(
                official_crime_areas.geom,
                EXCLUDED.geom
              ),

            chargesheeting_rate =
              COALESCE(
                EXCLUDED.chargesheeting_rate,
                official_crime_areas.chargesheeting_rate
              ),

            city_id = EXCLUDED.city_id,
            state_code = EXCLUDED.state_code,
            updated_at = NOW()

          RETURNING (xmax = 0) AS inserted
          `,
          [
            SOURCE_AGENCY,
            SOURCE_DATASET,
            yearly.year,
            record.sourceCityName,
            CRIME_CATEGORY,
            yearly.crimeCount,
            record.population,
            yearly.crimeRate,
            yearly.intensityScore,
            SOURCE_URL,
            geometry,
            yearly.chargesheetingRate,
            mapping.city_id,
            mapping.state_code
          ]
        );

        if (result.rows[0].inserted) {
          inserted++;
        } else {
          updated++;
        }

        processed++;

        console.log(
          `  ${yearly.year}: ${yearly.crimeCount} cases`
        );
      }
    }

    const expectedRecords =
      records.length * YEARS.length;

    if (processed !== expectedRecords) {
      throw new Error(
        `Record count mismatch: expected ${expectedRecords}, processed ${processed}.`
      );
    }

    await client.query("COMMIT");

    console.log("\nDatabase transaction committed successfully.");
    console.log(`New records inserted: ${inserted}`);
    console.log(`Existing records updated: ${updated}`);
    console.log(`Total records processed: ${processed}`);

  } catch (error) {
    await client.query("ROLLBACK");

    console.error(
      "\nTransaction rolled back. No partial import was committed."
    );

    throw error;

  } finally {
    client.release();
  }
}

async function main() {
  console.log(
    "Starting historical NCRB crime data import..."
  );

  const records = await readSourceRecords();

  const mappings = await resolveCityMappings(records);

  const existingGeometries =
    await loadExistingGeometries();

  const geometries = await prepareGeometries(
    records,
    existingGeometries
  );

  await importRecords(
    records,
    mappings,
    geometries
  );

  console.log(
    "\nHistorical official crime import completed successfully."
  );
}

main()
  .catch((error) => {
    console.error("\nOfficial crime import failed:");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await closeDatabase();
    } catch (error) {
      console.error(
        "Database connection cleanup failed:",
        error.message
      );

      process.exitCode = 1;
    }
  });
