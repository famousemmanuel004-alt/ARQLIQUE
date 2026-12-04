BEGIN;

-- =============================================================================
-- DOCUMENT TYPE ENUM
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'application_document_type'
    ) THEN
        CREATE TYPE public.application_document_type AS ENUM (
            'passport_photo',
            'birth_certificate',
            'national_id',
            'transcript',
            'certificate',
            'recommendation_letter',
            'medical_report',
            'proof_of_address',
            'other'
        );
    END IF;
END $$;

-- =============================================================================
-- DOCUMENT STATUS ENUM
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type
        WHERE typname = 'document_verification_status'
    ) THEN
        CREATE TYPE public.document_verification_status AS ENUM (
            'pending',
            'verified',
            'rejected'
        );
    END IF;
END $$;

-- =============================================================================
-- APPLICATION DOCUMENTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.application_documents (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    application_id UUID NOT NULL
        REFERENCES public.applications(id)
        ON DELETE CASCADE,

    document_type public.application_document_type NOT NULL,

    file_name TEXT NOT NULL,

    file_path TEXT NOT NULL,

    file_size BIGINT,

    mime_type TEXT,

    verification_status public.document_verification_status
        NOT NULL DEFAULT 'pending',

    verified_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    verified_at TIMESTAMPTZ,

    rejection_reason TEXT,

    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_application_document
        UNIQUE (
            application_id,
            document_type
        )
);

-- =============================================================================
-- COMMENTS
-- =============================================================================

COMMENT ON TABLE public.application_documents IS
'Metadata for documents uploaded in support of an admission application. Files are stored in Supabase Storage.';

-- =============================================================================
-- INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_application_documents_application
ON public.application_documents(application_id);

CREATE INDEX IF NOT EXISTS idx_application_documents_type
ON public.application_documents(document_type);

CREATE INDEX IF NOT EXISTS idx_application_documents_status
ON public.application_documents(verification_status);

CREATE INDEX IF NOT EXISTS idx_application_documents_institution
ON public.application_documents(institution_id);

-- =============================================================================
-- UPDATED_AT TRIGGER
-- =============================================================================

DROP TRIGGER IF EXISTS application_documents_set_updated_at
ON public.application_documents;

CREATE TRIGGER application_documents_set_updated_at
BEFORE UPDATE
ON public.application_documents
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;