import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool, closeDatabase } from "../server/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const STATES_FILE = path.join(
  __dirname, "..", "data", "LGD_States_Dataset.csv"
);

const DISTRICTS_FILE = path.join(
  __dirname, "..", "data", "LGD_Districts_Dataset.csv"
);

const SOURCE_NAME = "Local Government Directory (LGD)";

// RFC-4180-style CSV reader. Preserves UTF-8 and leading zeroes.
function parseCSV(filePath) {
  const content = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < content.length; i++) {
    const char = content[i];

    if (quoted) {
      if (char === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      if (field.length !== 0) {
        throw new Error(`Unexpected quote in ${path.basename(filePath)}.`);
      }
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && content[i + 1] === "\n") i++;
      row.push(field);
      field = "";

      if (row.some((value) => value.trim() !== "")) {
        rows.push(row);
      }
      row = [];
    } else {
      field += char;
    }
  }

  if (quoted) {
    throw new Error(`Unclosed quoted field in ${path.basename(filePath)}.`);
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((value) => value.trim() !== "")) rows.push(row);
  }

  if (rows.length < 2) {
    throw new Error(`${path.basename(filePath)} contains no data rows.`);
  }

  const headers = rows[0].map((value) => value.trim());

  if (new Set(headers).size !== headers.length) {
    throw new Error(`Duplicate CSV headers in ${path.basename(filePath)}.`);
  }

  return rows.slice(1).map((values, index) => {
    if (values.length !== headers.length) {
      throw new Error(
        `Invalid column count in ${path.basename(filePath)}, data row ${index + 2}.`
      );
    }

    return Object.fromEntries(
      headers.map((header, column) => [header, values[column].trim()])
    );
  });
}

function required(row, field, fileName) {
  const value = row[field];

  if (value === undefined || value === "") {
    throw new Error(`Missing ${field} in ${fileName}.`);
  }

  return value;
}

function integerCode(value, field, fileName) {
  const text = required({ [field]: value }, field, fileName);

  if (!/^\d+$/.test(text)) {
    throw new Error(`Invalid ${field} value "${text}" in ${fileName}.`);
  }

  const number = Number(text);

  if (!Number.isSafeInteger(number)) {
    throw new Error(`Unsafe integer for ${field}: ${text}.`);
  }

  return number;
}

function validateUnique(records, keyFn, description) {
  const seen = new Set();

  for (const record of records) {
    const key = keyFn(record);

    if (seen.has(key)) {
      throw new Error(`Duplicate ${description}: ${key}.`);
    }

    seen.add(key);
  }
}

