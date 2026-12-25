BEGIN;

-- 1. Add city geocoding provenance.
ALTER TABLE locations_city
    ADD COLUMN IF NOT EXISTS geocoding_source TEXT,
    ADD COLUMN IF NOT EXISTS geocoding_confidence TEXT,
    ADD COLUMN IF NOT EXISTS geocoded_query TEXT,
    ADD COLUMN IF NOT EXISTS geocoded_at TIMESTAMPTZ;

-- 2. Restrict confidence to supported values.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_locations_city_geocoding_confidence'
          AND conrelid = 'locations_city'::regclass
    ) THEN
        ALTER TABLE locations_city
            ADD CONSTRAINT chk_locations_city_geocoding_confidence
            CHECK (
                geocoding_confidence IS NULL
                OR geocoding_confidence IN ('high', 'medium', 'low')
            );
    END IF;
END $$;

-- 3. Add indexes for quality checks and spatial queries.
CREATE INDEX IF NOT EXISTS idx_locations_city_geocoding_confidence
    ON locations_city(geocoding_confidence);

CREATE INDEX IF NOT EXISTS idx_locations_city_geom_gix
    ON locations_city USING GIST(geom);

-- 4. Document the new columns.
COMMENT ON COLUMN locations_city.geocoding_source IS
    'Provider or authoritative source used to obtain city reference coordinates.';

COMMENT ON COLUMN locations_city.geocoding_confidence IS
    'Geocoding confidence: high, medium, low, or NULL when not geocoded.';

COMMENT ON COLUMN locations_city.geocoded_query IS
    'Exact city and state query submitted to the geocoding provider.';

COMMENT ON COLUMN locations_city.geocoded_at IS
    'Timestamp when city reference coordinates were obtained or last geocoded.';

COMMIT;