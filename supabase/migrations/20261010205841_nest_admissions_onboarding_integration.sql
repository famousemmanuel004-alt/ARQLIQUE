BEGIN;

-- ============================================================================
-- ACADENCE NEST
-- Migration: Admissions and Student Onboarding Integration
-- Version:   20261010205841
--
-- PURPOSE
--   1. Validate tenant consistency across admission offers and applications.
--   2. Validate tenant consistency across student onboarding records.
--   3. Record admission-offer lifecycle events.
--   4. Create onboarding records when eligible offers are accepted.
--   5. Record subsequent onboarding status transitions.
--
-- SAFETY
--   - Preserves existing application, student, and institution tables.
--   - Does not modify existing admission decisions.
--   - Does not backfill historical records.
--   - Does not automatically create students or academic enrollments.
--   - Uses existing unique constraints.
--   - Avoids duplicate onboarding records on retries.
--   - Validates tenant relationships before creating integration records.
--
-- IMPORTANT
--   This migration must be checked against the linked Supabase project's
--   actual schema, RLS policies, and permissions before deployment.
-- ============================================================================


-- ============================================================================
-- 1. PREFLIGHT VALIDATION
-- ============================================================================

DO $migration_preflight$
DECLARE
    v_object text;
BEGIN
    FOREACH v_object IN ARRAY ARRAY[
        'public.institutions',
        'public.applicants',
        'public.applications',
        'public.admission_decisions',
        'public.admission_offers',
        'public.student_onboarding',
        'public.students',
        'public.nest_lifecycle_events'
    ]
    LOOP
        IF to_regclass(v_object) IS NULL THEN
            RAISE EXCEPTION
                'Migration preflight failed: required relation % does not exist.',
                v_object;
        END IF;
    END LOOP;

    IF to_regtype('public.admission_offer_status') IS NULL
       OR to_regtype('public.admission_decision_status') IS NULL
       OR to_regtype('public.student_onboarding_status') IS NULL
    THEN
        RAISE EXCEPTION
            'Migration preflight failed: one or more required enums are missing.';
    END IF;

    IF to_regprocedure('auth.uid()') IS NULL THEN
        RAISE EXCEPTION
            'Migration preflight failed: auth.uid() does not exist.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_enum AS e
        JOIN pg_catalog.pg_type AS t
          ON t.oid = e.enumtypid
        JOIN pg_catalog.pg_namespace AS n
          ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
          AND t.typname = 'admission_offer_status'
          AND e.enumlabel = 'accepted'
    ) THEN
        RAISE EXCEPTION
            'Required enum label accepted is missing from admission_offer_status.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_enum AS e
        JOIN pg_catalog.pg_type AS t
          ON t.oid = e.enumtypid
        JOIN pg_catalog.pg_namespace AS n
          ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
          AND t.typname = 'admission_decision_status'
          AND e.enumlabel = 'accepted'
    ) THEN
        RAISE EXCEPTION
            'Required enum label accepted is missing from admission_decision_status.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_enum AS e
        JOIN pg_catalog.pg_type AS t
          ON t.oid = e.enumtypid
        JOIN pg_catalog.pg_namespace AS n
          ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
          AND t.typname = 'admission_decision_status'
          AND e.enumlabel = 'conditionally_accepted'
    ) THEN
        RAISE EXCEPTION
            'Required enum label conditionally_accepted is missing from admission_decision_status.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_enum AS e
        JOIN pg_catalog.pg_type AS t
          ON t.oid = e.enumtypid
        JOIN pg_catalog.pg_namespace AS n
          ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
          AND t.typname = 'student_onboarding_status'
          AND e.enumlabel = 'pending'
    ) THEN
        RAISE EXCEPTION
            'Required enum label pending is missing from student_onboarding_status.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conrelid = 'public.student_onboarding'::regclass
          AND conname = 'uq_student_onboarding_offer'
          AND contype = 'u'
    ) THEN
        RAISE EXCEPTION
            'Required unique constraint uq_student_onboarding_offer is missing.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conrelid = 'public.admission_decisions'::regclass
          AND conname = 'uq_application_decision'
          AND contype = 'u'
    ) THEN
        RAISE EXCEPTION
            'Required unique constraint uq_application_decision is missing.';
    END IF;
END;
$migration_preflight$;


-- ============================================================================
-- 2. VALIDATE ADMISSION-OFFER TENANT CONSISTENCY
-- ============================================================================

