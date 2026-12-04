BEGIN;

-- ============================================================
-- ACADENCE VERIFY
-- Credential, Certificate & Verification Foundation
--
-- IMPORTANT:
-- Formal credentials live here.
--
-- Existing academic results/transcripts remain in the
-- existing academic/Assess bounded contexts.
--
-- Learn remains responsible for learning completion data.
-- Verify is responsible for issuing and verifying credentials.
-- ============================================================


-- ============================================================
-- 1. CREDENTIAL TYPES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.verify_credential_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    code TEXT NOT NULL,

    name TEXT NOT NULL,

    description TEXT,

    credential_category TEXT NOT NULL DEFAULT 'certificate'
        CHECK (
            credential_category IN (
                'certificate',
                'diploma',
                'degree',
                'award',
                'badge',
                'license',
                'qualification',
                'transcript',
                'other'
            )
        ),

    default_validity_days INTEGER
        CHECK (
            default_validity_days IS NULL
            OR default_validity_days > 0
        ),

    requires_expiration BOOLEAN NOT NULL DEFAULT FALSE,

    is_public BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (institution_id, code)
);


-- ============================================================
-- 2. CREDENTIAL TEMPLATES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.verify_credential_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    credential_type_id UUID NOT NULL
        REFERENCES public.verify_credential_types(id)
        ON DELETE RESTRICT,

    name TEXT NOT NULL,

    description TEXT,

    template_version INTEGER NOT NULL DEFAULT 1
        CHECK (template_version > 0),

    template_data JSONB NOT NULL DEFAULT '{}'::jsonb,

    design_data JSONB NOT NULL DEFAULT '{}'::jsonb,

    is_default BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 3. CREDENTIAL RECIPIENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.verify_recipients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    student_id UUID
        REFERENCES public.students(id)
        ON DELETE SET NULL,

    first_name TEXT NOT NULL,

    middle_name TEXT,

    last_name TEXT NOT NULL,

    email TEXT,

    external_reference TEXT,

    recipient_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (
        user_id IS NOT NULL
        OR student_id IS NOT NULL
        OR external_reference IS NOT NULL
    )
);


-- ============================================================
-- 4. CREDENTIALS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.verify_credentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    credential_type_id UUID NOT NULL
        REFERENCES public.verify_credential_types(id)
        ON DELETE RESTRICT,

    template_id UUID
        REFERENCES public.verify_credential_templates(id)
        ON DELETE SET NULL,

    recipient_id UUID NOT NULL
        REFERENCES public.verify_recipients(id)
        ON DELETE RESTRICT,

    user_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    student_id UUID
        REFERENCES public.students(id)
        ON DELETE SET NULL,

    credential_number TEXT NOT NULL,

    title TEXT NOT NULL,

    description TEXT,

    issue_date DATE NOT NULL DEFAULT CURRENT_DATE,

    effective_date DATE,

    expiration_date DATE,

    status TEXT NOT NULL DEFAULT 'issued'
        CHECK (
            status IN (
                'draft',
                'issued',
                'active',
                'expired',
                'revoked',
                'suspended',
                'replaced'
            )
        ),

    verification_status TEXT NOT NULL DEFAULT 'verifiable'
        CHECK (
            verification_status IN (
                'verifiable',
                'not_verifiable',
                'revoked',
                'expired',
                'suspended'
            )
        ),

    credential_data JSONB NOT NULL DEFAULT '{}'::jsonb,

    achievement_data JSONB NOT NULL DEFAULT '{}'::jsonb,

    document_storage_path TEXT,

    document_hash TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    issued_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    revoked_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    revoked_at TIMESTAMPTZ,

    revocation_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (institution_id, credential_number),

    CHECK (
        expiration_date IS NULL
        OR effective_date IS NULL
        OR expiration_date >= effective_date
    ),

    CHECK (
        expiration_date IS NULL
        OR expiration_date >= issue_date
    )
);


