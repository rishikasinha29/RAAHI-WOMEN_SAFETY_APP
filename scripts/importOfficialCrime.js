
import "dotenv/config"
import fs from "fs"
import path from "path"
import XLSX from "xlsx"
import { fileURLToPath } from "url"
import { pool, closeDatabase } from "../server/db.js"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const EXCEL_FILE = path.join(
  __dirname,
  "..",
  "data",
  "table_3b.1.xlsx"
)

const NOMINATIM_URL =
  process.env.NOMINATIM_URL ||
  "https://nominatim.openstreetmap.org"

const SOURCE_AGENCY =
  "National Crime Records Bureau (NCRB)"

const SOURCE_DATASET =
  "Crime in India 2024 - Table 3B.1"

const SOURCE_YEAR = 2024

const CRIME_CATEGORY =
  "Crime Against Women (IPC+SLL)"

const SOURCE_URL =
  "https://data.opencity.in/dataset/crime-in-india-2024"

function sleep(ms) {
  return new Promise((resolve) =>
    setTimeout(resolve, ms)
  )
}

function cleanCityName(value) {
  if (value === null || value === undefined) {
    return ""
  }

  return String(value)
    .replace(/\s*\([^)]*\)\s*$/, "")
    .trim()
}

function resolveLookupCityName(rawCity) {
  const cleaned = cleanCityName(rawCity)

  // Explicit alias used by the existing city master.
  if (cleaned.toLowerCase() === "delhi city") {
    return "Delhi"
  }

  return cleaned
}

function parseNumber(value, fieldName, options = {}) {
  if (
    value === null ||
    value === undefined ||
    String(value).trim() === ""
  ) {
    if (options.required) {
      throw new Error(
        `${fieldName} is missing.`
      )
    }

    return null
  }

  const parsed = Number(
    String(value).replace(/,/g, "").trim()
  )

  if (!Number.isFinite(parsed)) {
    throw new Error(
      `Invalid ${fieldName}: ${value}`
    )
  }

  if (options.minimum !== undefined &&
      parsed < options.minimum) {
    throw new Error(
      `${fieldName} cannot be less than ${options.minimum}.`
    )
  }

  if (options.integer && !Number.isInteger(parsed)) {
    throw new Error(
      `${fieldName} must be an integer.`
    )
  }

  return parsed
}

function calculateIntensityScore(rate, maxRate) {
  if (
    !Number.isFinite(rate) ||
    !Number.isFinite(maxRate) ||
    maxRate <= 0
  ) {
    return null
  }

  return Number(
    ((rate / maxRate) * 100).toFixed(2)
  )
}

function extractExpectedState(rawCity) {
  const match = String(rawCity).match(/\(([^)]+)\)/)

  return match
    ? match[1].trim()
    : null
}

async function geocodeCity(cityName) {
  const url =
    `${NOMINATIM_URL}/search` +
    `?format=jsonv2` +
    `&limit=1` +
    `&countrycodes=in` +
    `&q=${encodeURIComponent(cityName + ", India")}`

  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "ANZEN-Women-Safety-App/1.0"
    }
  })

  if (!response.ok) {
    throw new Error(
      `Geocoding failed for ${cityName}: HTTP ${response.status}`
    )
  }

  const results = await response.json()

  if (
    !Array.isArray(results) ||
    results.length === 0
  ) {
    throw new Error(
      `No geocoding result found for ${cityName}`
    )
  }

  const latitude = Number(results[0].lat)
  const longitude = Number(results[0].lon)

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error(
      `Invalid coordinates returned for ${cityName}`
    )
  }

  return (
    `SRID=4326;POINT(${longitude} ${latitude})`
  )
}

async function loadCityMappings() {
  const result = await pool.query(`
    SELECT
      c.city_id,
      c.city_name,
      c.state_code,
      s.state_name_english
    FROM locations_city c
    INNER JOIN states s
      ON s.state_code = c.state_code
    ORDER BY c.city_name
  `)

  return result.rows
}

