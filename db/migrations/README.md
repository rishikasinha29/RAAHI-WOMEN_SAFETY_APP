# ANZEN Location/Crime Database

Prepared from the supplied 53-city master and 133 locality reference records, with official India-wide geography and NCRB crime statistics integration.

## Database Tables

- `states`: 36 official Indian states and Union Territories.
- `districts`: 785 official LGD districts.
- `locations_city`: 53-city master.
- `locations_locality`: 133 locality/reference records.
- `crime_incidents`: Incident-level crime records.
- `official_crime_areas`: Official NCRB/other crime statistics, maintained separately from incident-level and locality-level data.

## Data Integrity Principles

- No locality crime counts are fabricated.
- `locality.frequency_count` remains NULL and `frequency_status` remains `PENDING`.
- Locality records represent reference geography, not confirmed crime hotspots.
- Exact and approximate incident records belong in `crime_incidents`.
- City-level NCRB statistics must not be copied into locality records.
- Official crime statistics must retain their original source information and provenance.
- Official crime records must reference valid city and state master records.
- Existing geographical coordinates must be preserved during subsequent imports.
- Import operations must validate source data before database writes.
- Database imports must use transactions to prevent partial updates.
- Duplicate records must be handled through the existing unique constraint and conflict handling.

# Initial Database Installation

Install using the existing Docker PostGIS database.

```powershell
Get-Content .\004_locations.sql | docker exec -i anzen-postgis psql -U postgres -d anzen
Get-Content .\seed_locations.sql | docker exec -i anzen-postgis psql -U postgres -d anzen
```

# Official India Geography Master (Phase 2)

## Migration 008 - India Geography Tables

**File:** `008_india_geography.sql`

### Creates

- `states`: 36 official Indian states and Union Territories from the Government of India's Local Government Directory (LGD).
- `districts`: 785 official districts linked to their parent states.
- State and district identifiers use official LGD codes.
- Census 2011 codes are stored as text to preserve leading zeroes.
- English and local-language names are preserved.
- Source provenance and timestamps are maintained.

### Import

```powershell
npm run import:lgd-geography
```

### Input Files

- `data/LGD_States_Dataset.csv`
- `data/LGD_Districts_Dataset.csv`

### Verification

- 36 states and Union Territories imported.
- 785 districts imported.
- No duplicate state or district identifiers.
- No invalid district-to-state references.
- State and district source names preserved.

## Migration 009 - City-to-State Mapping

**File:** `009_city_state_mapping.sql`

### Changes

- Adds `state_code` to `locations_city`.
- Maps all 53 existing cities to the official LGD state master.
- Handles explicit naming aliases for Chandigarh, Delhi, and Jammu & Kashmir.
- Enforces `NOT NULL` and a foreign key to `states(state_code)`.
- Adds an index on `locations_city.state_code`.
- Preserves existing city names and `state_name` values.

### Verification

- All 53 cities successfully mapped.
- All city records have valid LGD state references.
- No invalid city-to-state references found.

## Migration 010 - Official Crime Geography Mapping

**File:** `010_official_crime_geography_mapping.sql`

### Objective

Connect existing city-level official crime statistics with the India-wide geographical master using relational city and state references, without modifying original source information.

### Changes

- Adds `city_id` and `state_code` to `official_crime_areas`.
- Maps all 121 existing city-level official crime records to `locations_city` and the official LGD state master.
- Uses an explicit alias mapping for the 2024 `Delhi City` record to the city master entry `Delhi`.
- Preserves original `area_name` and `state_name` source values.
- Adds a composite foreign key on `(city_id, state_code)` referencing `locations_city(city_id, state_code)`.
- Adds a check constraint to ensure city and state references are either both NULL or both populated.
- Adds another check constraint requiring every city-level crime record to have both geography references.
- Adds indexes on `official_crime_areas.city_id` and `official_crime_areas.state_code`.
- Adds a unique index on `locations_city(city_id, state_code)` to support the composite foreign key.
- Documents the new columns using PostgreSQL column comments.