CREATE OR REPLACE FUNCTION public.nest_validate_admission_offer_tenant()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_application_institution uuid;
    v_applicant_institution uuid;
    v_decision_institution uuid;
    v_decision_application uuid;
BEGIN
    SELECT
        a.institution_id,
        ap.institution_id
    INTO
        v_application_institution,
        v_applicant_institution
    FROM public.applications AS a
    JOIN public.applicants AS ap
      ON ap.id = a.applicant_id
    WHERE a.id = NEW.application_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Admission offer references a missing application or applicant.'
            USING ERRCODE = '23503';
    END IF;

    IF NEW.institution_id IS DISTINCT FROM v_application_institution
       OR NEW.institution_id IS DISTINCT FROM v_applicant_institution
    THEN
        RAISE EXCEPTION
            'Admission offer, application, and applicant must belong to the same institution.'
            USING ERRCODE = '23514';
    END IF;

    SELECT
        d.institution_id,
        d.application_id
    INTO
        v_decision_institution,
        v_decision_application
    FROM public.admission_decisions AS d
    WHERE d.id = NEW.admission_decision_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Admission offer references a missing admission decision.'
            USING ERRCODE = '23503';
    END IF;

    IF v_decision_institution IS DISTINCT FROM NEW.institution_id
       OR v_decision_application IS DISTINCT FROM NEW.application_id
    THEN
        RAISE EXCEPTION
            'Admission offer, decision, and application must belong to the same institution and application.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$function$;


DROP TRIGGER IF EXISTS trg_nest_validate_admission_offer_tenant
ON public.admission_offers;

CREATE TRIGGER trg_nest_validate_admission_offer_tenant
BEFORE INSERT OR UPDATE OF
    institution_id,
    application_id,
    admission_decision_id
ON public.admission_offers
FOR EACH ROW
EXECUTE FUNCTION public.nest_validate_admission_offer_tenant();


-- ============================================================================
-- 3. VALIDATE STUDENT-ONBOARDING TENANT CONSISTENCY
-- ============================================================================

CREATE OR REPLACE FUNCTION public.nest_validate_student_onboarding_tenant()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_offer_institution uuid;
    v_offer_application uuid;
    v_application_applicant uuid;
    v_application_institution uuid;
    v_applicant_institution uuid;
    v_student_institution uuid;
BEGIN
    SELECT
        o.institution_id,
        o.application_id,
        a.applicant_id,
        a.institution_id,
        ap.institution_id
    INTO
        v_offer_institution,
        v_offer_application,
        v_application_applicant,
        v_application_institution,
        v_applicant_institution
    FROM public.admission_offers AS o
    JOIN public.applications AS a
      ON a.id = o.application_id
    JOIN public.applicants AS ap
      ON ap.id = a.applicant_id
    WHERE o.id = NEW.admission_offer_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Student onboarding references a missing offer, application, or applicant.'
            USING ERRCODE = '23503';
    END IF;

    IF NEW.institution_id IS DISTINCT FROM v_offer_institution
       OR NEW.institution_id IS DISTINCT FROM v_application_institution
       OR NEW.institution_id IS DISTINCT FROM v_applicant_institution
    THEN
        RAISE EXCEPTION
            'Student onboarding, offer, application, and applicant must belong to the same institution.'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.application_id IS DISTINCT FROM v_offer_application
       OR NEW.applicant_id IS DISTINCT FROM v_application_applicant
    THEN
        RAISE EXCEPTION
            'Student onboarding must reference the application and applicant associated with its offer.'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.student_id IS NOT NULL THEN
        SELECT s.institution_id
        INTO v_student_institution
        FROM public.students AS s
        WHERE s.id = NEW.student_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Student onboarding references a student that does not exist.'
                USING ERRCODE = '23503';
        END IF;

        IF v_student_institution IS DISTINCT FROM NEW.institution_id THEN
            RAISE EXCEPTION
                'The linked student must belong to the same institution as the onboarding record.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;


DROP TRIGGER IF EXISTS trg_nest_validate_student_onboarding_tenant
ON public.student_onboarding;

CREATE TRIGGER trg_nest_validate_student_onboarding_tenant
BEFORE INSERT OR UPDATE OF
    institution_id,
    admission_offer_id,
    application_id,
    applicant_id,
    student_id
