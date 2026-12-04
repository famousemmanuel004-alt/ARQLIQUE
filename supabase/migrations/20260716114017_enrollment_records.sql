BEGIN;

CREATE TABLE IF NOT EXISTS public.enrollment_records (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    student_id UUID NOT NULL
        REFERENCES public.students(id)
        ON DELETE CASCADE,

    application_id UUID
        REFERENCES public.applications(id)
        ON DELETE SET NULL,

    academic_session_id UUID NOT NULL
        REFERENCES public.academic_sessions(id)
        ON DELETE RESTRICT,

    academic_offering_id UUID NOT NULL
        REFERENCES public.academic_offerings(id)
        ON DELETE RESTRICT,

    academic_level_id UUID
        REFERENCES public.academic_levels(id)
        ON DELETE SET NULL,

    academic_class_id UUID
        REFERENCES public.academic_classes(id)
        ON DELETE SET NULL,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE SET NULL,

    enrollment_date DATE NOT NULL DEFAULT CURRENT_DATE,

    enrollment_status TEXT NOT NULL DEFAULT 'active',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_student_session
    UNIQUE (
        student_id,
        academic_session_id,
        academic_offering_id
    )

);

COMMENT ON TABLE public.enrollment_records IS
'Official enrollment records for students.';

CREATE INDEX IF NOT EXISTS idx_enrollment_student
ON public.enrollment_records(student_id);

CREATE INDEX IF NOT EXISTS idx_enrollment_session
ON public.enrollment_records(academic_session_id);

CREATE INDEX IF NOT EXISTS idx_enrollment_offering
ON public.enrollment_records(academic_offering_id);

CREATE INDEX IF NOT EXISTS idx_enrollment_class
ON public.enrollment_records(academic_class_id);

CREATE INDEX IF NOT EXISTS idx_enrollment_status
ON public.enrollment_records(enrollment_status);

DROP TRIGGER IF EXISTS enrollment_records_set_updated_at
ON public.enrollment_records;

CREATE TRIGGER enrollment_records_set_updated_at
BEFORE UPDATE
ON public.enrollment_records
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;