-- ============================================================
-- 5. CREDENTIAL IDENTIFIERS
--
-- Public-safe identifiers used for verification.
-- Never expose internal database IDs as the verification code.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.verify_credential_identifiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    credential_id UUID NOT NULL
        REFERENCES public.verify_credentials(id)
        ON DELETE CASCADE,

    identifier_type TEXT NOT NULL
        CHECK (
            identifier_type IN (
                'verification_code',
                'verification_token',
                'public_id',
                'qr_token'
            )
        ),

    identifier TEXT NOT NULL,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (identifier_type, identifier)
);


-- ============================================================
-- 6. VERIFICATION REQUESTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.verify_verification_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    credential_id UUID
        REFERENCES public.verify_credentials(id)
        ON DELETE SET NULL,

    identifier TEXT,

    requested_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    requester_name TEXT,

    requester_email TEXT,

    requester_organization TEXT,

    verification_result TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            verification_result IN (
                'pending',
                'valid',
                'invalid',
                'revoked',
                'expired',
                'suspended',
                'not_found'
            )
        ),

    verification_method TEXT NOT NULL DEFAULT 'public_code'
        CHECK (
            verification_method IN (
                'public_code',
                'qr_code',
                'credential_number',
                'api',
                'manual',
                'other'
            )
        ),

    request_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    ip_hash TEXT,

    user_agent TEXT,

    verified_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 7. CREDENTIAL EVENTS / AUDIT HISTORY
-- ============================================================

CREATE TABLE IF NOT EXISTS public.verify_credential_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    credential_id UUID NOT NULL
        REFERENCES public.verify_credentials(id)
        ON DELETE CASCADE,

    event_type TEXT NOT NULL
        CHECK (
            event_type IN (
                'created',
                'updated',
                'issued',
                'activated',
                'verified',
                'downloaded',
                'shared',
                'revoked',
                'suspended',
                'reinstated',
                'expired',
                'replaced',
                'other'
            )
        ),

    performed_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    event_data JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 8. CREDENTIAL SHARES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.verify_credential_shares (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    credential_id UUID NOT NULL
        REFERENCES public.verify_credentials(id)
        ON DELETE CASCADE,

    shared_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    share_token TEXT NOT NULL UNIQUE,

    recipient_email TEXT,

    expires_at TIMESTAMPTZ,

    access_count INTEGER NOT NULL DEFAULT 0
        CHECK (access_count >= 0),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    last_accessed_at TIMESTAMPTZ
);


-- ============================================================
-- 9. CREDENTIAL REPLACEMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.verify_credential_replacements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    original_credential_id UUID NOT NULL
        REFERENCES public.verify_credentials(id)
        ON DELETE RESTRICT,

    replacement_credential_id UUID NOT NULL
        REFERENCES public.verify_credentials(id)
        ON DELETE RESTRICT,

    reason TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (
        original_credential_id,
        replacement_credential_id
    ),

    CHECK (
        original_credential_id <> replacement_credential_id
    )
);


-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_verify_credential_types_institution
    ON public.verify_credential_types(institution_id);

CREATE INDEX IF NOT EXISTS idx_verify_credential_types_category
    ON public.verify_credential_types(credential_category);


CREATE INDEX IF NOT EXISTS idx_verify_templates_institution
    ON public.verify_credential_templates(institution_id);

CREATE INDEX IF NOT EXISTS idx_verify_templates_type
    ON public.verify_credential_templates(credential_type_id);


CREATE INDEX IF NOT EXISTS idx_verify_recipients_institution
    ON public.verify_recipients(institution_id);

CREATE INDEX IF NOT EXISTS idx_verify_recipients_user
    ON public.verify_recipients(user_id);

CREATE INDEX IF NOT EXISTS idx_verify_recipients_student
    ON public.verify_recipients(student_id);

CREATE INDEX IF NOT EXISTS idx_verify_recipients_email
    ON public.verify_recipients(email);