function resolveCityMapping(
  rawCity,
  cityMappings
) {
  const lookupName =
    resolveLookupCityName(rawCity)

  const matches = cityMappings.filter(
    (city) =>
      city.city_name.trim().toLowerCase() ===
      lookupName.trim().toLowerCase()
  )

  if (matches.length === 0) {
    throw new Error(
      `No city mapping found for source city: ${rawCity}`
    )
  }

  if (matches.length !== 1) {
    throw new Error(
      `Ambiguous city mapping for ${rawCity}: ${matches.length} matches found.`
    )
  }

  const mapping = matches[0]

  const expectedState =
    extractExpectedState(rawCity)

  if (
    expectedState &&
    mapping.state_name_english.trim().toLowerCase() !==
      expectedState.trim().toLowerCase()
  ) {
    throw new Error(
      `State mismatch for ${rawCity}. ` +
      `Excel state: ${expectedState}; ` +
      `database state: ${mapping.state_name_english}`
    )
  }

  return mapping
}

function readAndValidateWorkbook() {
  if (!fs.existsSync(EXCEL_FILE)) {
    throw new Error(
      `Excel file not found:\n${EXCEL_FILE}`
    )
  }

  console.log(
    `Reading: ${EXCEL_FILE}`
  )

  const workbook = XLSX.readFile(EXCEL_FILE)

  const sheet =
    workbook.Sheets["Table 3B.1"]

  if (!sheet) {
    throw new Error(
      'Sheet "Table 3B.1" was not found.'
    )
  }

  const rows =
    XLSX.utils.sheet_to_json(sheet, {
      range: 1,
      defval: null
    })

  const sourceRows = rows.filter(
    (row) =>
      row.City &&
      String(row.City).trim() !== "TOTAL CITIES"
  )

  if (sourceRows.length === 0) {
    throw new Error(
      "No city records found in Table 3B.1."
    )
  }

  const seenCities = new Set()

  const records = sourceRows.map((row) => {
    const rawCity = String(row.City).trim()

    const areaName = cleanCityName(rawCity)

    if (!areaName) {
      throw new Error(
        `Invalid city name in workbook: ${rawCity}`
      )
    }

    const uniqueKey = areaName.toLowerCase()

    if (seenCities.has(uniqueKey)) {
      throw new Error(
        `Duplicate city found in workbook: ${rawCity}`
      )
    }

    seenCities.add(uniqueKey)

    const crimeCount = parseNumber(
      row[2024],
      `${rawCity} - 2024 cases`,
      {
        required: true,
        minimum: 0,
        integer: true
      }
    )

    const populationLakhs = parseNumber(
      row[
        "Actual Population (in Lakhs) (2011)"
      ],
      `${rawCity} - population`,
      {
        minimum: 0
      }
    )

    const crimeRate = parseNumber(
      row[
        "Rate of Total Crime against Women (2024)"
      ],
      `${rawCity} - crime rate`,
      {
        minimum: 0
      }
    )

    const chargesheetingRate = parseNumber(
      row[
        "Chargesheeting Rate (2024)"
      ],
      `${rawCity} - chargesheeting rate`,
      {
        minimum: 0
      }
    )

    if (
      chargesheetingRate !== null &&
      chargesheetingRate > 100
    ) {
      throw new Error(
        `Invalid chargesheeting rate for ${rawCity}: ${chargesheetingRate}`
      )
    }

    return {
      rawCity,
      areaName,
      crimeCount,
      population: populationLakhs === null
        ? null
        : populationLakhs * 100000,
      crimeRate,
      chargesheetingRate,
      stateName: extractExpectedState(rawCity)
    }
  })

  return records
}