ON public.student_onboarding
FOR EACH ROW
EXECUTE FUNCTION public.nest_validate_student_onboarding_tenant();


-- ============================================================================
-- 4. RECORD ADMISSION-OFFER LIFECYCLE EVENTS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.nest_record_admission_offer_lifecycle_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $function$
DECLARE
    v_event_type text;
    v_event_at timestamptz;
    v_description text;
BEGIN
    IF TG_OP = 'INSERT' THEN

        INSERT INTO public.nest_lifecycle_events (
            institution_id,
            application_id,
            event_type,
            event_at,
            actor_user_id,
            description,
            metadata
        )
        VALUES (
            NEW.institution_id,
            NEW.application_id,
            'admission_offer_created',
            COALESCE(NEW.offered_at, pg_catalog.clock_timestamp()),
            auth.uid(),
            'Admission offer created.',
            pg_catalog.jsonb_build_object(
                'admission_offer_id', NEW.id,
                'admission_decision_id', NEW.admission_decision_id,
                'offer_status', NEW.offer_status::text
            )
        );

        CASE NEW.offer_status::text
            WHEN 'accepted' THEN
                v_event_type := 'admission_offer_accepted';
                v_event_at := COALESCE(
                    NEW.accepted_at,
                    pg_catalog.clock_timestamp()
                );
                v_description := 'Admission offer accepted at creation.';

            WHEN 'declined' THEN
                v_event_type := 'admission_offer_declined';
                v_event_at := COALESCE(
                    NEW.declined_at,
                    pg_catalog.clock_timestamp()
                );
                v_description := 'Admission offer declined at creation.';

            WHEN 'expired' THEN
                v_event_type := 'admission_offer_expired';
                v_event_at := pg_catalog.clock_timestamp();
                v_description := 'Admission offer created in expired state.';

            WHEN 'withdrawn' THEN
                v_event_type := 'admission_offer_withdrawn';
                v_event_at := pg_catalog.clock_timestamp();
                v_description := 'Admission offer withdrawn at creation.';

            ELSE
                v_event_type := NULL;
        END CASE;

    ELSE
        IF NEW.offer_status IS NOT DISTINCT FROM OLD.offer_status THEN
            RETURN NEW;
        END IF;

        CASE NEW.offer_status::text
            WHEN 'accepted' THEN
                v_event_type := 'admission_offer_accepted';
                v_description := 'Admission offer accepted.';

            WHEN 'declined' THEN
                v_event_type := 'admission_offer_declined';
                v_description := 'Admission offer declined.';

            WHEN 'expired' THEN
                v_event_type := 'admission_offer_expired';
                v_description := 'Admission offer expired.';

            WHEN 'withdrawn' THEN
                v_event_type := 'admission_offer_withdrawn';
                v_description := 'Admission offer withdrawn.';

            ELSE
                v_event_type := NULL;
                v_description := NULL;
        END CASE;

        -- Timestamp actual status transitions, not an old accepted_at value.
        v_event_at := pg_catalog.clock_timestamp();
    END IF;

    IF v_event_type IS NOT NULL THEN
        INSERT INTO public.nest_lifecycle_events (
            institution_id,
            application_id,
            event_type,
            event_at,
            actor_user_id,
            description,
            metadata
        )
        VALUES (
            NEW.institution_id,
            NEW.application_id,
            v_event_type,
            COALESCE(v_event_at, pg_catalog.clock_timestamp()),
            auth.uid(),
            v_description,
            pg_catalog.jsonb_build_object(
                'admission_offer_id', NEW.id,
                'admission_decision_id', NEW.admission_decision_id,
                'offer_status', NEW.offer_status::text,
                'previous_offer_status',
                    CASE
                        WHEN TG_OP = 'UPDATE'
                        THEN OLD.offer_status::text
                        ELSE NULL
                    END
            )
        );
    END IF;

    RETURN NEW;
END;
$function$;


DROP TRIGGER IF EXISTS trg_nest_record_admission_offer_lifecycle_event
ON public.admission_offers;

CREATE TRIGGER trg_nest_record_admission_offer_lifecycle_event
AFTER INSERT OR UPDATE OF offer_status
ON public.admission_offers
FOR EACH ROW
EXECUTE FUNCTION public.nest_record_admission_offer_lifecycle_event();


