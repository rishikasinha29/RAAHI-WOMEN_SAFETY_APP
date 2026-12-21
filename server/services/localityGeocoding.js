
import { query, closeDatabase } from "../db.js";

const NOMINATIM_URL =
  process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";

const USER_AGENT = "ANZEN-Women-Safety-App/1.0";
const REQUEST_DELAY_MS = 1100;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalize(value = "") {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getAddressCity(address = {}) {
  return (
    address.city ||
    address.town ||
    address.municipality ||
    address.village ||
    address.city_district ||
    ""
  );
}

function isExpectedGeography(candidate, locality) {
  const address = candidate.address || {};

  const countryMatches =
    normalize(address.country) === "india" ||
    address.country_code?.toLowerCase() === "in";

  const candidateCity = normalize(getAddressCity(address));
  const expectedCity = normalize(locality.city_name);

  const cityMatches =
    expectedCity === "delhi"
      ? ["delhi", "new delhi"].includes(candidateCity)
      : candidateCity === expectedCity;

  const candidateState = normalize(address.state);
  const expectedState = normalize(locality.state_name);

  const stateMatches =
    expectedState === "delhi nct"
      ? candidateState === "delhi"
      : candidateState === expectedState;

  return countryMatches && cityMatches && stateMatches;
}

function isLocalityFeature(candidate) {
  const category = (candidate.category || "").toLowerCase();
  const type = (candidate.type || "").toLowerCase();
  const addressType = (candidate.addresstype || "").toLowerCase();

  const validCategories = ["place", "boundary"];

  const validTypes = [
    "suburb",
    "neighbourhood",
    "neighborhood",
    "quarter",
    "administrative",
  ];

  const validAddressTypes = [
    "suburb",
    "neighbourhood",
    "neighborhood",
    "quarter",
  ];

  if (!validCategories.includes(category)) {
    return false;
  }

  return (
    validTypes.includes(type) ||
    validAddressTypes.includes(addressType)
  );
}
function classifyCandidates(candidates, locality) {
  const valid = candidates.filter((candidate) =>
    isExpectedGeography(candidate, locality)
  );

  const exact = valid.filter(
    (candidate) =>
      normalize(candidate.name) ===
      normalize(locality.locality_name)
  );

  const localityMatches = exact.filter(isLocalityFeature);

  const uniqueMatches = [
    ...new Map(
      localityMatches.map((candidate) => [
        `${candidate.osm_type}/${candidate.osm_id}`,
        candidate,
      ])
    ).values(),
  ];

  if (uniqueMatches.length === 1) {
    return {
      status: "MATCHED",
      confidence: "medium",
      candidate: uniqueMatches[0],
    };
  }

  if (uniqueMatches.length > 1) {
    return {
      status: "AMBIGUOUS",
      confidence: null,
      candidate: null,
    };
  }

  return {
    status: "REVIEW",
    confidence: null,
    candidate: null,
  };
}

async function geocode(searchQuery) {
  const url = new URL("/search", NOMINATIM_URL);

  url.searchParams.set("q", searchQuery);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "5");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("countrycodes", "in");

  const response = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Nominatim HTTP ${response.status}`);
  }

  return response.json();
}

async function saveLocality(locality, candidate, confidence, searchQuery) {
  const latitude = Number(candidate.lat);
  const longitude = Number(candidate.lon);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error("Invalid coordinates returned by Nominatim.");
  }

  const osmType = candidate.osm_type;
  const osmId = candidate.osm_id;

  if (!osmType || !osmId) {
    throw new Error("Missing OSM object type or ID.");
  }

  const source = `Nominatim/OpenStreetMap ${osmType}/${osmId} (${candidate.category || "unknown"}:${candidate.type || "unknown"})`;

  const result = await query(
    `
      UPDATE locations_locality
      SET
        latitude = $1,
        longitude = $2,
        geom = ST_SetSRID(ST_MakePoint($2, $1), 4326),
        geocoding_source = $3,
        geocoding_confidence = $4,
        geocoded_query = $5,
        geocoded_at = NOW(),
        updated_at = NOW()
      WHERE locality_id = $6
        AND latitude IS NULL
        AND longitude IS NULL
    `,
    [
      latitude,
      longitude,
      source,
      confidence,
      searchQuery,
      locality.locality_id,
    ]
  );

  if (result.rowCount !== 1) {
    throw new Error(
      `Expected to update exactly one row for ${locality.locality_id}, but updated ${result.rowCount}.`
    );
  }

  console.log(`  DATABASE UPDATED: ${locality.locality_id}`);
}

export async function geocodeLocalities({
  limit = 5,
  dryRun = true,
} = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 133) {
    throw new Error("Limit must be an integer between 1 and 133.");
  }

  const result = await query(
    `
      SELECT
        l.locality_id,
        l.locality_name,
        l.locality_type,
        l.nearby_landmark,
        c.city_name,
        c.state_name
      FROM locations_locality l
      JOIN locations_city c ON c.city_id = l.city_id
      WHERE l.latitude IS NULL
        AND l.longitude IS NULL
      ORDER BY l.locality_id
      LIMIT $1
    `,
    [limit]
  );

  const summary = {
    total: result.rows.length,
    matched: 0,
    review: 0,
    ambiguous: 0,
    failed: 0,
    dryRun,
  };

  console.log(`Found ${summary.total} localities.`);
  console.log(`Mode: ${dryRun ? "DRY RUN" : "DATABASE UPDATE"}`);

  for (const locality of result.rows) {
    const searchCity =
  locality.city_name === "Delhi" &&
  locality.state_name === "Delhi (NCT)"
    ? "New Delhi"
    : locality.city_name;

const searchState =
  locality.state_name === "Delhi (NCT)"
    ? "Delhi"
    : locality.state_name;

const searchQuery = [
  locality.locality_name,
  searchCity,
  searchState,
  "India",
].join(", ");

    try {
      console.log(`\n${locality.locality_id}: ${searchQuery}`);

      const candidates = await geocode(searchQuery);

      const classification = classifyCandidates(
        candidates,
        locality
      );

      if (classification.status === "MATCHED") {
        const candidate = classification.candidate;

        console.log(
          `  MATCH: ${candidate.display_name}`
        );

        console.log(
          `  Coordinates: ${candidate.lat}, ${candidate.lon}`
        );

        console.log(
          `  Confidence: ${classification.confidence}`
        );

        if (!dryRun) {
          await saveLocality(
            locality,
            candidate,
            classification.confidence,
            searchQuery
          );
        }

        summary.matched++;
      } else if (classification.status === "AMBIGUOUS") {
        console.log("  AMBIGUOUS: multiple locality matches.");
        summary.ambiguous++;
      } else {
        console.log("  REVIEW: no unambiguous locality match.");

        for (const candidate of candidates.slice(0, 3)) {
          console.log(`    - ${candidate.display_name}`);
        }

        summary.review++;
      }
    } catch (error) {
      console.error(`  FAILED: ${error.message}`);
      summary.failed++;
    }

    await sleep(REQUEST_DELAY_MS);
  }

  console.log("\nGeocoding summary:");
  console.log(JSON.stringify(summary, null, 2));

  return summary;
}

if (process.argv[1]?.endsWith("localityGeocoding.js")) {
  try {
    await geocodeLocalities();
  } finally {
    await closeDatabase();
  }
}