CREATE INDEX IF NOT EXISTS idx_verify_credentials_institution
    ON public.verify_credentials(institution_id);

CREATE INDEX IF NOT EXISTS idx_verify_credentials_type
    ON public.verify_credentials(credential_type_id);

CREATE INDEX IF NOT EXISTS idx_verify_credentials_recipient
    ON public.verify_credentials(recipient_id);

CREATE INDEX IF NOT EXISTS idx_verify_credentials_user
    ON public.verify_credentials(user_id);

CREATE INDEX IF NOT EXISTS idx_verify_credentials_student
    ON public.verify_credentials(student_id);

CREATE INDEX IF NOT EXISTS idx_verify_credentials_status
    ON public.verify_credentials(status);

CREATE INDEX IF NOT EXISTS idx_verify_credentials_issue_date
    ON public.verify_credentials(issue_date);

CREATE INDEX IF NOT EXISTS idx_verify_credentials_expiration
    ON public.verify_credentials(expiration_date);


CREATE INDEX IF NOT EXISTS idx_verify_identifiers_credential
    ON public.verify_credential_identifiers(credential_id);

CREATE INDEX IF NOT EXISTS idx_verify_identifiers_identifier
    ON public.verify_credential_identifiers(identifier);


CREATE INDEX IF NOT EXISTS idx_verify_requests_credential
    ON public.verify_verification_requests(credential_id);

CREATE INDEX IF NOT EXISTS idx_verify_requests_result
    ON public.verify_verification_requests(verification_result);

CREATE INDEX IF NOT EXISTS idx_verify_requests_created
    ON public.verify_verification_requests(created_at);


CREATE INDEX IF NOT EXISTS idx_verify_events_institution
    ON public.verify_credential_events(institution_id);

CREATE INDEX IF NOT EXISTS idx_verify_events_credential
    ON public.verify_credential_events(credential_id);

CREATE INDEX IF NOT EXISTS idx_verify_events_type
    ON public.verify_credential_events(event_type);

CREATE INDEX IF NOT EXISTS idx_verify_events_created
    ON public.verify_credential_events(created_at);


CREATE INDEX IF NOT EXISTS idx_verify_shares_credential
    ON public.verify_credential_shares(credential_id);

CREATE INDEX IF NOT EXISTS idx_verify_shares_expires
    ON public.verify_credential_shares(expires_at);


CREATE INDEX IF NOT EXISTS idx_verify_replacements_original
    ON public.verify_credential_replacements(original_credential_id);

CREATE INDEX IF NOT EXISTS idx_verify_replacements_replacement
    ON public.verify_credential_replacements(replacement_credential_id);


-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS trg_verify_credential_types_updated_at
ON public.verify_credential_types;

CREATE TRIGGER trg_verify_credential_types_updated_at
BEFORE UPDATE ON public.verify_credential_types
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_verify_credential_templates_updated_at
ON public.verify_credential_templates;

CREATE TRIGGER trg_verify_credential_templates_updated_at
BEFORE UPDATE ON public.verify_credential_templates
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_verify_recipients_updated_at
ON public.verify_recipients;

CREATE TRIGGER trg_verify_recipients_updated_at
BEFORE UPDATE ON public.verify_recipients
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_verify_credentials_updated_at
ON public.verify_credentials;

CREATE TRIGGER trg_verify_credentials_updated_at
BEFORE UPDATE ON public.verify_credentials
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.verify_credential_types
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.verify_credential_templates
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.verify_recipients
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.verify_credentials
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.verify_credential_identifiers
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.verify_verification_requests
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.verify_credential_events
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.verify_credential_shares
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.verify_credential_replacements
    ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- SECURITY NOTE
-- ============================================================
-- No broad authenticated policies are created here.
--
-- Public credential verification will eventually be exposed
-- through a controlled API/Edge Function rather than granting
-- anonymous database access to credential tables.
--
-- Institution and user access will be enforced by the central
-- ACADENCE security/RLS layer.
-- ============================================================


COMMIT;