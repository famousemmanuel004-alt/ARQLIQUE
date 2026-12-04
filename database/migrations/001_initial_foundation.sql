/*
|--------------------------------------------------------------------------
| ACADENCE - Initial Database Foundation
|--------------------------------------------------------------------------
| Description:
|   This migration prepares the shared database infrastructure used
|   throughout the ACADENCE platform.
|
| Business tables are intentionally NOT created here.
|--------------------------------------------------------------------------
*/

-- ============================================================================
-- REQUIRED EXTENSIONS
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- UPDATED_AT TRIGGER FUNCTION
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.set_updated_at IS
'Automatically updates the updated_at column before each UPDATE.';

-- ============================================================================
-- GENERIC TRIGGER CREATOR
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_updated_at_trigger(table_name TEXT)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    EXECUTE format(
        '
        CREATE TRIGGER set_updated_at
        BEFORE UPDATE ON %I
        FOR EACH ROW
        EXECUTE FUNCTION public.set_updated_at();
        ',
        table_name
    );
END;
$$;

COMMENT ON FUNCTION public.create_updated_at_trigger IS
'Creates the standard updated_at trigger for any table.';