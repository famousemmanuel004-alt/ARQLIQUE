BEGIN;

-- Connect uploaded application documents to specific requirements.
CREATE TABLE IF NOT EXISTS public.nest_document_requirements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id) ON DELETE CASCADE,

    application_id UUID NOT NULL
        REFERENCES public.applications(id) ON DELETE CASCADE,

    application_document_id UUID NOT NULL
        REFERENCES public.application_documents(id) ON DELETE CASCADE,

    program_requirement_id UUID NOT NULL
        REFERENCES public.nest_program_requirements(id) ON DELETE CASCADE,

    review_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            review_status IN (
                'pending',
                'in_review',
                'accepted',
                'rejected',
                'waived'
            )
        ),

    reviewer_notes TEXT,
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT nest_document_requirement_unique
        UNIQUE (application_document_id, program_requirement_id)
);

CREATE INDEX IF NOT EXISTS idx_nest_document_requirements_application
    ON public.nest_document_requirements(institution_id, application_id);

CREATE INDEX IF NOT EXISTS idx_nest_document_requirements_review
    ON public.nest_document_requirements(institution_id, review_status);

ALTER TABLE public.nest_document_requirements
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES
    ON TABLE public.nest_document_requirements
    FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE
    ON TABLE public.nest_document_requirements
    TO authenticated;

CREATE POLICY nest_document_requirements_tenant_access
ON public.nest_document_requirements
FOR ALL
TO authenticated
USING (
    public.user_has_institution_access(institution_id)
)
WITH CHECK (
    public.user_has_institution_access(institution_id)
);

COMMIT;