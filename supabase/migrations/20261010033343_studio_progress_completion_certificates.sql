BEGIN;

-- ============================================================
-- ACADENCE STUDIO
-- PROGRESS, COMPLETION, INSTRUCTOR ASSIGNMENTS & CERTIFICATES
-- ============================================================


-- ============================================================
-- 1. INSTRUCTOR ASSIGNMENTS
-- Explicitly associates instructors with Studio offerings.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.studio_offering_instructors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    offering_id UUID NOT NULL
        REFERENCES public.studio_offerings(id)
        ON DELETE RESTRICT,

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id)
        ON DELETE RESTRICT,

    instructor_user_id UUID NOT NULL,

    assigned_by UUID NOT NULL,

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended', 'removed')),

    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT studio_offering_instructors_unique
        UNIQUE (offering_id, instructor_user_id)
);


CREATE INDEX IF NOT EXISTS
    studio_offering_instructors_instructor_idx
ON public.studio_offering_instructors (
    instructor_user_id,
    status
);


CREATE INDEX IF NOT EXISTS
    studio_offering_instructors_studio_idx
ON public.studio_offering_instructors (
    studio_id,
    status
);


ALTER TABLE public.studio_offering_instructors
ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON public.studio_offering_instructors
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 2. LEARNER PROGRESS
-- Stores progress for each learner in each offering.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.studio_learning_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    offering_id UUID NOT NULL
        REFERENCES public.studio_offerings(id)
        ON DELETE RESTRICT,

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id)
        ON DELETE RESTRICT,

    user_id UUID NOT NULL,

    progress_percent NUMERIC(5,2) NOT NULL DEFAULT 0
        CHECK (progress_percent >= 0 AND progress_percent <= 100),

    progress_status TEXT NOT NULL DEFAULT 'not_started'
        CHECK (
            progress_status IN (
                'not_started',
                'in_progress',
                'completed'
            )
        ),

    last_accessed_at TIMESTAMPTZ,

    started_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT studio_learning_progress_unique
        UNIQUE (offering_id, user_id)
);


CREATE INDEX IF NOT EXISTS
    studio_learning_progress_user_idx
ON public.studio_learning_progress (
    user_id,
    progress_status
);


CREATE INDEX IF NOT EXISTS
    studio_learning_progress_offering_idx
ON public.studio_learning_progress (
    offering_id,
    progress_status
);


ALTER TABLE public.studio_learning_progress
ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON public.studio_learning_progress
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 3. COMPLETION RECORDS
-- Creates a durable record when an offering is completed.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.studio_completion_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    offering_id UUID NOT NULL
        REFERENCES public.studio_offerings(id)
        ON DELETE RESTRICT,

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id)
        ON DELETE RESTRICT,

    user_id UUID NOT NULL,

    completion_type TEXT NOT NULL DEFAULT 'offering'
        CHECK (
            completion_type IN (
                'offering',
                'course',
                'program'
            )
        ),

    completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    recorded_by UUID NOT NULL,

    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT studio_completion_records_unique
        UNIQUE (offering_id, user_id)
);


CREATE INDEX IF NOT EXISTS
    studio_completion_records_user_idx
ON public.studio_completion_records (
    user_id,
    completed_at DESC
);


CREATE INDEX IF NOT EXISTS
    studio_completion_records_studio_idx
ON public.studio_completion_records (
    studio_id,
    completed_at DESC
);


ALTER TABLE public.studio_completion_records
ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON public.studio_completion_records
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 4. CERTIFICATES
-- Each certificate has a unique verification code.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.studio_certificates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    completion_id UUID NOT NULL
        REFERENCES public.studio_completion_records(id)
        ON DELETE RESTRICT,

    offering_id UUID NOT NULL
        REFERENCES public.studio_offerings(id)
        ON DELETE RESTRICT,

    studio_id UUID NOT NULL
        REFERENCES public.studio_workspaces(id)
        ON DELETE RESTRICT,

    user_id UUID NOT NULL,

    certificate_code UUID NOT NULL DEFAULT gen_random_uuid()
        UNIQUE,

    certificate_title TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'issued'
        CHECK (
            status IN (
                'issued',
                'revoked'
            )
        ),

    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    revoked_at TIMESTAMPTZ,

    revoked_by UUID,

    revocation_reason TEXT,

    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT studio_certificates_completion_unique
        UNIQUE (completion_id)
);


