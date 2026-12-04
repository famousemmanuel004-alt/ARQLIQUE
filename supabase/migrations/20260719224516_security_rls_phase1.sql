/*
|--------------------------------------------------------------------------
| ACADENCE - Initial Database Foundation
|--------------------------------------------------------------------------
| Description:
|   This migration prepares the shared PostgreSQL infrastructure used
|   throughout the ACADENCE platform.
|
| NOTE:
|   This migration intentionally contains NO business tables.
|--------------------------------------------------------------------------
*/

BEGIN;

-- ============================================================================
-- REQUIRED EXTENSIONS
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- ============================================================================
-- AUTOMATIC updated_at FUNCTION
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.set_updated_at IS
'Automatically updates the updated_at column before every UPDATE.';

COMMIT;