-- ============================================================================
-- 5. CREATE ONBOARDING WHEN AN ELIGIBLE OFFER IS ACCEPTED
-- ============================================================================

CREATE OR REPLACE FUNCTION public.nest_create_onboarding_after_offer_acceptance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $function$
DECLARE
    v_decision_status text;
    v_application_institution uuid;
    v_application_applicant uuid;
    v_applicant_institution uuid;
    v_onboarding_id uuid;
BEGIN
    -- Process only newly accepted offers or genuine transitions to accepted.
    IF NEW.offer_status::text <> 'accepted' THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE'
       AND OLD.offer_status IS NOT DISTINCT FROM NEW.offer_status
    THEN
        RETURN NEW;
    END IF;

    SELECT
        d.decision_status::text,
        a.institution_id,
        a.applicant_id,
        ap.institution_id
    INTO
        v_decision_status,
        v_application_institution,
        v_application_applicant,
        v_applicant_institution
    FROM public.admission_decisions AS d
    JOIN public.applications AS a
      ON a.id = d.application_id
    JOIN public.applicants AS ap
      ON ap.id = a.applicant_id
    WHERE d.id = NEW.admission_decision_id
      AND d.application_id = NEW.application_id
      AND d.institution_id = NEW.institution_id
      AND a.institution_id = NEW.institution_id
      AND ap.institution_id = NEW.institution_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Cannot create onboarding: offer, decision, application, or applicant relationships are invalid.'
            USING ERRCODE = '23514';
    END IF;

    IF v_decision_status NOT IN ('accepted', 'conditionally_accepted') THEN
        RAISE EXCEPTION
            'Cannot accept this offer: its admission decision must be accepted or conditionally accepted.'
            USING ERRCODE = '23514';
    END IF;

    INSERT INTO public.student_onboarding (
        institution_id,
        admission_offer_id,
        applicant_id,
        application_id,
        onboarding_status,
        created_by,
        updated_by
    )
    VALUES (
        NEW.institution_id,
        NEW.id,
        v_application_applicant,
        NEW.application_id,
        'pending',
        auth.uid(),
        auth.uid()
    )
    ON CONFLICT (admission_offer_id) DO NOTHING
    RETURNING id INTO v_onboarding_id;

    IF v_onboarding_id IS NOT NULL THEN
        INSERT INTO public.nest_lifecycle_events (
            institution_id,
            application_id,
            event_type,
            event_at,
            actor_user_id,
            description,
            metadata
        )
        VALUES (
            NEW.institution_id,
            NEW.application_id,
            'student_onboarding_created',
            pg_catalog.clock_timestamp(),
            auth.uid(),
            'Student onboarding created after admission offer acceptance.',
            pg_catalog.jsonb_build_object(
                'student_onboarding_id', v_onboarding_id,
                'admission_offer_id', NEW.id,
                'applicant_id', v_application_applicant,
                'onboarding_status', 'pending'
            )
        );
    END IF;

    RETURN NEW;
END;
$function$;


DROP TRIGGER IF EXISTS trg_nest_create_onboarding_after_offer_acceptance
ON public.admission_offers;

CREATE TRIGGER trg_nest_create_onboarding_after_offer_acceptance
AFTER INSERT OR UPDATE OF offer_status
ON public.admission_offers
FOR EACH ROW
EXECUTE FUNCTION public.nest_create_onboarding_after_offer_acceptance();


-- ============================================================================
-- 6. RECORD STUDENT-ONBOARDING STATUS TRANSITIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.nest_record_onboarding_lifecycle_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $function$
DECLARE
    v_student_institution uuid;
BEGIN
    -- This trigger records genuine status changes only.
    IF NEW.onboarding_status IS NOT DISTINCT FROM OLD.onboarding_status THEN
        RETURN NEW;
    END IF;

    IF NEW.student_id IS NOT NULL THEN
        SELECT s.institution_id
        INTO v_student_institution
        FROM public.students AS s
        WHERE s.id = NEW.student_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Cannot record onboarding transition: linked student does not exist.'
                USING ERRCODE = '23503';
        END IF;

        IF v_student_institution IS DISTINCT FROM NEW.institution_id THEN
            RAISE EXCEPTION
                'Cannot record onboarding transition across different institutions.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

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
        NEW.institution_id,
        NEW.application_id,
        NEW.student_id,
        'student_onboarding_status_changed',
        pg_catalog.clock_timestamp(),
        auth.uid(),
        'Student onboarding status changed.',
        pg_catalog.jsonb_build_object(
            'student_onboarding_id', NEW.id,
            'admission_offer_id', NEW.admission_offer_id,
            'previous_status', OLD.onboarding_status::text,
            'new_status', NEW.onboarding_status::text
        )
    );

    RETURN NEW;