CREATE INDEX IF NOT EXISTS
    studio_certificates_user_idx
ON public.studio_certificates (
    user_id,
    issued_at DESC
);


CREATE INDEX IF NOT EXISTS
    studio_certificates_studio_idx
ON public.studio_certificates (
    studio_id,
    status
);


ALTER TABLE public.studio_certificates
ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON public.studio_certificates
FROM PUBLIC, anon, authenticated;


-- ============================================================
-- 5. ASSIGN AN INSTRUCTOR
-- The instructor must already be an active Studio member
-- with the instructor role.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_assign_instructor(
    p_offering_id UUID,
    p_instructor_user_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_studio_id UUID;
    v_assignment_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    SELECT o.studio_id
    INTO v_studio_id
    FROM public.studio_offerings AS o
    WHERE o.id = p_offering_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Offering not found.';
    END IF;

    IF NOT public.studio_has_role(
        v_studio_id,
        ARRAY['owner', 'admin', 'manager']::TEXT[]
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to assign instructors.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.studio_members AS m
        WHERE m.studio_id = v_studio_id
          AND m.user_id = p_instructor_user_id
          AND m.role = 'instructor'
          AND m.status = 'active'
    ) THEN
        RAISE EXCEPTION
            'The user must be an active instructor in this workspace.';
    END IF;

    INSERT INTO public.studio_offering_instructors (
        offering_id,
        studio_id,
        instructor_user_id,
        assigned_by,
        status,
        updated_at
    )
    VALUES (
        p_offering_id,
        v_studio_id,
        p_instructor_user_id,
        auth.uid(),
        'active',
        now()
    )
    ON CONFLICT (offering_id, instructor_user_id)
    DO UPDATE SET
        status = 'active',
        assigned_by = EXCLUDED.assigned_by,
        assigned_at = now(),
        updated_at = now()
    RETURNING id INTO v_assignment_id;

    RETURN v_assignment_id;
END;
$$;


-- ============================================================
-- 6. RECORD LEARNER PROGRESS
-- Learners can update their own progress only when they
-- have valid access to the offering.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_record_progress(
    p_offering_id UUID,
    p_progress_percent NUMERIC,
    p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_studio_id UUID;
    v_progress_id UUID;
    v_progress_status TEXT;
    v_now TIMESTAMPTZ := now();
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    IF p_progress_percent IS NULL
       OR p_progress_percent < 0
       OR p_progress_percent > 100
    THEN
        RAISE EXCEPTION
            'Progress must be between 0 and 100.';
    END IF;

    -- Completion must be recorded through the dedicated
    -- completion workflow.
    IF p_progress_percent >= 100 THEN
        RAISE EXCEPTION
            'Use the completion workflow to record 100 percent completion.';
    END IF;

    IF NOT public.studio_user_has_offering_access(
        p_offering_id
    ) THEN
        RAISE EXCEPTION
            'You do not have access to this offering.';
    END IF;

    SELECT o.studio_id
    INTO v_studio_id
    FROM public.studio_offerings AS o
    WHERE o.id = p_offering_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Offering not found.';
    END IF;

    IF p_progress_percent = 0 THEN
        v_progress_status := 'not_started';
    ELSE
        v_progress_status := 'in_progress';
    END IF;

    INSERT INTO public.studio_learning_progress (
        offering_id,
        studio_id,
        user_id,
        progress_percent,
        progress_status,
        last_accessed_at,
        started_at,
        metadata,
        updated_at
    )
    VALUES (
        p_offering_id,
        v_studio_id,
        v_user_id,
        p_progress_percent,
        v_progress_status,
        v_now,
        CASE
            WHEN p_progress_percent > 0 THEN v_now
            ELSE NULL
        END,
        COALESCE(p_metadata, '{}'::JSONB),
        v_now
    )
    ON CONFLICT (offering_id, user_id)
    DO UPDATE SET
        progress_percent = GREATEST(
            public.studio_learning_progress.progress_percent,
            EXCLUDED.progress_percent
        ),
        progress_status = CASE
            WHEN public.studio_learning_progress.progress_status = 'completed'
                THEN 'completed'
            WHEN GREATEST(
                public.studio_learning_progress.progress_percent,
                EXCLUDED.progress_percent


            ) > 0
                THEN 'in_progress'
            ELSE 'not_started'
        END,
        last_accessed_at = v_now,
        started_at = COALESCE(
            public.studio_learning_progress.started_at,
            EXCLUDED.started_at
        ),
        metadata = public.studio_learning_progress.metadata
            || EXCLUDED.metadata,
        updated_at = v_now
    RETURNING id INTO v_progress_id;

    RETURN v_progress_id;
END;
$$;


-- ============================================================
-- 7. COMPLETE AN OFFERING AND ISSUE A CERTIFICATE
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_complete_offering(
    p_offering_id UUID,
    p_user_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor UUID;
    v_user_id UUID;
    v_studio_id UUID;
    v_completion_id UUID;
    v_certificate_id UUID;
    v_title TEXT;
BEGIN
    v_actor := auth.uid();

    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    v_user_id := COALESCE(p_user_id, v_actor);

    SELECT o.studio_id, o.title
    INTO v_studio_id, v_title
    FROM public.studio_offerings AS o
    WHERE o.id = p_offering_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Offering not found.';
    END IF;

    -- Learners can complete only their own enrolments.
    IF v_user_id <> v_actor THEN
        IF NOT public.studio_has_role(
            v_studio_id,
            ARRAY['owner', 'admin', 'manager']::TEXT[]
        ) THEN
            RAISE EXCEPTION
                'You cannot record completion for another user.';
        END IF;
    ELSIF NOT public.studio_user_has_offering_access(
        p_offering_id
    ) THEN
        RAISE EXCEPTION
            'You do not have access to this offering.';
    END IF;

    -- Staff completion requires a relevant staff role.
    IF v_user_id <> v_actor
       OR public.studio_has_role(
           v_studio_id,
           ARRAY['owner', 'admin', 'manager']::TEXT[]
       )
    THEN
        IF NOT public.studio_has_role(
            v_studio_id,
            ARRAY['owner', 'admin', 'manager']::TEXT[]
        )
        AND NOT EXISTS (
            SELECT 1
            FROM public.studio_offering_instructors AS i
            WHERE i.offering_id = p_offering_id
              AND i.instructor_user_id = v_actor
              AND i.status = 'active'
        ) THEN
            RAISE EXCEPTION
                'You are not authorized to record this completion.';
        END IF;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.studio_enrolments AS e
        WHERE e.offering_id = p_offering_id
          AND e.user_id = v_user_id
          AND e.status = 'active'
    ) THEN
        RAISE EXCEPTION
            'An active enrolment is required.';
    END IF;

    INSERT INTO public.studio_completion_records (
        offering_id,
        studio_id,
        user_id,
        completion_type,
        recorded_by,
        metadata
    )
    VALUES (
        p_offering_id,
        v_studio_id,
        v_user_id,
        'offering',
        v_actor,
        '{}'::JSONB
    )
    ON CONFLICT (offering_id, user_id)
    DO NOTHING;

    SELECT c.id
    INTO v_completion_id
    FROM public.studio_completion_records AS c
    WHERE c.offering_id = p_offering_id
      AND c.user_id = v_user_id;

    INSERT INTO public.studio_learning_progress (
        offering_id,
        studio_id,
        user_id,
        progress_percent,
        progress_status,
        last_accessed_at,
        started_at,
        completed_at,
        updated_at
    )
    VALUES (
        p_offering_id,
        v_studio_id,
        v_user_id,
        100,
        'completed',
        now(),
        now(),
        now(),
        now()
    )
    ON CONFLICT (offering_id, user_id)
    DO UPDATE SET
        progress_percent = 100,
        progress_status = 'completed',
        completed_at = COALESCE(
            public.studio_learning_progress.completed_at,
            now()
        ),
        last_accessed_at = now(),
        updated_at = now();

    INSERT INTO public.studio_certificates (
        completion_id,
        offering_id,
        studio_id,
        user_id,
        certificate_title
    )
    VALUES (
        v_completion_id,
        p_offering_id,
        v_studio_id,
        v_user_id,
        COALESCE(
            NULLIF(TRIM(v_title), ''),
            'Certificate of Completion'
        )
    )
    ON CONFLICT (completion_id)
    DO NOTHING;

    SELECT cert.id
    INTO v_certificate_id
    FROM public.studio_certificates AS cert
    WHERE cert.completion_id = v_completion_id;

    RETURN v_certificate_id;
END;
$$;


-- ============================================================
-- 8. VERIFY A CERTIFICATE
-- Public verification returns limited certificate information.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_verify_certificate(
    p_certificate_code UUID
)
RETURNS TABLE (
    certificate_title TEXT,
    certificate_status TEXT,
    issued_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    studio_name TEXT,
    offering_title TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        c.certificate_title,
        c.status,
        c.issued_at,
        cr.completed_at,
        s.name,
        o.title
    FROM public.studio_certificates AS c
    JOIN public.studio_completion_records AS cr
      ON cr.id = c.completion_id
    JOIN public.studio_workspaces AS s
      ON s.id = c.studio_id
    JOIN public.studio_offerings AS o
      ON o.id = c.offering_id
    WHERE c.certificate_code = p_certificate_code;
$$;


-- ============================================================
-- 9. REVOKE A CERTIFICATE
-- Only authorized workspace administrators may revoke it.
-- ============================================================

CREATE OR REPLACE FUNCTION public.studio_revoke_certificate(
    p_certificate_id UUID,
    p_reason TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_studio_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    SELECT c.studio_id
    INTO v_studio_id
    FROM public.studio_certificates AS c
    WHERE c.id = p_certificate_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF NOT public.studio_has_role(
        v_studio_id,
        ARRAY['owner', 'admin']::TEXT[]
    ) THEN
        RAISE EXCEPTION
            'You are not authorized to revoke certificates.';
    END IF;

    UPDATE public.studio_certificates
    SET status = 'revoked',
        revoked_at = COALESCE(revoked_at, now()),
        revoked_by = auth.uid(),
        revocation_reason = LEFT(
            COALESCE(NULLIF(TRIM(p_reason), ''), 'Revoked by administrator'),
            1000
        )
    WHERE id = p_certificate_id
      AND status = 'issued';

    RETURN FOUND;
END;
$$;


-- ============================================================
-- 10. FUNCTION PERMISSIONS
-- ============================================================

REVOKE ALL ON FUNCTION
    public.studio_assign_instructor(UUID, UUID)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION
    public.studio_record_progress(UUID, NUMERIC, JSONB)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION
    public.studio_complete_offering(UUID, UUID)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION
    public.studio_verify_certificate(UUID)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
    public.studio_revoke_certificate(UUID, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.studio_assign_instructor(UUID, UUID)
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.studio_record_progress(UUID, NUMERIC, JSONB)
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.studio_complete_offering(UUID, UUID)
TO authenticated;

GRANT EXECUTE ON FUNCTION
    public.studio_verify_certificate(UUID)
TO anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.studio_revoke_certificate(UUID, TEXT)
TO authenticated;

COMMIT;