async function prepareRecords(records) {
  console.log(
    "\nValidating city and state mappings..."
  )

  const cityMappings =
    await loadCityMappings()

  const maxRate = Math.max(
    ...records
      .map((record) => record.crimeRate)
      .filter(Number.isFinite)
  )

  const preparedRecords = []

  for (const record of records) {
    const mapping = resolveCityMapping(
      record.rawCity,
      cityMappings
    )

    const existing = await pool.query(
      `
      SELECT
        ST_AsEWKT(geom) AS geometry
      FROM official_crime_areas
      WHERE source_dataset = $1
        AND source_year = $2
        AND area_level = 'city'
        AND area_name = $3
        AND crime_category = $4
      `,
      [
        SOURCE_DATASET,
        SOURCE_YEAR,
        record.areaName,
        CRIME_CATEGORY
      ]
    )

    let geometry

    if (existing.rows.length > 1) {
      throw new Error(
        `Multiple existing records found for ${record.areaName}.`
      )
    }

    if (
      existing.rows.length === 1 &&
      existing.rows[0].geometry
    ) {
      // Preserve the existing geometry.
      geometry = existing.rows[0].geometry

      console.log(
        `Existing geometry preserved: ${record.rawCity}`
      )
    } else {
      console.log(
        `Geocoding new city: ${record.rawCity}`
      )

      geometry = await geocodeCity(
        mapping.city_name
      )

      await sleep(1100)
    }

    preparedRecords.push({
      ...record,
      cityId: mapping.city_id,
      stateCode: mapping.state_code,
      intensityScore: calculateIntensityScore(
        record.crimeRate,
        maxRate
      ),
      geometry
    })

    console.log(
      `Validated: ${record.rawCity} -> ` +
      `${mapping.city_name}, ` +
      `${mapping.state_name_english}`
    )
  }

  return preparedRecords
}

async function importRecords(records) {
  const client = await pool.connect()

  let transactionStarted = false

  try {
    await client.query("BEGIN")
    transactionStarted = true

    console.log(
      "\nDatabase transaction started."
    )

    let importedCount = 0
    let updatedCount = 0

    for (const record of records) {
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
          $5,
          $6,
          $7,
          $8,
          $9,
          $10,
          $11,
          ST_GeomFromEWKT($12),
          $13,
          $14,
          $15,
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
          crime_count = EXCLUDED.crime_count,
          population = EXCLUDED.population,
          crime_rate = EXCLUDED.crime_rate,
          intensity_score = EXCLUDED.intensity_score,
          chargesheeting_rate = EXCLUDED.chargesheeting_rate,
          source_url = COALESCE(
            official_crime_areas.source_url,
            EXCLUDED.source_url
          ),
          geom = COALESCE(
            official_crime_areas.geom,
            EXCLUDED.geom
          ),
          updated_at = NOW()
        RETURNING (xmax = 0) AS inserted
        `,
        [
          SOURCE_AGENCY,
          SOURCE_DATASET,
          SOURCE_YEAR,
          record.areaName,
          record.stateName,
          CRIME_CATEGORY,
          record.crimeCount,
          record.population,
          record.crimeRate,
          record.intensityScore,
          SOURCE_URL,
          record.geometry,
          record.chargesheetingRate,
          record.cityId,
          record.stateCode
        ]
      )

      if (result.rows[0].inserted) {
        importedCount++
      } else {
        updatedCount++
      }

      console.log(
        `Processed ${record.rawCity}: ` +
        `${record.crimeCount} cases`
      )
    }

    await client.query("COMMIT")
    transactionStarted = false

    console.log(
      "\nDatabase transaction committed successfully."
    )

    console.log(
      `New records inserted: ${importedCount}`
    )

    console.log(
      `Existing records updated: ${updatedCount}`
    )

    console.log(
      `Total records processed: ${records.length}`
    )
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK")

        console.error(
          "\nTransaction rolled back successfully."
        )
      } catch (rollbackError) {
        console.error(
          "Rollback failed:",
          rollbackError
        )
      }
    }

    throw error
  } finally {
    client.release()
  }
}

async function main() {
  console.log(
    "Starting official NCRB crime data import..."
  )

  const records =
    readAndValidateWorkbook()

  console.log(
    `\nFound ${records.length} city records.`
  )

  const preparedRecords =
    await prepareRecords(records)

  console.log(
    "\nAll city and state mappings validated."
  )

  console.log(
    "All geometries prepared."
  )

  await importRecords(preparedRecords)

  console.log(
    "\nOfficial crime import completed successfully."
  )
}

main()
  .catch(async (error) => {
    console.error(
      "\nOfficial crime import failed:"
    )

    console.error(error)

    process.exitCode = 1
  })
  .finally(async () => {
    try {
      await closeDatabase()
    } catch (error) {
      console.error(
        "Database connection cleanup failed:",
        error
      )

      process.exitCode = 1
    }
  })
