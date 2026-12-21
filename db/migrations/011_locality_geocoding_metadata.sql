BEGIN;

-- 1. Add geocoding provenance to locality records.
ALTER TABLE locations_locality
    ADD COLUMN IF NOT EXISTS geocoding_source TEXT;

ALTER TABLE locations_locality
    ADD COLUMN IF NOT EXISTS geocoding_confidence TEXT;

ALTER TABLE locations_locality
    ADD COLUMN IF NOT EXISTS geocoded_query TEXT;

ALTER TABLE locations_locality
    ADD COLUMN IF NOT EXISTS geocoded_at TIMESTAMPTZ;

-- 2. Restrict geocoding confidence to supported values.
ALTER TABLE locations_locality
    ADD CONSTRAINT chk_locations_locality_geocoding_confidence
    CHECK (
        geocoding_confidence IS NULL
        OR geocoding_confidence IN ('high', 'medium', 'low')
    );

-- 3. Index geocoding confidence for quality checks.
CREATE INDEX IF NOT EXISTS idx_locations_locality_geocoding_confidence
    ON locations_locality(geocoding_confidence);

-- 4. Document the new columns.
COMMENT ON COLUMN locations_locality.geocoding_source IS
    'Provider or authoritative source used to obtain locality coordinates.';

COMMENT ON COLUMN locations_locality.geocoding_confidence IS
    'Geocoding confidence: high, medium, low, or NULL when not geocoded.';

COMMENT ON COLUMN locations_locality.geocoded_query IS
    'Exact locality query submitted to the geocoding provider.';

COMMENT ON COLUMN locations_locality.geocoded_at IS
    'Timestamp when locality coordinates were obtained or last geocoded.';

COMMIT;