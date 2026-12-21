-- Migration 008: India-wide administrative geography
-- Source: Government of India, Local Government Directory (LGD)
-- Purpose: Establish state/UT and district master tables.
-- No existing crime, city, locality, or incident data is modified.

CREATE TABLE IF NOT EXISTS states (
    state_code INTEGER PRIMARY KEY,
    state_name_english VARCHAR(150) NOT NULL,
    state_name_local TEXT,
    state_census2011_code VARCHAR(10),
    state_or_ut CHAR(1) NOT NULL
        CHECK (state_or_ut IN ('S', 'U')),
    source_name VARCHAR(150) NOT NULL
        DEFAULT 'Local Government Directory (LGD)',
    source_file VARCHAR(255),
    source_last_updated DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS districts (
    district_code INTEGER PRIMARY KEY,
    state_code INTEGER NOT NULL,
    district_name_english VARCHAR(150) NOT NULL,
    district_name_local TEXT,
    district_census2011_code VARCHAR(10),
    source_name VARCHAR(150) NOT NULL
        DEFAULT 'Local Government Directory (LGD)',
    source_file VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_districts_state
        FOREIGN KEY (state_code)
        REFERENCES states(state_code)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,

    CONSTRAINT uq_district_name_per_state
        UNIQUE (state_code, district_name_english)
);

-- Index for district lookups by state.
CREATE INDEX IF NOT EXISTS idx_districts_state_code
    ON districts(state_code);

-- Index for case-insensitive geographical searches.
CREATE INDEX IF NOT EXISTS idx_states_name_lower
    ON states(LOWER(state_name_english));

CREATE INDEX IF NOT EXISTS idx_districts_name_lower
    ON districts(LOWER(district_name_english));

COMMENT ON TABLE states IS
    'India state and union territory master based on Government of India LGD data.';

COMMENT ON TABLE districts IS
    'India district master based on Government of India LGD data, linked to states by LGD code.';
