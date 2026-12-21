-- Migration 009: Link existing cities to LGD state master
-- Source: Government of India, Local Government Directory (LGD)
-- Purpose: Establish referential integrity between locations_city and states.
-- Existing city names and state_name values are preserved.

BEGIN;

-- 1. Add the LGD state reference.
ALTER TABLE locations_city
ADD COLUMN IF NOT EXISTS state_code INTEGER;

-- 2. Populate state codes using explicit aliases.
UPDATE locations_city c
SET state_code = s.state_code
FROM states s
WHERE LOWER(TRIM(
    CASE
        WHEN c.state_name = 'Chandigarh (UT)' THEN 'Chandigarh'
        WHEN c.state_name = 'Delhi (NCT)' THEN 'Delhi'
        WHEN c.state_name = 'Jammu & Kashmir (UT)' THEN 'Jammu And Kashmir'
        ELSE c.state_name
    END
)) = LOWER(TRIM(s.state_name_english));

-- 3. Prevent migration if any city remains unmapped.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM locations_city
        WHERE state_code IS NULL
    ) THEN
        RAISE EXCEPTION
            'Migration 009 aborted: one or more cities have no LGD state mapping.';
    END IF;
END $$;

-- 4. Enforce mandatory state mapping.
ALTER TABLE locations_city
ALTER COLUMN state_code SET NOT NULL;

-- 5. Add the foreign key if it does not already exist.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'fk_locations_city_state'
          AND conrelid = 'locations_city'::regclass
    ) THEN
        ALTER TABLE locations_city
        ADD CONSTRAINT fk_locations_city_state
        FOREIGN KEY (state_code)
        REFERENCES states(state_code)
        ON UPDATE CASCADE
        ON DELETE RESTRICT;
    END IF;
END $$;

-- 6. Add an index for state-based queries.
CREATE INDEX IF NOT EXISTS idx_locations_city_state_code
ON locations_city(state_code);

-- 7. Document the new relationship.
COMMENT ON COLUMN locations_city.state_code IS
'LGD state/UT code referencing the official states master table.';

COMMIT;