async function main() {
  let client;

  try {
    if (!fs.existsSync(STATES_FILE)) {
      throw new Error(`States CSV not found: ${STATES_FILE}`);
    }

    if (!fs.existsSync(DISTRICTS_FILE)) {
      throw new Error(`Districts CSV not found: ${DISTRICTS_FILE}`);
    }

    console.log("Reading LGD CSV files...");

    const states = parseCSV(STATES_FILE);
    const districts = parseCSV(DISTRICTS_FILE);

    const stateHeaders = [
      "state_code",
      "state_name_english",
      "state_name_local",
      "state_census2011_code",
      "state_or_ut",
      "last_updated",
    ];

    const districtHeaders = [
      "state_code",
      "state_name_english",
      "district_code",
      "district_name_english",
      "district_name_local",
      "district_census2011_code",
    ];

    for (const header of stateHeaders) {
      if (!Object.hasOwn(states[0], header)) {
        throw new Error(`Missing states CSV column: ${header}`);
      }
    }

    for (const header of districtHeaders) {
      if (!Object.hasOwn(districts[0], header)) {
        throw new Error(`Missing districts CSV column: ${header}`);
      }
    }

    const stateMap = new Map();

    const normalizedStates = states.map((row) => {
      const stateCode = integerCode(
        row.state_code, "state_code", "states CSV"
      );

      const name = required(
        row, "state_name_english", "states CSV"
      );

      if (!["S", "U"].includes(row.state_or_ut)) {
        throw new Error(`Invalid state_or_ut for ${name}.`);
      }

      if (
        row.last_updated &&
        !/^\d{4}-\d{2}-\d{2}$/.test(row.last_updated)
      ) {
        throw new Error(`Invalid last_updated date for ${name}.`);
      }

      const record = {
        stateCode,
        name,
        localName: row.state_name_local || null,
        censusCode: row.state_census2011_code || null,
        type: row.state_or_ut,
        lastUpdated: row.last_updated || null,
      };

      stateMap.set(stateCode, record);
      return record;
    });

    validateUnique(
      normalizedStates,
      (row) => row.stateCode,
      "state code"
    );

    const normalizedDistricts = districts.map((row) => {
      const stateCode = integerCode(
        row.state_code, "state_code", "districts CSV"
      );

      const districtCode = integerCode(
        row.district_code, "district_code", "districts CSV"
      );

      const stateName = required(
        row, "state_name_english", "districts CSV"
      );

      const districtName = required(
        row, "district_name_english", "districts CSV"
      );

      const parentState = stateMap.get(stateCode);

      if (!parentState) {
        throw new Error(
          `District ${districtName} references unknown state code ${stateCode}.`
        );
      }

      if (
        parentState.name.toLowerCase() !== stateName.toLowerCase()
      ) {
        throw new Error(
          `State name mismatch for district ${districtName}: ` +
          `district CSV="${stateName}", state CSV="${parentState.name}".`
        );
      }

      return {
        districtCode,
        stateCode,
        name: districtName,
        localName: row.district_name_local || null,
        censusCode: row.district_census2011_code || null,
      };
    });

    validateUnique(
      normalizedDistricts,
      (row) => row.districtCode,
      "district code"
    );

    validateUnique(
      normalizedDistricts,
      (row) => `${row.stateCode}|${row.name.toLowerCase()}`,
      "district name within state"
    );

    console.log(`Validated states: ${normalizedStates.length}`);
    console.log(`Validated districts: ${normalizedDistricts.length}`);
    console.log("State references and duplicate checks passed.");

    client = await pool.connect();

    await client.query("BEGIN");

    for (const state of normalizedStates) {
      await client.query(
        `INSERT INTO states (
          state_code,
          state_name_english,
          state_name_local,
          state_census2011_code,
          state_or_ut,
          source_name,
          source_file,
          source_last_updated,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
        ON CONFLICT (state_code)
        DO UPDATE SET
          state_name_english = EXCLUDED.state_name_english,
          state_name_local = EXCLUDED.state_name_local,
          state_census2011_code = EXCLUDED.state_census2011_code,
          state_or_ut = EXCLUDED.state_or_ut,
          source_name = EXCLUDED.source_name,
          source_file = EXCLUDED.source_file,
          source_last_updated = EXCLUDED.source_last_updated,
          updated_at = NOW()`,
        [
          state.stateCode,
          state.name,
          state.localName,
          state.censusCode,
          state.type,
          SOURCE_NAME,
          "LGD_States_Dataset.csv",
          state.lastUpdated,
        ]
      );
    }

    for (const district of normalizedDistricts) {
      await client.query(
        `INSERT INTO districts (
          district_code,
          state_code,
          district_name_english,
          district_name_local,
          district_census2011_code,
          source_name,
          source_file,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
        ON CONFLICT (district_code)
        DO UPDATE SET
          state_code = EXCLUDED.state_code,
          district_name_english = EXCLUDED.district_name_english,
          district_name_local = EXCLUDED.district_name_local,
          district_census2011_code = EXCLUDED.district_census2011_code,
          source_name = EXCLUDED.source_name,
          source_file = EXCLUDED.source_file,
          updated_at = NOW()`,
        [
          district.districtCode,
          district.stateCode,
          district.name,
          district.localName,
          district.censusCode,
          SOURCE_NAME,
          "LGD_Districts_Dataset.csv",
        ]
      );
    }

    const stateCount = await client.query(
      "SELECT COUNT(*)::int AS count FROM states"
    );

    const districtCount = await client.query(
      "SELECT COUNT(*)::int AS count FROM districts"
    );

    const invalidReferences = await client.query(
      `SELECT COUNT(*)::int AS count
       FROM districts d
       LEFT JOIN states s ON s.state_code = d.state_code
       WHERE s.state_code IS NULL`
    );

    if (Number(invalidReferences.rows[0].count) !== 0) {
      throw new Error("Database contains districts with invalid state references.");
    }

    await client.query("COMMIT");

    console.log("\nLGD geography import completed successfully.");
    console.log(`States in database: ${stateCount.rows[0].count}`);
    console.log(`Districts in database: ${districtCount.rows[0].count}`);
    console.log("Invalid district-state references: 0");
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("\nLGD geography import failed.");
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    if (client) client.release();
    await closeDatabase();
  }
}

main();
