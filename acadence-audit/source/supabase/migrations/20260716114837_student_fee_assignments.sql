BEGIN;

CREATE TABLE IF NOT EXISTS public.student_fee_assignments (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    student_id UUID NOT NULL
        REFERENCES public.students(id)
        ON DELETE CASCADE,

    fee_structure_id UUID NOT NULL
        REFERENCES public.fee_structures(id)
        ON DELETE RESTRICT,

    academic_session_id UUID NOT NULL
        REFERENCES public.academic_sessions(id)
        ON DELETE RESTRICT,

    assigned_date DATE NOT NULL DEFAULT CURRENT_DATE,

    effective_from DATE,

    effective_to DATE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_student_fee_assignment
        UNIQUE (
            student_id,
            fee_structure_id,
            academic_session_id
        )
);

COMMENT ON TABLE public.student_fee_assignments IS
'Assigns a fee structure to a student for a specific academic session.';

CREATE INDEX IF NOT EXISTS idx_student_fee_assignments_student
ON public.student_fee_assignments(student_id);

CREATE INDEX IF NOT EXISTS idx_student_fee_assignments_structure
ON public.student_fee_assignments(fee_structure_id);

CREATE INDEX IF NOT EXISTS idx_student_fee_assignments_session
ON public.student_fee_assignments(academic_session_id);

CREATE INDEX IF NOT EXISTS idx_student_fee_assignments_institution
ON public.student_fee_assignments(institution_id);

DROP TRIGGER IF EXISTS student_fee_assignments_set_updated_at
ON public.student_fee_assignments;

CREATE TRIGGER student_fee_assignments_set_updated_at
BEFORE UPDATE
ON public.student_fee_assignments
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

COMMIT;