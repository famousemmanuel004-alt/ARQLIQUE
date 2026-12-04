BEGIN;

-- ============================================================
-- ACADENCE LEARN
-- DATABASE FOUNDATION
-- ============================================================


-- ============================================================
-- 1. LEARN COURSES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    campus_id UUID
        REFERENCES public.campuses(id)
        ON DELETE SET NULL,

    academic_subject_id UUID
        REFERENCES public.academic_subjects(id)
        ON DELETE SET NULL,

    academic_level_id UUID
        REFERENCES public.academic_levels(id)
        ON DELETE SET NULL,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,

    code TEXT,

    description TEXT,

    course_type TEXT NOT NULL DEFAULT 'academic',

    status TEXT NOT NULL DEFAULT 'draft',

    thumbnail_url TEXT,

    estimated_duration_minutes INTEGER,

    is_public BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    published_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_courses_type_check
        CHECK (
            course_type IN (
                'academic',
                'professional',
                'skill',
                'orientation',
                'training',
                'other'
            )
        ),

    CONSTRAINT learn_courses_status_check
        CHECK (
            status IN (
                'draft',
                'review',
                'published',
                'archived'
            )
        ),

    CONSTRAINT learn_courses_duration_check
        CHECK (
            estimated_duration_minutes IS NULL
            OR estimated_duration_minutes > 0
        ),

    CONSTRAINT learn_courses_unique_code
        UNIQUE (institution_id, code)
);


-- ============================================================
-- 2. COURSE MODULES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_course_modules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    course_id UUID NOT NULL
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    title TEXT NOT NULL,

    description TEXT,

    module_order INTEGER NOT NULL DEFAULT 1,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_course_modules_order_check
        CHECK (module_order > 0),

    CONSTRAINT learn_course_modules_unique_order
        UNIQUE (course_id, module_order)
);


-- ============================================================
-- 3. LESSONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    module_id UUID NOT NULL
        REFERENCES public.learn_course_modules(id)
        ON DELETE CASCADE,

    title TEXT NOT NULL,

    description TEXT,

    lesson_type TEXT NOT NULL DEFAULT 'text',

    lesson_order INTEGER NOT NULL DEFAULT 1,

    content TEXT,

    video_url TEXT,

    estimated_duration_minutes INTEGER,

    is_preview BOOLEAN NOT NULL DEFAULT FALSE,

    is_required BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_lessons_type_check
        CHECK (
            lesson_type IN (
                'text',
                'video',
                'audio',
                'document',
                'interactive',
                'live',
                'assignment',
                'quiz',
                'other'
            )
        ),

    CONSTRAINT learn_lessons_order_check
        CHECK (lesson_order > 0),

    CONSTRAINT learn_lessons_duration_check
        CHECK (
            estimated_duration_minutes IS NULL
            OR estimated_duration_minutes > 0
        ),

    CONSTRAINT learn_lessons_unique_order
        UNIQUE (module_id, lesson_order)
);


-- ============================================================
-- 4. LEARNING MATERIALS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    course_id UUID
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    module_id UUID
        REFERENCES public.learn_course_modules(id)
        ON DELETE CASCADE,

    lesson_id UUID
        REFERENCES public.learn_lessons(id)
        ON DELETE CASCADE,

    uploaded_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    title TEXT NOT NULL,

    description TEXT,

    material_type TEXT NOT NULL DEFAULT 'document',

    storage_path TEXT,

    external_url TEXT,

    mime_type TEXT,

    file_size_bytes BIGINT,

    is_downloadable BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_materials_type_check
        CHECK (
            material_type IN (
                'document',
                'presentation',
                'spreadsheet',
                'image',
                'video',
                'audio',
                'ebook',
                'link',
                'other'
            )
        ),

    CONSTRAINT learn_materials_size_check
        CHECK (
            file_size_bytes IS NULL
            OR file_size_bytes >= 0
        ),

    CONSTRAINT learn_materials_parent_check
        CHECK (
            course_id IS NOT NULL
            OR module_id IS NOT NULL
            OR lesson_id IS NOT NULL
        )
);


-- ============================================================
-- 5. COURSE ENROLLMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    course_id UUID NOT NULL
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    enrolled_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    enrollment_status TEXT NOT NULL DEFAULT 'active',

    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    started_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    last_accessed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_enrollments_status_check
        CHECK (
            enrollment_status IN (
                'pending',
                'active',
                'completed',
                'suspended',
                'cancelled'
            )
        ),

    CONSTRAINT learn_enrollments_unique_user_course
        UNIQUE (course_id, user_id)
);


-- ============================================================
-- 6. LESSON PROGRESS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_lesson_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    enrollment_id UUID NOT NULL
        REFERENCES public.learn_enrollments(id)
        ON DELETE CASCADE,

    lesson_id UUID NOT NULL
        REFERENCES public.learn_lessons(id)
        ON DELETE CASCADE,

    status TEXT NOT NULL DEFAULT 'not_started',

    progress_percent NUMERIC(5,2) NOT NULL DEFAULT 0,

    time_spent_seconds BIGINT NOT NULL DEFAULT 0,

    first_started_at TIMESTAMPTZ,

    last_accessed_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_lesson_progress_status_check
        CHECK (
            status IN (
                'not_started',
                'in_progress',
                'completed'
            )
        ),

    CONSTRAINT learn_lesson_progress_percent_check
        CHECK (
            progress_percent >= 0
            AND progress_percent <= 100
        ),

    CONSTRAINT learn_lesson_progress_time_check
        CHECK (
            time_spent_seconds >= 0
        ),

    CONSTRAINT learn_lesson_progress_unique
        UNIQUE (enrollment_id, lesson_id)
);


