BEGIN;

CREATE TABLE IF NOT EXISTS public.setting_definitions (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    category TEXT NOT NULL,

    setting_key TEXT NOT NULL,

    data_type TEXT NOT NULL,

    default_value JSONB NOT NULL DEFAULT '{}'::jsonb,

    description TEXT,

    validation_rules JSONB,

    is_required BOOLEAN NOT NULL DEFAULT FALSE,

    is_public BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_setting_definition
        UNIQUE(category, setting_key)

);

COMMENT ON TABLE public.setting_definitions IS
'Defines all supported configuration keys used throughout the platform.';

CREATE INDEX IF NOT EXISTS idx_setting_definitions_category
ON public.setting_definitions(category);

DROP TRIGGER IF EXISTS setting_definitions_set_updated_at
ON public.setting_definitions;

CREATE TRIGGER setting_definitions_set_updated_at
BEFORE UPDATE
ON public.setting_definitions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;