END;
$function$;


DROP TRIGGER IF EXISTS trg_nest_record_onboarding_lifecycle_event
ON public.student_onboarding;

CREATE TRIGGER trg_nest_record_onboarding_lifecycle_event
AFTER UPDATE OF onboarding_status
ON public.student_onboarding
FOR EACH ROW
EXECUTE FUNCTION public.nest_record_onboarding_lifecycle_event();


-- ============================================================================
-- 7. DOCUMENT INTEGRATION FUNCTIONS AND TRIGGERS
-- ============================================================================

COMMENT ON FUNCTION public.nest_validate_admission_offer_tenant()
IS 'ACADENCE NEST: validates institution consistency for admission offers, decisions, applications, and applicants.';

COMMENT ON FUNCTION public.nest_validate_student_onboarding_tenant()
IS 'ACADENCE NEST: validates institution and relationship consistency for student onboarding records.';

COMMENT ON FUNCTION public.nest_record_admission_offer_lifecycle_event()
IS 'ACADENCE NEST: records admission-offer creation and terminal status transitions in nest_lifecycle_events.';

COMMENT ON FUNCTION public.nest_create_onboarding_after_offer_acceptance()
IS 'ACADENCE NEST: creates one pending onboarding record when an eligible admission offer is accepted. Does not create a student or enrollment.';

COMMENT ON FUNCTION public.nest_record_onboarding_lifecycle_event()
IS 'ACADENCE NEST: records genuine student-onboarding status changes in nest_lifecycle_events.';


-- ============================================================================
-- 8. POST-CREATION VERIFICATION
-- ============================================================================

DO $migration_verification$
DECLARE
    v_missing text;
BEGIN
    SELECT string_agg(required.trigger_name, ', ')
    INTO v_missing
    FROM (
        VALUES
            (
                'trg_nest_validate_admission_offer_tenant',
                'public.admission_offers'::regclass
            ),
            (
                'trg_nest_validate_student_onboarding_tenant',
                'public.student_onboarding'::regclass
            ),
            (
                'trg_nest_record_admission_offer_lifecycle_event',
                'public.admission_offers'::regclass
            ),
            (
                'trg_nest_create_onboarding_after_offer_acceptance',
                'public.admission_offers'::regclass
            ),
            (
                'trg_nest_record_onboarding_lifecycle_event',
                'public.student_onboarding'::regclass
            )
    ) AS required(trigger_name, relation_id)
    WHERE NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_trigger AS t
        WHERE t.tgname = required.trigger_name
          AND t.tgrelid = required.relation_id
          AND NOT t.tgisinternal
    );

    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION
            'Migration verification failed. Missing triggers: %',
            v_missing;
    END IF;

    IF to_regprocedure(
        'public.nest_validate_admission_offer_tenant()'
    ) IS NULL
    OR to_regprocedure(
        'public.nest_validate_student_onboarding_tenant()'
    ) IS NULL
    OR to_regprocedure(
        'public.nest_record_admission_offer_lifecycle_event()'
    ) IS NULL
    OR to_regprocedure(
        'public.nest_create_onboarding_after_offer_acceptance()'
    ) IS NULL
    OR to_regprocedure(
        'public.nest_record_onboarding_lifecycle_event()'
    ) IS NULL
    THEN
        RAISE EXCEPTION
            'Migration verification failed: one or more integration functions are missing.';
    END IF;
END;
$migration_verification$;


-- ============================================================================
-- MIGRATION COMPLETE
--
-- Implemented:
--   - Admission-offer tenant validation.
--   - Student-onboarding tenant validation.
--   - Admission-offer lifecycle-event recording.
--   - Conflict-safe onboarding creation after eligible offer acceptance.
--   - Student-onboarding status-change recording.
--
-- Intentionally not implemented:
--   - Automatic student creation.
--   - Automatic academic enrollment.
--   - Historical data backfill.
--
-- Those operations require additional identity and academic-session validation.
-- ============================================================================

COMMIT;