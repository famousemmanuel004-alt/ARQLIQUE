BEGIN;

-- ============================================================
-- ACADENCE ARCADE
-- Migration: Model Registry and Routing Foundation
-- Purpose:
--   1. Validate existing provider dependencies.
--   2. Register ARCADE's initial chat models.
--   3. Keep model registration idempotent.
--   4. Avoid creating duplicate providers or model tables.
-- ============================================================

-- 1. Confirm that all required providers already exist.
DO $$
DECLARE
    missing_providers TEXT;
BEGIN
    SELECT string_agg(required.code, ', ')
    INTO missing_providers
    FROM (
        VALUES
            ('openrouter'),
            ('openai'),
            ('google')
    ) AS required(code)
    WHERE NOT EXISTS (
        SELECT 1
        FROM public.arcade_ai_providers p
        WHERE p.code = required.code
    );

    IF missing_providers IS NOT NULL THEN
        RAISE EXCEPTION
            'ARCADE migration stopped. Missing providers: %',
            missing_providers;
    END IF;
END;
$$;

-- 2. Register the initial ARCADE chat models.
-- Existing models are updated instead of duplicated.

INSERT INTO public.arcade_ai_models (
    provider_id,
    code,
    name,
    model_identifier,
    description,
    model_type,
    supports_text,
    supports_vision,
    supports_audio,
    supports_tools,
    is_active
)
SELECT
    p.id,
    models.code,
    models.name,
    models.model_identifier,
    models.description,
    'chat',
    TRUE,
    models.supports_vision,
    FALSE,
    models.supports_tools,
    TRUE
FROM (
    VALUES
        (
            'openrouter',
            'qwen-router',
            'Qwen ARCADE Router',
            'qwen/qwen3.8-27b',
            'Primary model for ARCADE request classification, routing decisions, and suitable direct responses.',
            FALSE,
            FALSE
        ),
        (
            'openai',
            'gpt-4o-mini',
            'OpenAI GPT-4o Mini',
            'gpt-4o-mini',
            'OpenAI chat model configured as ARCADE fallback and general-purpose response model.',
            TRUE,
            TRUE
        ),
        (
            'google',
            'gemini-2.5-flash',
            'Google Gemini 2.5 Flash',
            'gemini-2.5-flash',
            'Google Gemini chat model available for ARCADE provider routing.',
            TRUE,
            TRUE
        )
) AS models(
    provider_code,
    code,
    name,
    model_identifier,
    description,
    supports_vision,
    supports_tools
)
JOIN public.arcade_ai_providers p
    ON p.code = models.provider_code
ON CONFLICT (provider_id, code)
DO UPDATE SET
    name = EXCLUDED.name,
    model_identifier = EXCLUDED.model_identifier,
    description = EXCLUDED.description,
    model_type = EXCLUDED.model_type,
    supports_text = EXCLUDED.supports_text,
    supports_vision = EXCLUDED.supports_vision,
    supports_audio = EXCLUDED.supports_audio,
    supports_tools = EXCLUDED.supports_tools,
    is_active = TRUE,
    updated_at = NOW();

COMMIT;