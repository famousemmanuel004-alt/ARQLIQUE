
BEGIN;

-- ============================================================
-- ACADENCE NEST
-- Student matriculation and academic enrollment foundation
--
-- Preserves existing tables and records.
-- Adds an explicit applicant-to-profile relationship.
-- Does not create student/enrollment records during migration.
-- ============================================================


-- ------------------------------------------------------------
-- 1. ADD VERIFIED APPLICANT-TO-PROFILE LINK
-- ------------------------------------------------------------

ALTER TABLE public.applicants
    ADD COLUMN IF NOT EXISTS user_profile_id uuid;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'applicants_user_profile_id_fkey'
          AND conrelid = 'public.applicants'::regclass
    ) THEN
        ALTER TABLE public.applicants
            ADD CONSTRAINT applicants_user_profile_id_fkey
            FOREIGN KEY (user_profile_id)
            REFERENCES public.user_profiles(id)
            ON DELETE SET NULL;
    END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS applicants_user_profile_id_uidx
    ON public.applicants(user_profile_id)
    WHERE user_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS applicants_institution_profile_idx
    ON public.applicants(institution_id, user_profile_id);


-- ------------------------------------------------------------
-- 2. PROCESS STUDENT ONBOARDING
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.nest_process_student_onboarding(
    p_onboarding_id uuid,
    p_profile_id uuid,
    p_academic_session_id uuid,
    p_academic_level_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_onboarding public.student_onboarding%ROWTYPE;

    v_offer_status text;
    v_decision_status text;

    v_application_institution uuid;
    v_application_applicant uuid;
    v_application_offering uuid;
    v_application_campus uuid;
    v_applicant_profile_id uuid;

    v_session_exists boolean;
    v_offering_exists boolean;
    v_level_exists boolean;

    v_student_id uuid;
    v_admission_number text;
    v_next_number bigint;
    v_year text;

    v_student_enrollment_id uuid;
BEGIN
    -- --------------------------------------------------------
    -- A. Validate and lock onboarding.
    -- --------------------------------------------------------

    SELECT so.*
    INTO v_onboarding
    FROM public.student_onboarding AS so
    WHERE so.id = p_onboarding_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Student onboarding record does not exist.'
            USING ERRCODE = 'P0002';
    END IF;

    IF NOT public.user_has_institution_access(
        v_onboarding.institution_id
    ) THEN
        RAISE EXCEPTION 'You do not have access to this institution.'
            USING ERRCODE = '42501';
    END IF;

    IF v_onboarding.student_id IS NOT NULL THEN
        RAISE EXCEPTION
            'This onboarding record already has a linked student.'
            USING ERRCODE = '23505';
    END IF;

    IF v_onboarding.onboarding_status::text
       NOT IN ('pending', 'processing') THEN
        RAISE EXCEPTION
            'Only pending or processing onboarding records can be processed.'
            USING ERRCODE = '23514';
    END IF;


    -- --------------------------------------------------------
    -- B. Verify accepted admission offer and decision.
    -- --------------------------------------------------------

    SELECT
        o.offer_status::text,
        d.decision_status::text
    INTO
        v_offer_status,
        v_decision_status
    FROM public.admission_offers AS o
    JOIN public.admission_decisions AS d
      ON d.id = o.admission_decision_id
    WHERE o.id = v_onboarding.admission_offer_id
      AND o.application_id = v_onboarding.application_id
      AND o.institution_id = v_onboarding.institution_id
      AND d.application_id = o.application_id
      AND d.institution_id = o.institution_id
    FOR UPDATE OF o, d;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'The onboarding record has invalid admission relationships.'
            USING ERRCODE = '23514';
    END IF;

    IF v_offer_status <> 'accepted' THEN
        RAISE EXCEPTION
            'The admission offer must be accepted before matriculation.'
            USING ERRCODE = '23514';
    END IF;

    IF v_decision_status NOT IN (
        'accepted',
        'conditionally_accepted'
    ) THEN
        RAISE EXCEPTION
            'The admission decision must be accepted or conditionally accepted.'
            USING ERRCODE = '23514';
    END IF;


    -- --------------------------------------------------------
    -- C. Validate application, applicant, and profile linkage.
    -- --------------------------------------------------------

    SELECT
        a.institution_id,
        a.applicant_id,
        a.academic_offering_id,
        a.campus_id,
        ap.user_profile_id
    INTO
        v_application_institution,
        v_application_applicant,
        v_application_offering,
        v_application_campus,
        v_applicant_profile_id
    FROM public.applications AS a
    JOIN public.applicants AS ap
      ON ap.id = a.applicant_id
     AND ap.institution_id = a.institution_id
    WHERE a.id = v_onboarding.application_id
      AND a.applicant_id = v_onboarding.applicant_id
      AND a.institution_id = v_onboarding.institution_id
    FOR UPDATE OF ap;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'The application and applicant relationships are invalid.'
            USING ERRCODE = '23514';
    END IF;

    IF v_applicant_profile_id IS NULL THEN
        RAISE EXCEPTION
            'This applicant has no linked user profile. Verify and link the applicant profile before matriculation.'
            USING ERRCODE = '23514';
    END IF;

    IF p_profile_id IS DISTINCT FROM v_applicant_profile_id THEN
        RAISE EXCEPTION
            'The supplied profile does not belong to this applicant.'
            USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.user_profiles AS up
        WHERE up.id = v_applicant_profile_id
    ) THEN
        RAISE EXCEPTION
            'The applicant linked profile does not exist.'
            USING ERRCODE = '23503';
    END IF;


    -- --------------------------------------------------------
    -- D. Prevent an existing profile from being matriculated
    --    as another student in the same institution.
    -- --------------------------------------------------------

    IF EXISTS (
        SELECT 1
        FROM public.students AS s
        WHERE s.profile_id = v_applicant_profile_id
          AND s.institution_id = v_onboarding.institution_id
    ) THEN
        RAISE EXCEPTION
            'This profile is already registered as a student at this institution.'
            USING ERRCODE = '23505';
    END IF;


    -- --------------------------------------------------------
    -- E. Validate academic session.
    -- --------------------------------------------------------

    SELECT EXISTS (
        SELECT 1
        FROM public.academic_sessions AS s
        WHERE s.id = p_academic_session_id
          AND s.institution_id = v_onboarding.institution_id
          AND s.is_active = true
          AND s.status::text IN ('upcoming', 'active')
    )
    INTO v_session_exists;

    IF NOT v_session_exists THEN
        RAISE EXCEPTION
            'The academic session is invalid, inactive, or belongs to another institution.'
            USING ERRCODE = '23514';
    END IF;


    -- --------------------------------------------------------
    -- F. Validate academic offering.
    -- --------------------------------------------------------

    SELECT EXISTS (
        SELECT 1
        FROM public.academic_offerings AS ao
        WHERE ao.id = v_application_offering
          AND ao.institution_id = v_onboarding.institution_id
          AND ao.is_active = true
    )
    INTO v_offering_exists;

    IF NOT v_offering_exists THEN
        RAISE EXCEPTION
            'The application academic offering is invalid or inactive.'
            USING ERRCODE = '23514';
    END IF;


    -- --------------------------------------------------------
    -- G. Validate academic level.
    -- --------------------------------------------------------

    SELECT EXISTS (
        SELECT 1
        FROM public.academic_levels AS al
        WHERE al.id = p_academic_level_id
          AND al.institution_id = v_onboarding.institution_id
          AND al.is_active = true
    )
    INTO v_level_exists;

    IF NOT v_level_exists THEN
        RAISE EXCEPTION
            'The academic level is invalid or belongs to another institution.'
            USING ERRCODE = '23514';
    END IF;


    -- --------------------------------------------------------
    -- H. Generate an institution-specific admission number.
    --    Format: NEST-YYYY-000001
    -- --------------------------------------------------------

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtext(
            v_onboarding.institution_id::text
        )::bigint
    );

    v_year := pg_catalog.to_char(
        pg_catalog.clock_timestamp(),
        'YYYY'
    );

    SELECT COALESCE(
        MAX(
            substring(
                s.admission_number
                FROM '^NEST-' || v_year || '-([0-9]+)$'
            )::bigint
        ),
        0
    ) + 1
    INTO v_next_number
    FROM public.students AS s
    WHERE s.institution_id = v_onboarding.institution_id
      AND s.admission_number ~ (
          '^NEST-' || v_year || '-[0-9]+$'
      );

    v_admission_number :=
        'NEST-' || v_year || '-' ||
        pg_catalog.lpad(v_next_number::text, 6, '0');


    -- --------------------------------------------------------
    -- I. Create student.
    -- --------------------------------------------------------

    INSERT INTO public.students (
        profile_id,
        institution_id,
        campus_id,
        admission_number,
        status
    )
    VALUES (
        v_applicant_profile_id,
        v_onboarding.institution_id,
        v_application_campus,
        v_admission_number,
        'active'
    )
    RETURNING id INTO v_student_id;


    -- --------------------------------------------------------
    -- J. Create academic enrollment.
    -- --------------------------------------------------------

    INSERT INTO public.student_enrollments (
        student_id,
        institution_id,
        academic_session_id,
        academic_offering_id,
        academic_level_id,
        campus_id,
        status
    )
    VALUES (
        v_student_id,
        v_onboarding.institution_id,
        p_academic_session_id,
        v_application_offering,
        p_academic_level_id,
        v_application_campus,
        'active'
    )
    RETURNING id INTO v_student_enrollment_id;


    -- --------------------------------------------------------
    -- K. Complete onboarding.
    -- --------------------------------------------------------

    UPDATE public.student_onboarding
    SET
        student_id = v_student_id,
        onboarding_status = 'completed',
        onboarding_started_at = COALESCE(
            onboarding_started_at,
            pg_catalog.clock_timestamp()
        ),
        onboarding_completed_at = pg_catalog.clock_timestamp(),
        processed_by = auth.uid(),
        updated_by = auth.uid()
    WHERE id = p_onboarding_id;


    -- --------------------------------------------------------
    -- L. Record lifecycle event.
    -- --------------------------------------------------------

    INSERT INTO public.nest_lifecycle_events (
        institution_id,
        application_id,
        student_id,
        event_type,
        event_at,
        actor_user_id,
        description,
        metadata
    )
    VALUES (
        v_onboarding.institution_id,
        v_onboarding.application_id,
        v_student_id,
        'student_matriculated',
        pg_catalog.clock_timestamp(),
        auth.uid(),
        'Student matriculated and academic enrollment created.',
        pg_catalog.jsonb_build_object(
            'student_id', v_student_id,
            'student_enrollment_id', v_student_enrollment_id,
            'student_onboarding_id', p_onboarding_id,
            'admission_offer_id', v_onboarding.admission_offer_id,
            'admission_number', v_admission_number,
            'academic_session_id', p_academic_session_id,
            'academic_offering_id', v_application_offering,
            'academic_level_id', p_academic_level_id
        )
    );

    RETURN v_student_id;
END;
$function$;


-- ------------------------------------------------------------
-- 3. Restrict direct execution.
-- ------------------------------------------------------------

REVOKE ALL ON FUNCTION public.nest_process_student_onboarding(
    uuid, uuid, uuid, uuid
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.nest_process_student_onboarding(
    uuid, uuid, uuid, uuid
) TO authenticated;


COMMIT;