-- ============================================================
-- 7. COURSE PROGRESS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_course_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    enrollment_id UUID NOT NULL
        REFERENCES public.learn_enrollments(id)
        ON DELETE CASCADE,

    progress_percent NUMERIC(5,2) NOT NULL DEFAULT 0,

    completed_lessons INTEGER NOT NULL DEFAULT 0,

    total_lessons INTEGER NOT NULL DEFAULT 0,

    time_spent_seconds BIGINT NOT NULL DEFAULT 0,

    last_calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_course_progress_percent_check
        CHECK (
            progress_percent >= 0
            AND progress_percent <= 100
        ),

    CONSTRAINT learn_course_progress_completed_check
        CHECK (completed_lessons >= 0),

    CONSTRAINT learn_course_progress_total_check
        CHECK (total_lessons >= 0),

    CONSTRAINT learn_course_progress_time_check
        CHECK (time_spent_seconds >= 0),

    CONSTRAINT learn_course_progress_unique
        UNIQUE (enrollment_id)
);


-- ============================================================
-- 8. COURSE COMPLETIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_course_completions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    enrollment_id UUID NOT NULL
        REFERENCES public.learn_enrollments(id)
        ON DELETE CASCADE,

    course_id UUID NOT NULL
        REFERENCES public.learn_courses(id)
        ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    completion_score NUMERIC(5,2),

    certificate_eligible BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_course_completions_score_check
        CHECK (
            completion_score IS NULL
            OR (
                completion_score >= 0
                AND completion_score <= 100
            )
        ),

    CONSTRAINT learn_course_completions_unique
        UNIQUE (enrollment_id)
);


-- ============================================================
-- 9. LEARNING BOOKMARKS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.learn_bookmarks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    institution_id UUID NOT NULL
        REFERENCES public.institutions(id)
        ON DELETE CASCADE,

    lesson_id UUID
        REFERENCES public.learn_lessons(id)
        ON DELETE CASCADE,

    material_id UUID
        REFERENCES public.learn_materials(id)
        ON DELETE CASCADE,

    note TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT learn_bookmarks_target_check
        CHECK (
            lesson_id IS NOT NULL
            OR material_id IS NOT NULL
        )
);


-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_learn_courses_institution
ON public.learn_courses(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_courses_subject
ON public.learn_courses(academic_subject_id);

CREATE INDEX IF NOT EXISTS idx_learn_courses_level
ON public.learn_courses(academic_level_id);

CREATE INDEX IF NOT EXISTS idx_learn_course_modules_course
ON public.learn_course_modules(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_lessons_module
ON public.learn_lessons(module_id);

CREATE INDEX IF NOT EXISTS idx_learn_materials_institution
ON public.learn_materials(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_materials_course
ON public.learn_materials(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_materials_lesson
ON public.learn_materials(lesson_id);

CREATE INDEX IF NOT EXISTS idx_learn_enrollments_institution
ON public.learn_enrollments(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_enrollments_course
ON public.learn_enrollments(course_id);

CREATE INDEX IF NOT EXISTS idx_learn_enrollments_user
ON public.learn_enrollments(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_lesson_progress_enrollment
ON public.learn_lesson_progress(enrollment_id);

CREATE INDEX IF NOT EXISTS idx_learn_lesson_progress_lesson
ON public.learn_lesson_progress(lesson_id);

CREATE INDEX IF NOT EXISTS idx_learn_course_progress_enrollment
ON public.learn_course_progress(enrollment_id);

CREATE INDEX IF NOT EXISTS idx_learn_completions_institution
ON public.learn_course_completions(institution_id);

CREATE INDEX IF NOT EXISTS idx_learn_completions_user
ON public.learn_course_completions(user_id);

CREATE INDEX IF NOT EXISTS idx_learn_bookmarks_user
ON public.learn_bookmarks(user_id);


-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS trg_learn_courses_updated_at
ON public.learn_courses;

CREATE TRIGGER trg_learn_courses_updated_at
BEFORE UPDATE ON public.learn_courses
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_course_modules_updated_at
ON public.learn_course_modules;

CREATE TRIGGER trg_learn_course_modules_updated_at
BEFORE UPDATE ON public.learn_course_modules
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_lessons_updated_at
ON public.learn_lessons;

CREATE TRIGGER trg_learn_lessons_updated_at
BEFORE UPDATE ON public.learn_lessons
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_materials_updated_at
ON public.learn_materials;

CREATE TRIGGER trg_learn_materials_updated_at
BEFORE UPDATE ON public.learn_materials
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_enrollments_updated_at
ON public.learn_enrollments;

CREATE TRIGGER trg_learn_enrollments_updated_at
BEFORE UPDATE ON public.learn_enrollments
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_lesson_progress_updated_at
ON public.learn_lesson_progress;

CREATE TRIGGER trg_learn_lesson_progress_updated_at
BEFORE UPDATE ON public.learn_lesson_progress
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_course_progress_updated_at
ON public.learn_course_progress;

CREATE TRIGGER trg_learn_course_progress_updated_at
BEFORE UPDATE ON public.learn_course_progress
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS trg_learn_bookmarks_updated_at
ON public.learn_bookmarks;

CREATE TRIGGER trg_learn_bookmarks_updated_at
BEFORE UPDATE ON public.learn_bookmarks
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.learn_courses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_course_modules ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_lessons ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_materials ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_enrollments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_lesson_progress ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_course_progress ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_course_completions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.learn_bookmarks ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- SECURITY NOTE
-- ============================================================
-- Tenant/user-facing policies will be implemented during the
-- dedicated ACADENCE security/RLS hardening phase.
--
-- The tables are intentionally protected by RLS now rather
-- than being exposed through unrestricted authenticated access.
-- ============================================================


COMMIT;