### Execution

Run the migration once:

```powershell
Get-Content .\db\migrations\010_official_crime_geography_mapping.sql -Raw |
    docker exec -i anzen-postgis psql -U postgres -d anzen -v ON_ERROR_STOP=1
```

**Important:** Migration 010 is a one-time migration. Do not execute it again after successful completion because its check constraints are not designed for repeated application.

### Special Delhi Mapping

The 2024 official crime dataset contains the city name `Delhi City`, whereas the existing city master uses `Delhi`.

The migration handles this using an explicit alias:

- Original crime dataset name: `Delhi City`
- City master name: `Delhi`
- Mapped city ID: `IN-CITY-005`
- Mapped LGD state code: `7`

The original `area_name` and `state_name` values remain unchanged.

# Official NCRB Crime Data Import

The official city-level crime data is imported into `official_crime_areas` from two source workbooks.

Both importers use the geographical master to resolve city and state references.

## Historical Crime Import (2021-2023)

**Script:** `scripts/importOfficialCrime2021_2023.js`

**Dataset:** Crime in India 2023 - Table 3B.1

**Input file:**

```text
data/ncrb_crime_against_women_2021_2023.xlsx
```

**Worksheet:** `Table 1`

**Crime category:** `Crime Against Women (IPC+SLL)`

### Source Data

The workbook provides:

- City-wise reported crime counts for 2021.
- City-wise reported crime counts for 2022.
- City-wise reported crime counts for 2023.
- Population figures based on the 2011 population reference.
- Rate of total crime against women for 2023.
- Chargesheeting rate for 2023.

### Import Command

```powershell
npm run import:official-crime-2021-2023
```

### Importer Functionality

- Reads and validates the source workbook.
- Detects the required year and city columns.
- Validates numerical crime counts and population values.
- Rejects duplicate source city names.
- Resolves all source cities against `locations_city` and `states`.
- Requires exactly one valid city and state mapping for each source city.
- Preserves the original source city name in `area_name`.
- Generates three city-year records per source city.
- Preserves existing PostGIS geometry.
- Geocodes only when an existing geometry is unavailable.
- Uses a single PostgreSQL transaction for database writes.
- Rolls back the transaction if an import operation fails.
- Uses conflict handling to update existing records instead of inserting duplicates.
- Preserves existing non-NULL source URLs and geometry.
- Populates `city_id` and `state_code` for every imported city-level record.

### Historical Import Verification

The source workbook contains 34 cities.

Expected records:

```text
34 cities x 3 years = 102 city-year records
```

Verified execution results:

| Validation | Result |
|---|---:|
| Source cities | 34 |
| Valid city mappings | 34 |
| Valid state mappings | 34 |
| Existing geometries preserved | 34 |
| Newly geocoded cities | 0 |
| Records processed | 102 |
| New records inserted | 0 |
| Existing records updated | 102 |
| Transaction | Committed |

The import completed successfully.

## Official Crime Import (2024)

**Script:** `scripts/importOfficialCrime.js`

**Dataset:** Crime in India 2024 - Table 3B.1

**Input file:**

```text
data/table_3b.1.xlsx
```

**Worksheet:** `Table 3B.1`

**Crime category:** `Crime Against Women (IPC+SLL)`

### Import Command

```powershell
npm run import:official-crime
```

### Importer Functionality

- Reads and validates the 2024 source workbook.
- Validates crime counts, population, rates, and chargesheeting values.
- Resolves source cities against the city and state geographical master.
- Uses explicit handling for the `Delhi City` to `Delhi` mapping.
- Populates `city_id` and `state_code`.
- Preserves existing PostGIS geometry.
- Geocodes only when a geometry is unavailable for a new record.
- Uses a PostgreSQL transaction for database writes.
- Rolls back failed imports.
- Updates existing records through conflict handling.
- Preserves existing non-NULL source URLs and geometry.

### 2024 Import Verification

