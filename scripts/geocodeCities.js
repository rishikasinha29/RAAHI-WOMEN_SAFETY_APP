import "dotenv/config";
import { pool, closeDatabase } from "../server/db.js";

const BASE_URL = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";
const APPLY = process.argv.includes("--apply");
const limitArg = process.argv.find((arg) => arg.startsWith("--limit="));
const LIMIT = limitArg ? Number(limitArg.split("=")[1]) : 53;
const DELAY = 1100;

const aliases = {
  "Vishakhapatnam": ["Visakhapatnam"],
  "Bengaluru": ["Bangalore"],
  "Aurangabad": ["Chhatrapati Sambhajinagar"],
  "Nasik": ["Nashik"],
  "Tiruchirapalli": ["Tiruchirappalli", "Tiruchirappalli City"],
  "Delhi": ["New Delhi"],
  "Chandigarh City": ["Chandigarh"],
  "Srinagar": ["Srinagar"],
  "Vishakhapatnam": ["Visakhapatnam"],
};

const normalize = (value = "") =>
  value.toLowerCase().normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ").trim();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function stateMatches(candidate, expected) {
  const actual = normalize(candidate.address?.state || "");
  const wanted = normalize(expected);

  if (wanted === "delhi nct") return actual === "delhi";
  if (wanted === "jammu kashmir ut") {
    return actual.includes("jammu") && actual.includes("kashmir");
  }
  if (wanted === "chandigarh ut") return actual === "chandigarh";

  return actual === wanted;
}

function classify(candidates, city) {
  const acceptedNames = [
    city.city_name,
    ...(aliases[city.city_name] || []),
  ].map(normalize);

  const matches = candidates.filter((item) => {
    const address = item.address || {};
    const countryOK =
      address.country_code?.toLowerCase() === "in" ||
      normalize(address.country) === "india";
    const nameOK = acceptedNames.includes(normalize(item.name || ""));
    const stateOK = stateMatches(item, city.state_name);
    const cityLevel =
      ["city", "municipality"].includes((item.addresstype || "").toLowerCase()) ||
      (item.category === "place" && item.type === "city");

    return countryOK && nameOK && stateOK && cityLevel;
  });

  const unique = [
    ...new Map(
      matches.map((item) => [`${item.osm_type}/${item.osm_id}`, item])
    ).values(),
  ];

  if (unique.length === 1) return { status: "MATCHED", item: unique[0] };
  if (unique.length > 1) return { status: "AMBIGUOUS", candidates: unique };
  return { status: "REVIEW" };
}
async function geocode(city) {
  const searchName =
    city.city_name === "Delhi" ? "New Delhi" : city.city_name;

  const searchState =
    city.state_name.includes("Delhi") ? "Delhi" : city.state_name;

  const searchQuery = `${searchName}, ${searchState}, India`;
  const url = new URL("/search", BASE_URL);

  url.searchParams.set("q", searchQuery);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "5");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("countrycodes", "in");

  const response = await fetch(url, {
    headers: {
      "User-Agent": "ANZEN-Women-Safety-App/1.0",
      Accept: "application/json",
    },
  });

  if (!response.ok) throw new Error(`Nominatim HTTP ${response.status}`);

  return { searchQuery, candidates: await response.json() };
}

async function main() {
  if (!Number.isInteger(LIMIT) || LIMIT < 1 || LIMIT > 53) {
    throw new Error("Limit must be between 1 and 53.");
  }

  const { rows } = await pool.query(`
    SELECT city_id, city_name, state_name
    FROM locations_city
    WHERE geom IS NULL
    ORDER BY city_id
    LIMIT $1
  `, [LIMIT]);

  const summary = {
    total: rows.length,
    matched: 0,
    review: 0,
    ambiguous: 0,
    failed: 0,
    updated: 0,
    mode: APPLY ? "APPLY" : "DRY RUN",
  };

  console.log(`Found ${rows.length} cities. Mode: ${summary.mode}`);

  for (const city of rows) {
    console.log(`\n${city.city_id}: ${city.city_name}, ${city.state_name}`);

    try {
      const { searchQuery, candidates } = await geocode(city);
      const result = classify(candidates, city);

      if (result.status === "MATCHED") {
        const item = result.item;
        const lat = Number(item.lat);
        const lon = Number(item.lon);

        if (
          !Number.isFinite(lat) || !Number.isFinite(lon) ||
          lat < -90 || lat > 90 || lon < -180 || lon > 180 ||
          !item.osm_type || !item.osm_id
        ) {
          throw new Error("Invalid coordinates or missing OSM reference.");
        }

        console.log(`  MATCH: ${item.display_name}`);
        console.log(`  Coordinates: ${lat}, ${lon}`);
        summary.matched++;

        if (APPLY) {
          const source = `Nominatim/OpenStreetMap ${item.osm_type}/${item.osm_id} (${item.category || "unknown"}:${item.type || "unknown"})`;

          const update = await pool.query(`
            UPDATE locations_city
            SET geom = ST_SetSRID(ST_MakePoint($1, $2), 4326),
                geocoding_source = $3,
                geocoding_confidence = 'medium',
                geocoded_query = $4,
                geocoded_at = NOW(),
                updated_at = NOW()
            WHERE city_id = $5 AND geom IS NULL
          `, [lon, lat, source, searchQuery, city.city_id]);

          if (update.rowCount === 1) {
            summary.updated++;
            console.log("  DATABASE UPDATED");
          } else {
            console.log("  SKIPPED: coordinates already exist.");
          }
        }
      } else {
        console.log(`  ${result.status}`);
        for (const item of candidates.slice(0, 3)) {
          console.log(`    - ${item.display_name}`);
          console.log(`      OSM: ${item.osm_type}/${item.osm_id} | category: ${item.category} | type: ${item.type} | address type: ${item.addresstype}`);
          console.log(`      Coordinates: ${item.lat}, ${item.lon} | importance: ${item.importance}`);
        }
        summary[result.status === "AMBIGUOUS" ? "ambiguous" : "review"]++;
      }
    } catch (error) {
      console.log(`  FAILED: ${error.message}`);
      summary.failed++;
    }

    await sleep(DELAY);
  }

  console.log("\nSUMMARY");
  console.log(JSON.stringify(summary, null, 2));
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
