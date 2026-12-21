BEGIN;

-- 1. Add relational geography references.
ALTER TABLE official_crime_areas
    ADD COLUMN IF NOT EXISTS city_id TEXT,
    ADD COLUMN IF NOT EXISTS state_code INTEGER;

-- 2. Validate that each city-level record has exactly one city match.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM official_crime_areas o
        WHERE o.area_level = 'city'
          AND (
              SELECT COUNT(*)
              FROM locations_city c
              WHERE LOWER(TRIM(c.city_name)) =
                  LOWER(TRIM(
                      CASE
                          WHEN o.source_year = 2024
                               AND o.area_name = 'Delhi City'
                          THEN 'Delhi'
                          ELSE o.area_name
                      END
                  ))
          ) <> 1
    ) THEN
        RAISE EXCEPTION
            'Migration 010 aborted: a city-level crime record has zero or multiple city matches.';
    END IF;
END $$;

-- 3. Populate relational references without modifying source fields.
UPDATE official_crime_areas o
SET
    city_id = c.city_id,
    state_code = c.state_code
FROM locations_city c
WHERE o.area_level = 'city'
  AND LOWER(TRIM(c.city_name)) =
      LOWER(TRIM(
          CASE
              WHEN o.source_year = 2024
                   AND o.area_name = 'Delhi City'
              THEN 'Delhi'
              ELSE o.area_name
          END
      ));

-- 4. Validate all city and state mappings.
DO $$
DECLARE
    total_city_records INTEGER;
    mapped_city_records INTEGER;
    invalid_state_records INTEGER;
BEGIN
    SELECT COUNT(*)
    INTO total_city_records
    FROM official_crime_areas
    WHERE area_level = 'city';

    SELECT COUNT(*)
    INTO mapped_city_records
    FROM official_crime_areas
    WHERE area_level = 'city'
      AND city_id IS NOT NULL
      AND state_code IS NOT NULL;

    SELECT COUNT(*)
    INTO invalid_state_records
    FROM official_crime_areas o
    LEFT JOIN states s ON s.state_code = o.state_code
    WHERE o.area_level = 'city'
      AND s.state_code IS NULL;

    IF total_city_records <> mapped_city_records THEN
        RAISE EXCEPTION
            'Migration 010 aborted: only % of % city records are mapped.',
            mapped_city_records, total_city_records;
    END IF;

    IF invalid_state_records <> 0 THEN
        RAISE EXCEPTION
            'Migration 010 aborted: % invalid state references.',
            invalid_state_records;
    END IF;

    RAISE NOTICE
        'Validated % city-level crime records.',
        mapped_city_records;
END $$;

-- 5. Create a unique referenced key for the city-state combination.
CREATE UNIQUE INDEX IF NOT EXISTS uq_locations_city_id_state_code
    ON locations_city(city_id, state_code);

-- 6. Enforce the exact city-state relationship.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'fk_official_crime_city_state'
          AND conrelid = 'official_crime_areas'::regclass
    ) THEN
        ALTER TABLE official_crime_areas
            ADD CONSTRAINT fk_official_crime_city_state
            FOREIGN KEY (city_id, state_code)
            REFERENCES locations_city(city_id, state_code)
            ON UPDATE CASCADE
            ON DELETE RESTRICT;
    END IF;
END $$;

-- 7. Ensure both geography references are populated together.
ALTER TABLE official_crime_areas
    ADD CONSTRAINT chk_official_crime_geography_pair
    CHECK (
        (city_id IS NULL AND state_code IS NULL)
        OR
        (city_id IS NOT NULL AND state_code IS NOT NULL)
    );

-- Every city-level crime record must have both references.
ALTER TABLE official_crime_areas
    ADD CONSTRAINT chk_official_crime_city_mapping
    CHECK (
        area_level <> 'city'
        OR (city_id IS NOT NULL AND state_code IS NOT NULL)
    );

-- 8. Add indexes for geography-based queries.
CREATE INDEX IF NOT EXISTS idx_official_crime_city_id
    ON official_crime_areas(city_id);

CREATE INDEX IF NOT EXISTS idx_official_crime_state_code
    ON official_crime_areas(state_code);

-- 9. Document the new columns.
COMMENT ON COLUMN official_crime_areas.city_id IS
    'Relational reference to locations_city. Original area_name is preserved.';

COMMENT ON COLUMN official_crime_areas.state_code IS
    'LGD state/UT code linked to the mapped city. Original state_name is preserved.';

COMMIT;