| Validation | Result |
|---|---:|
| Source city records | 19 |
| Valid city mappings | 19 |
| Valid state mappings | 19 |
| Existing geometries preserved | 19 |
| Newly inserted records | 0 |
| Existing records updated | 19 |
| Transaction | Committed |

The import completed successfully.

# Verified Database Counts

The following counts were verified after geography integration and official crime imports.

| Table | Verified records |
|---|---:|
| states | 36 |
| districts | 785 |
| locations_city | 53 |
| locations_locality | 133 |
| official_crime_areas | 121 |
| crime_incidents | 23 |

# Official Crime Data Coverage (2021-2024)

The following records belong to the `Crime Against Women (IPC+SLL)` category and are mapped at the city level.

| Source year | Total records | Mapped cities | Reported cases |
|---|---:|---:|---:|
| 2021 | 34 | 34 | 23,069 |
| 2022 | 34 | 34 | 25,339 |
| 2023 | 34 | 34 | 25,180 |
| 2024 | 19 | 19 | 50,584 |
| **Total** | **121** | **121 per year** | **124,172** |

### Geography and Geometry Verification

| Validation | Result |
|---|---:|
| Total city-level records | 121 |
| Records with valid city IDs | 121 |
| Records with valid state codes | 121 |
| Records with PostGIS geometry | 121 |
| Missing city references | 0 |
| Missing state references | 0 |
| Missing geometries | 0 |
| Invalid city references | 0 |
| Invalid state references | 0 |
| City-state mismatches | 0 |
| Incomplete geography references | 0 |

# Database Constraints

The following constraints were verified in PostgreSQL:

1. `fk_official_crime_city_state`
   - Enforces a valid city-state combination through a composite foreign key.

2. `chk_official_crime_geography_pair`
   - Ensures `city_id` and `state_code` are populated together.

3. `chk_official_crime_city_mapping`
   - Requires every city-level official crime record to have both geography references.

# Database Indexes

The following indexes were verified:

- `idx_official_crime_city_id`
- `idx_official_crime_state_code`
- `uq_locations_city_id_state_code`

# Data Integrity and Preservation

- All 121 city-level official crime records were preserved and mapped.
- All 53 city master records were preserved.
- All 133 locality reference records were preserved.
- All 23 incident records were preserved.
- All 36 states and Union Territories and 785 districts remain available.
- No invalid city-to-state combinations were found.
- All 121 official city-level crime records have valid city and state references.
- All 121 official crime records have PostGIS geometry.
- The historical import updated 102 existing records without inserting duplicates.
- The 2024 import updated 19 existing records without inserting duplicates.
- Original source names, state names, and source URLs were not overwritten during the imports.
- The 2021-2023 source records retain their original NULL state names and missing source URLs.
- The 2024 Delhi record retains its original `Delhi City` name and NULL state name while using the correct relational geography references.
- City-to-district relationships have not been inferred from matching names alone.
- Official city-level crime statistics remain separate from locality reference records.
- No locality-level crime counts or hotspots have been fabricated.

# Phase 2 Database Foundation Status

The India-wide geographical master and initial official crime geography integration are complete.

### Completed Migrations

- Migration 008: India Geography Tables.
- Migration 009: City-to-State Mapping.
- Migration 010: Official Crime Geography Mapping.

### Completed Importers

- `importLGDGeography.js`: Official LGD states and districts.
- `importOfficialCrime2021_2023.js`: Historical NCRB crime data for 2021-2023.
- `importOfficialCrime.js`: NCRB crime data for 2024.

### Current Database Foundation

- 36 states and Union Territories.
- 785 districts.
- 53 cities with state references.
- 133 locality reference records.
- 121 official city-level crime records covering 2021-2024.
- 23 incident-level crime records.

### Next Development Focus

Proceed with the next Phase 2 component: the AI-based safety risk assessment foundation.

The next stage should establish a reliable and explainable risk-scoring methodology using verified geographical and crime data, while accounting for data coverage, source reliability, temporal limitations, and missing information.

Future official crime imports must continue to populate `city_id` and `state_code` automatically while preserving source provenance, validation, transaction safety, geometry, and duplicate protection.