BEGIN;

-- =============================================================================
-- IMPROVE ROLES TABLE
-- =============================================================================

ALTER TABLE public.roles
ADD COLUMN IF NOT EXISTS display_name TEXT,
ADD COLUMN IF NOT EXISTS description TEXT,
ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT TRUE,
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Rename school_admin → institution_admin
UPDATE public.roles
SET name = 'institution_admin'
WHERE name = 'school_admin';

-- Display names
UPDATE public.roles
SET display_name = CASE name
    WHEN 'super_admin' THEN 'Super Administrator'
    WHEN 'institution_admin' THEN 'Institution Administrator'
    WHEN 'teacher' THEN 'Teacher'
    WHEN 'student' THEN 'Student'
    WHEN 'parent' THEN 'Parent'
END;

-- Descriptions
UPDATE public.roles
SET description = CASE name
    WHEN 'super_admin' THEN 'Full access to the Acadence platform.'
    WHEN 'institution_admin' THEN 'Manages an institution and its users.'
    WHEN 'teacher' THEN 'Teaches courses and manages assessments.'
    WHEN 'student' THEN 'Participates in academic activities.'
    WHEN 'parent' THEN 'Monitors student academic progress.'
END;

COMMIT;